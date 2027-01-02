// The render queue — where the relaxed-lane guardrails actually live:
//  • Up to LANE.concurrencyPerUser (2) active renders per user (concurrency
//    cap, research §2 guardrail #2; raised from 1 on 2026-12-25)
//  • Fair-use readyAt: a job does not start before its fair-use wait elapses
//  • 720p / ≤10s caps are enforced at job creation (app/api/jobs)
//  • Failed generations end as 'failed' and never count against the user
//  • Atomic claim: a job is picked, then claimed via store.claimJob — a
//    conditional queued → rendering transition — so two pollers (parallel
//    Vercel invocations, or the server worker in worker/) can never submit
//    the same job to fal twice. The in-process `processing` boolean below
//    only keeps ONE process from draining twice at once; the claim is
//    what makes the queue safe across processes.
//  • Stuck-job sweep: a 'rendering' job whose poller died is reconciled
//    against the provider's real status after 10 minutes — recovered if
//    fal finished it, failed if fal failed it, failed visibly at a hard
//    30-minute cap if the provider never resolves it (see sweepStuckJobs)
//
// Generation goes through fal.ai's queue API when FAL_KEY is set.
// Without a key the app runs in DEMO mode: jobs transition queued → rendering
// → done with a clearly-labeled placeholder clip, spending nothing.

import { getModel, isDemoMode, r2Configured, LANE } from './config.js';
import { concurrencyForTier } from './billing.js';
import {
  buildFalInput,
  falEndpointFor,
  falStatusUrl,
  falResultUrl,
  falStatusFailure,
  falErrorBodyFailure,
  falErrorBodyKind,
  extractFalVideoUrl,
} from './fal.js';
import { resolveImageUrlForFal } from './images.js';
import * as store from './store.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let processing = false;

export async function kickQueue() {
  if (processing) return;
  processing = true;
  try {
    await sweepStuckJobs(); // free any lane held by an orphaned render first
    for (;;) {
      const next = await pickNextJob();
      if (!next) break;
      // Claim before running: if another poller already owns this job
      // the claim comes back null and we re-scan rather than submit the
      // same job to fal a second time (a double submit is a double bill).
      const claimed = await store.claimJob(next.id);
      if (!claimed) continue;
      await runClaimedJob(claimed);
    }
  } catch (err) {
    console.error('[queue] drain error', err);
  } finally {
    processing = false;
  }
}

export async function pickNextJob() {
  const queued = await store.listQueuedJobs();
  const now = Date.now();
  const tierByUser = new Map();
  for (const job of queued) {
    if (new Date(job.readyAt).getTime() > now) continue; // fair-use wait still running
    if (!tierByUser.has(job.userId)) {
      const owner = await store.getUserById(job.userId).catch(() => null);
      tierByUser.set(job.userId, owner?.planTier || 'pro');
    }
    // Tier ladder is concurrency: Starter 1 at a time, Pro/founding 2.
    if ((await store.countRenderingJobs(job.userId)) >= concurrencyForTier(tierByUser.get(job.userId))) continue;
    return job;
  }
  return null;
}

// ─── Stuck-job sweep + provider recovery ────────────────────────────────────
// A render is polled by the invocation that started it; if that invocation
// dies the row is left at 'rendering' forever — on 2026-12-25 ten jobs sat
// at progress 55 (runFal's IN_PROGRESS write) and never moved again. The
// death is structural, not bad luck: the jobs route caps invocations at
// maxDuration 300s while runFal's own deadline is 10 minutes, so the
// platform kills the poller at 300s, long before the deadline code can
// run, on any render whose provider-side time runs past ~5 minutes.
//
// So job state must not depend on any invocation staying alive. The jobs
// table has no updated_at column, so started_at is the last-activity
// marker — a sound one: a live render is always polled to completion or
// to runFal's own 10-minute deadline, so a row still 'rendering' more
// than 10 minutes after it started has no living poller. For those rows
// the sweep asks the provider what actually happened (the submit stored
// provider_request_id on the row, and fal's status/result URLs rebuild
// from it — see lib/fal.js):
//   • provider COMPLETED → fetch the result and mark the job DONE —
//     the finished render is recovered, not thrown away
//   • provider failed    → mark failed with the provider's own error
//   • provider still working, or our status check itself failed → leave
//     the job rendering; the next kick (dashboard polls every few
//     seconds) re-checks. Bounded by RECOVERY_HARD_CAP_MS from start:
//     past 30 minutes the job fails visibly no matter what the provider
//     claims, so nothing can sit at 55 forever.
// Jobs with no provider request to check (demo jobs, pre-submit deaths)
// fail at the 10-minute mark exactly as before. Failed jobs never count
// against the user, and a resolved row frees the lane on the same kick.
export const STUCK_RENDER_MS = 10 * 60 * 1000;
export const RECOVERY_HARD_CAP_MS = 30 * 60 * 1000;

// Ask fal for a dead-poller job's real state and settle the row from it.
// Returns 'done' | 'failed' when the row was settled, 'pending' when the
// provider is still working (or our check failed transiently) and the
// job should be re-checked on a later kick, or null when there is no
// provider request to check.
async function recoverFromProvider(job, now) {
  if (isDemoMode() || job.demo || !job.providerRequestId) return null;
  const model = getModel(job.modelId);
  const endpoint = falEndpointFor(model, job);
  if (!endpoint) return null;
  const key = process.env.FAL_KEY;

  let body;
  try {
    const st = await fetch(falStatusUrl(endpoint, job.providerRequestId), {
      headers: { Authorization: `Key ${key}` },
    });
    if (!st.ok) return 'pending'; // our check failed, not the render
    body = await st.json();
  } catch {
    return 'pending';
  }

  const failure = falStatusFailure(body);
  if (failure) {
    await store.updateJob(job.id, {
      status: 'failed',
      progress: 0,
      error: failure.slice(0, 300),
      finishedAt: new Date(now).toISOString(),
    });
    return 'failed';
  }
  if (body.status === 'COMPLETED') {
    try {
      const resultUrl = await deliverFalResult(
        job,
        falResultUrl(endpoint, job.providerRequestId),
        key
      );
      await store.updateJob(job.id, {
        status: 'done',
        progress: 100,
        resultUrl,
        error: null,
        finishedAt: new Date(now).toISOString(),
      });
      return 'done';
    } catch (err) {
      // A model_moderated refusal is NOT a fetch hiccup: fal will
      // refuse this result forever, and re-checking until the hard cap
      // would fail the job as a "timeout" — a lie about what happened.
      // Settle it now with the real reason, and give it the same
      // one-retry Wan fallback a live-poller failure gets.
      if (err && err.falKind === 'model_moderated') {
        await store.updateJob(job.id, {
          status: 'failed',
          progress: 0,
          error: await failureErrorWithFallback(job, err),
          finishedAt: new Date(now).toISOString(),
        });
        return 'failed';
      }
      return 'pending'; // result fetch hiccup — retry next kick (hard cap bounds it)
    }
  }
  return 'pending'; // IN_QUEUE / IN_PROGRESS — provider still working
}

export async function sweepStuckJobs(now = Date.now()) {
  const rendering = await store.listRenderingJobs();
  let swept = 0;
  for (const job of rendering) {
    const lastActivity = job.startedAt || job.createdAt;
    if (!lastActivity) continue;
    const age = now - new Date(lastActivity).getTime();
    if (age <= STUCK_RENDER_MS) continue;
    const outcome = await recoverFromProvider(job, now);
    if (outcome === 'done' || outcome === 'failed') {
      swept += 1;
      continue;
    }
    if (outcome === 'pending' && age <= RECOVERY_HARD_CAP_MS) continue;
    await store.updateJob(job.id, {
      status: 'failed',
      progress: 0,
      error: 'Timed out — no progress for 10 minutes',
      finishedAt: new Date(now).toISOString(),
    });
    swept += 1;
  }
  return swept;
}

// Run a job that has ALREADY been claimed (store.claimJob moved it to
// 'rendering' and stamped startedAt) to its terminal state. This is the
// one implementation of the render lifecycle — submit → poll → deliver →
// settle done/failed with the provider's error — shared by kickQueue's
// drain above and the standalone server worker (worker/index.js), so the
// two runners can never drift apart.
export async function runClaimedJob(job) {
  try {
    const resultUrl = isDemoMode() ? await runDemo(job) : await runFal(job);
    await store.updateJob(job.id, {
      status: 'done',
      progress: 100,
      resultUrl,
      finishedAt: new Date().toISOString(),
    });
  } catch (err) {
    await store.updateJob(job.id, {
      status: 'failed',
      progress: 0,
      error: await failureErrorWithFallback(job, err),
      finishedAt: new Date().toISOString(),
    });
  }
}

function friendlyError(err) {
  const msg = String((err && err.message) || err || 'unknown error');
  return msg.slice(0, 300);
}

// ─── Visible one-retry fallback: Veo output-checker refusal → Wan 2.5 ─────
// Direction set 2026-12-30: when Veo 3.1 Lite's own output checker
// refuses a FINISHED render (the model_moderated class — fal ran the
// job to completion, then withheld the result), retry the render ONCE
// on Wan 2.5 and tell the user, on the failed job where they read it,
// that it happened, that the model changed, and that the retry is a
// new, separately billed render.
//
// The one-retry cap is structural, not a counter: eligibility requires
// the failed job to be a Veo job, and the retry is created as a Wan
// job — a Wan job is never eligible, so a fallback can never fall
// back. Input-flagged failures (a checker named the prompt or the
// image) and no_media_generated failures are never retried: another
// model would bill the user for a render we already know is pointed
// at the wrong input.
//
// The retry goes through the ONE creation path (lib/create-render.js)
// with the original job's prompt, stored image reference, and
// duration, so moderation, fair-use pacing, and the per-day count
// treat it exactly like a render the user pressed themselves — it is
// one, in every way that costs money. For a scene render, the scene's
// currentJobId moves to the retry (the same write queueSceneRenders
// makes in lib/projects.js), so the project view and the stitcher
// follow the Wan attempt instead of the refused Veo one.
const WAN_FALLBACK_FROM = 'veo-31-lite';
const WAN_FALLBACK_TO = 'wan-25';
const WAN_RETRY_NOTE =
  'Retried once on Wan 2.5 — a new, separately billed render on a different model. Look for the newest job in your list.';

export function wanFallbackEligible(job, err) {
  return (
    !!job &&
    !!err &&
    err.falKind === 'model_moderated' &&
    job.modelId === WAN_FALLBACK_FROM
  );
}

async function queueWanFallback(job) {
  const { createRenderForUser } = await import('./create-render.js');
  const result = await createRenderForUser(
    { id: job.userId },
    {
      prompt: job.prompt,
      modelId: WAN_FALLBACK_TO,
      durationSec: job.durationSec,
      aspectRatio: job.aspectRatio,
      imageUrl: job.imageUrl || undefined,
      projectSceneId: job.projectSceneId || null,
    }
  );
  if (result.error || !result.job) return null;
  if (job.projectSceneId) {
    await store.updateScene(job.projectSceneId, { currentJobId: result.job.id });
  }
  return result.job;
}

// The error text a failed job settles with: the plain-English reason,
// plus — when the Wan fallback fired — the visible retry note. Shared
// by runClaimedJob and the stuck-job sweep so a moderated render reads
// the same however it was settled.
async function failureErrorWithFallback(job, err) {
  const base = friendlyError(err);
  if (isDemoMode() || !wanFallbackEligible(job, err)) return base;
  const retry = await queueWanFallback(job).catch((e) => {
    console.error('[queue] Wan fallback creation failed', e);
    return null;
  });
  return retry ? `${base} ${WAN_RETRY_NOTE}`.slice(0, 300) : base;
}

// ─── Demo mode: simulate a render end-to-end, spend $0 ──────────────────────

async function runDemo(job) {
  for (const p of [20, 40, 60, 80, 95]) {
    await sleep(2200);
    await store.updateJob(job.id, { progress: p });
  }
  return '/api/demo-clip'; // placeholder clip, labeled as demo in the UI
}

// ─── fal.ai live mode ───────────────────────────────────────────────────────

async function runFal(job) {
  const model = getModel(job.modelId);
  const key = process.env.FAL_KEY;
  const endpoint = falEndpointFor(model, job);
  if (!endpoint) {
    throw new Error(`${model.label} does not support image-to-video. Pick another model.`);
  }
  // Image jobs: mint a signed URL fal can fetch (Supabase Storage). Text
  // jobs skip this entirely. Request shape per lib/fal.js (verified params).
  const imageUrl = job.imageUrl ? await resolveImageUrlForFal(job.imageUrl) : null;
  const submit = await fetch(`https://queue.fal.run/${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(buildFalInput(model, job, imageUrl)),
  });
  if (!submit.ok) {
    const raw = await submit.text().catch(() => '');
    // A fal error body parses into a plain-English reason; anything
    // else keeps the raw detail (sliced) for diagnosis. The failure
    // class rides on the error so runClaimedJob can act on it (the
    // Wan fallback reads it — see failureErrorWithFallback).
    const described = falErrorBodyFailure(raw);
    if (described) {
      const err = new Error(described);
      err.falKind = falErrorBodyKind(raw);
      throw err;
    }
    const detail = raw.slice(0, 200);
    throw new Error(
      `Generation provider rejected the job (HTTP ${submit.status}).${detail ? ` ${detail}` : ''}`
    );
  }
  const { request_id, status_url, response_url } = await submit.json();
  await store.updateJob(job.id, { providerRequestId: request_id, progress: 15 });

  const deadline = Date.now() + 10 * 60 * 1000; // 10-minute render ceiling
  for (;;) {
    if (Date.now() > deadline) throw new Error('Render timed out at the provider.');
    await sleep(5000);
    const st = await fetch(status_url, { headers: { Authorization: `Key ${key}` } });
    if (!st.ok) throw new Error(`Provider status check failed (HTTP ${st.status}).`);
    const body = await st.json();
    // fal marks FAILED requests COMPLETED too — the failure rides in
    // the status body's error/error_type fields (fal queue docs), and
    // the result fetch then returns that error (422 for a runner-side
    // validation failure). Surface it here instead of marching on to
    // a doomed fetch with a misleading message.
    const failure = falStatusFailure(body);
    if (failure) throw new Error(failure);
    if (body.status === 'COMPLETED') break;
    if (body.status === 'IN_PROGRESS') await store.updateJob(job.id, { progress: 55 });
  }

  return deliverFalResult(job, response_url, key);
}

// Fetch a finished render's result and return the URL we deliver from:
// the provider URL, or our own R2 copy when R2 is configured (provider
// URLs are not a delivery strategy — research §1A: some providers expire
// output URLs). Shared by runFal's live poll and the stuck-job recovery
// path, which re-enters here for renders whose original poller died.
async function deliverFalResult(job, responseUrl, key) {
  const res = await fetch(responseUrl, { headers: { Authorization: `Key ${key}` } });
  if (!res.ok) {
    // A non-OK here is usually NOT a fetch failure: for a moderated
    // render the status endpoint said COMPLETED and this endpoint is
    // the only place fal states the refusal (HTTP 422 + detail body).
    // Parse it into plain English; only a body we cannot parse keeps
    // the fetch wording. (Measured live 2026-12-30 — see
    // falResultFailure in lib/fal.js.)
    const raw = await res.text().catch(() => '');
    const described = falErrorBodyFailure(raw);
    if (described) {
      const err = new Error(described);
      err.falKind = falErrorBodyKind(raw);
      throw err;
    }
    const detail = raw.slice(0, 200);
    throw new Error(
      `Could not fetch the finished render (HTTP ${res.status}).${detail ? ` ${detail}` : ''}`
    );
  }
  const data = await res.json();
  const falUrl = extractFalVideoUrl(data);
  if (!falUrl) throw new Error('Provider finished but returned no video URL.');

  if (r2Configured()) {
    try {
      return await copyToR2(falUrl, job.id);
    } catch (err) {
      console.error('[queue] R2 copy failed, keeping provider URL', err);
      return falUrl;
    }
  }
  return falUrl;
}

async function copyToR2(sourceUrl, jobId) {
  const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  const resp = await fetch(sourceUrl);
  if (!resp.ok) throw new Error(`download failed HTTP ${resp.status}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  const keyName = `renders/${jobId}.mp4`;
  await client.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: keyName,
      Body: buf,
      ContentType: 'video/mp4',
    })
  );
  const base = (process.env.R2_PUBLIC_URL || '').replace(/\/$/, '');
  return base ? `${base}/${keyName}` : sourceUrl;
}
