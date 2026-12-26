// Server-worker proofs (no Supabase project, no network, $0):
// worker/index.js must run the app's real claim → run → complete path
// against the jobs table, and — the money proof — two workers racing
// over the same queue must still submit each job to the provider
// EXACTLY once (a double submit is a double bill).
//  a. one worker drains queued jobs to done, results delivered, one
//     submit per job
//  b. two workers racing: every job done, total submits == job count
//  c. a provider-side failure settles the job failed with the
//     provider's own error (failed renders stay free)
//  d. --dry-config: missing env fails cleanly (exit 1, names only);
//     complete env passes (exit 0) without touching the network
// Runs in LIVE mode (FAL_KEY set) against store.js's local JSON backend
// in a throwaway DATA_DIR, with global fetch stubbed as the fal queue
// API (same mocking pattern as scripts/test-recovery.mjs).
// Invoked by scripts/test-mapping.mjs (npm test); also runnable directly:
//   node scripts/test-worker.mjs   (exit 1 on any failure)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Env must be set before lib modules load — hence dynamic imports below.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flatreel-worker-test-'));
process.env.DATA_DIR = tmpDir;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.R2_ACCOUNT_ID;
delete process.env.R2_ACCESS_KEY_ID;
delete process.env.R2_SECRET_ACCESS_KEY;
delete process.env.R2_BUCKET;
process.env.FAL_KEY = 'test-key-not-real'; // live mode; fetch below is the provider

// ─── Mock fal queue API ─────────────────────────────────────────────────────
// Every POST is a billable submit — count them all. A job whose prompt
// contains FAILME gets a COMPLETED-with-error status (fal's real shape
// for a runner-side failure); everything else completes with a video.
const submits = [];
const requests = new Map();
let reqSeq = 0;
const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith('https://queue.fal.run/') && opts.method === 'POST') {
    reqSeq += 1;
    const id = `req-w${reqSeq}`;
    const body = JSON.parse(opts.body || '{}');
    submits.push({ id, prompt: body.prompt });
    requests.set(
      id,
      String(body.prompt || '').includes('FAILME')
        ? { status: 'COMPLETED', error: 'runner rejected the prompt', error_type: 'validation_error' }
        : { status: 'COMPLETED' }
    );
    const endpoint = u.slice('https://queue.fal.run/'.length);
    return jsonRes(200, {
      request_id: id,
      status_url: `https://queue.fal.run/${endpoint}/requests/${id}/status`,
      response_url: `https://queue.fal.run/${endpoint}/requests/${id}`,
    });
  }
  const statusMatch = u.match(/^https:\/\/queue\.fal\.run\/(.+)\/requests\/([^/]+)\/status$/);
  if (statusMatch) {
    const entry = requests.get(statusMatch[2]);
    if (!entry) return jsonRes(404, { detail: 'not found' });
    return jsonRes(200, entry);
  }
  const resultMatch = u.match(/^https:\/\/queue\.fal\.run\/(.+)\/requests\/([^/]+)$/);
  if (resultMatch && (!opts.method || opts.method === 'GET')) {
    if (!requests.has(resultMatch[2])) return jsonRes(404, { detail: 'not found' });
    return jsonRes(200, { video: { url: `https://cdn.example/${resultMatch[2]}.mp4` } });
  }
  throw new Error(`mock fetch: unexpected URL ${u}`);
};

const store = await import('../lib/store.js');
const { createWorker } = await import('../worker/index.js');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`  ok ${name}`); };
const ago = (ms) => new Date(Date.now() - ms).toISOString();

let seq = 0;
async function makeJob(userId, patch = {}) {
  seq += 1;
  return store.createJob({
    userId,
    prompt: `worker proof ${seq}`,
    modelId: 'minimax-hailuo-23',
    durationSec: 10,
    status: 'queued',
    demo: false,
    imageUrl: null,
    readyAt: ago(1000),
    ...patch,
  });
}

try {
  console.log('— worker: claim → run → complete —');
  const a1 = await makeJob('user-w1');
  const a2 = await makeJob('user-w1');
  const a3 = await makeJob('user-w2');
  await ok('one worker drains the queue: all done, results delivered, one submit each', async () => {
    const before = submits.length;
    await createWorker().runOnce();
    for (const j of [a1, a2, a3]) {
      const done = await store.getJob(j.id);
      assert.equal(done.status, 'done');
      assert.equal(done.progress, 100);
      assert.ok(done.providerRequestId, 'provider request id stored');
      assert.equal(done.resultUrl, `https://cdn.example/${done.providerRequestId}.mp4`);
      assert.ok(done.finishedAt);
    }
    assert.equal(submits.length - before, 3); // exactly one submit per job
  });

  console.log('— worker: two runners, no double-billing —');
  const bJobs = [
    await makeJob('user-w3'),
    await makeJob('user-w3'),
    await makeJob('user-w4'),
    await makeJob('user-w4'),
  ];
  await ok('two workers racing drain 4 jobs with exactly 4 submits total', async () => {
    const before = submits.length;
    await Promise.all([createWorker().runOnce(), createWorker().runOnce()]);
    for (const j of bJobs) {
      assert.equal((await store.getJob(j.id)).status, 'done');
    }
    assert.equal(submits.length - before, 4);
    const ids = new Set(bJobs.map((j) => j.id));
    assert.equal(ids.size, 4);
  });

  console.log('— worker: provider failure settles honestly —');
  const c1 = await makeJob('user-w5', { prompt: 'worker proof FAILME please' });
  await ok('provider failure → job failed with the provider error, submitted once', async () => {
    const before = submits.length;
    await createWorker().runOnce();
    const j = await store.getJob(c1.id);
    assert.equal(j.status, 'failed');
    assert.match(j.error, /validation_error/);
    assert.match(j.error, /runner rejected the prompt/);
    assert.equal(submits.length - before, 1);
  });

  console.log('— worker: --dry-config —');
  await ok('missing env → exit 1 naming the missing vars; full env → exit 0', async () => {
    const entry = fileURLToPath(new URL('../worker/index.js', import.meta.url));
    const cleanEnv = { ...process.env };
    delete cleanEnv.NEXT_PUBLIC_SUPABASE_URL;
    delete cleanEnv.SUPABASE_URL;
    delete cleanEnv.SUPABASE_SERVICE_ROLE_KEY;
    delete cleanEnv.FAL_KEY;
    const bad = spawnSync(process.execPath, [entry, '--dry-config'], {
      encoding: 'utf8',
      env: cleanEnv,
    });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /SUPABASE_SERVICE_ROLE_KEY/);
    assert.match(bad.stderr, /FAL_KEY/);
    const good = spawnSync(process.execPath, [entry, '--dry-config'], {
      encoding: 'utf8',
      env: {
        ...cleanEnv,
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'dummy-not-real',
        FAL_KEY: 'dummy-not-real',
      },
    });
    assert.equal(good.status, 0, good.stderr);
    assert.match(good.stdout, /dry-config OK/);
    assert.ok(!good.stdout.includes('dummy-not-real'), 'dry-config never prints values');
  });

  console.log(`  worker proofs: ${n} checks passed`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
