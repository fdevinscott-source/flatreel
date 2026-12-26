// FlatReel server worker — the render poller as a long-running process,
// plus the Scenes stitch loop (worker/stitch.js): projects whose scenes
// are all rendered get claimed here and joined into one MP4 with local
// ffmpeg — per-clip head trims, 1280×720/24fps conform, 30-day output
// retention — work that needs frame-level control and no invocation cap.
//
// WHY THIS EXISTS: on Vercel the queue loop runs inside request
// invocations capped at maxDuration 300s, while a fal render can take
// longer — the 2026-12-25 "55% stall" was a poller killed mid-poll by
// that cap. This process has no invocation cap: it claims jobs from the
// same Supabase jobs table the app writes and runs the SAME lifecycle
// the app uses (lib/queue.js runClaimedJob — submit to fal, poll to
// completion, deliver the result, settle done/failed with the
// provider's error). There is no second implementation to drift.
//
// SAFETY: jobs are claimed through store.claimJob — an atomic
// queued → rendering transition in the database — so this worker and
// the Vercel-side kickQueue can run at the same time without ever
// double-submitting a job to fal (a double submit is a double bill).
// The stuck-job sweep also runs here on an interval: the same sweep the
// app runs, reconciling any 'rendering' row whose owner died —
// including this worker, if the box dies — against the provider's real
// status. All state lives in Supabase; this process is stateless
// scratch, so a dead box loses nothing: restart it and work drains.
//
// CONFIG — environment variables only; no secrets in code or repo:
//   SUPABASE_URL                Supabase project URL (alias for the
//                               app's NEXT_PUBLIC_SUPABASE_URL, which
//                               is also accepted)
//   SUPABASE_SERVICE_ROLE_KEY   service-role key (bypasses RLS, as in
//                               the app)
//   FAL_KEY                     fal.ai API key. Required: without it
//                               the shared queue code would run jobs
//                               in demo mode, and demo results must
//                               never land in the production table.
//   R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY /
//   R2_BUCKET / R2_PUBLIC_URL   optional, same meaning as in the app
//   WORKER_POLL_MS              poll interval        (default 2000)
//   WORKER_MAX_CONCURRENT       jobs in flight here  (default 4; the
//                               per-user lane cap of 2 still applies —
//                               pickNextJob enforces it across ALL
//                               runners via the jobs table)
//   WORKER_SWEEP_MS             sweep interval       (default 30000)
//
// USAGE:
//   node worker/index.js               run forever (the systemd mode)
//   node worker/index.js --once        drain startable jobs, then exit
//   node worker/index.js --dry-config  check env presence only (names,
//                                      never values); exit 0 or 1

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as store from '../lib/store.js';
import { pickNextJob, runClaimedJob, sweepStuckJobs } from '../lib/queue.js';
import { createStitcher } from './stitch.js';

// The app reads the Supabase URL from NEXT_PUBLIC_SUPABASE_URL (a Next.js
// naming artifact); the worker's env file uses the plainer SUPABASE_URL.
// Alias it before anything reads config. (lib/config.js reads env lazily,
// at call time, so setting it here — before main() runs — is in time.)
if (process.env.SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.SUPABASE_URL;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => new Date().toISOString();
const log = (...a) => console.log(stamp(), '[worker]', ...a);
const logErr = (...a) => console.error(stamp(), '[worker]', ...a);

function intEnv(name, dflt) {
  const v = Number.parseInt(process.env[name] || '', 10);
  return Number.isFinite(v) && v > 0 ? v : dflt;
}

// Names of required-but-missing env vars (never values). The Supabase
// URL counts as present under either of its two names.
export function missingEnv(env = process.env) {
  const missing = [];
  if (!env.NEXT_PUBLIC_SUPABASE_URL && !env.SUPABASE_URL) {
    missing.push('SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL)');
  }
  if (!env.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!env.FAL_KEY) missing.push('FAL_KEY');
  return missing;
}

export function createWorker(opts = {}) {
  const pollMs = opts.pollMs ?? intEnv('WORKER_POLL_MS', 2000);
  const maxConcurrent = opts.maxConcurrent ?? intEnv('WORKER_MAX_CONCURRENT', 4);
  const sweepMs = opts.sweepMs ?? intEnv('WORKER_SWEEP_MS', 30000);
  const inflight = new Set();
  const stitcher = createStitcher({ log, logErr });
  let lastSweepAt = 0;
  let stopping = false;

  async function maybeSweep(force = false) {
    const now = Date.now();
    if (!force && now - lastSweepAt < sweepMs) return;
    lastSweepAt = now;
    try {
      const swept = await sweepStuckJobs();
      if (swept > 0) log(`sweep settled ${swept} stuck job(s)`);
    } catch (err) {
      logErr('sweep error', err);
    }
    try {
      const expired = await stitcher.sweepExpiredOutputs();
      if (expired > 0) log(`retention sweep removed ${expired} expired stitch output(s)`);
    } catch (err) {
      logErr('retention sweep error', err);
    }
  }

  // One claim pass: sweep if due, then claim + start jobs until the
  // concurrency budget is full or nothing startable remains. Returns
  // how many jobs this pass started.
  async function tick() {
    await maybeSweep();
    let started = 0;
    while (!stopping && inflight.size < maxConcurrent) {
      const next = await pickNextJob();
      if (!next) break;
      const claimed = await store.claimJob(next.id);
      if (!claimed) break; // another runner owns the queue head — next tick
      started += 1;
      log(`claimed job ${claimed.id} (user ${claimed.userId}, model ${claimed.modelId})`);
      const p = (async () => {
        try {
          await runClaimedJob(claimed);
          const done = await store.getJob(claimed.id).catch(() => null);
          log(`job ${claimed.id} settled${done ? ` as ${done.status}` : ''}`);
        } catch (err) {
          // runClaimedJob settles the job row itself; reaching here
          // means a settle write failed too. The sweep is the backstop.
          logErr(`job ${claimed.id} runner error`, err);
        }
      })();
      inflight.add(p);
      p.finally(() => inflight.delete(p));
    }
    // Stitches claim on the same pass — they are worker work too, just
    // not jobs rows. stitchTick starts them without awaiting (an encode
    // can run minutes; the render loop must not block behind it).
    try {
      await stitcher.stitchTick();
    } catch (err) {
      logErr('stitch tick error', err);
    }
    return started;
  }

  // Foreground mode: tick on the poll interval until stop() (SIGTERM /
  // SIGINT), then let in-flight jobs settle before returning — a render
  // mid-poll is either finished cleanly or left 'rendering' for the
  // sweep, never half-written by us.
  async function run() {
    log(`started (poll ${pollMs}ms, up to ${maxConcurrent} in flight, sweep every ${sweepMs}ms)`);
    await maybeSweep(true);
    while (!stopping) {
      try {
        await tick();
      } catch (err) {
        logErr('tick error', err);
      }
      if (!stopping) await sleep(pollMs);
    }
    await Promise.allSettled([...inflight]);
    await stitcher.drain();
    log('stopped');
  }

  // Drain mode (--once, and the test suite): tick until nothing is
  // startable and nothing is in flight. Fair-use waits are NOT waited
  // out — a job whose readyAt is still ahead simply stays queued for
  // the always-on mode, exactly as a single kickQueue pass treats it.
  async function runOnce() {
    await maybeSweep(true);
    for (;;) {
      await tick();
      if (inflight.size === 0 && stitcher.inflightCount() === 0) break;
      await Promise.race([
        ...inflight,
        // stitch promises are not exposed individually; poll the count
        ...(stitcher.inflightCount() > 0 ? [sleep(200)] : []),
      ]);
    }
  }

  function stop() {
    stopping = true;
  }

  return { tick, run, runOnce, stop, stitcher, inflightCount: () => inflight.size };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--dry-config')) {
    const missing = missingEnv();
    if (missing.length > 0) {
      console.error(`[worker] missing required env: ${missing.join(', ')}`);
      process.exit(1);
    }
    console.log('[worker] dry-config OK: Supabase URL, SUPABASE_SERVICE_ROLE_KEY and FAL_KEY are present (values not shown)');
    return;
  }
  const missing = missingEnv();
  if (missing.length > 0) {
    // Fail cleanly and immediately — a clear log line and a nonzero
    // exit, never a crash loop against a misconfigured env.
    console.error(`[worker] refusing to start — missing required env: ${missing.join(', ')}`);
    process.exit(1);
  }
  const worker = createWorker();
  process.on('SIGTERM', () => {
    log('received SIGTERM — draining in-flight jobs');
    worker.stop();
  });
  process.on('SIGINT', () => {
    log('received SIGINT — draining in-flight jobs');
    worker.stop();
  });
  if (args.includes('--once')) {
    await worker.runOnce();
    log('drain complete');
  } else {
    await worker.run();
  }
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch((err) => {
    console.error('[worker] fatal', err);
    process.exit(1);
  });
}
