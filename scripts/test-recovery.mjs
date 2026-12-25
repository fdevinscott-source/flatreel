// Stuck-job recovery proofs (no Supabase project, no network, $0):
// the 2026-12-25 incident — jobs frozen at status 'rendering', progress 55
// after their polling invocation was killed — must be settled from the
// provider's REAL status on the next sweep/kick, not just failed:
//  a. provider COMPLETED → job done, finished render recovered (URL kept)
//  b. provider COMPLETED-with-error / ERROR → job failed, provider's error
//  c. provider IN_PROGRESS past the 10-minute mark → left rendering, then
//     recovered when the provider completes on a later sweep
//  d. provider still IN_PROGRESS past the 30-minute hard cap → failed
//  e. our own status check failing (HTTP 500) → no premature fail; the
//     hard cap still bounds the job
//  f. end-to-end: kickQueue recovers the stuck job AND drains the queue
//     behind it (mocked submit → status → result)
// Runs in LIVE mode (FAL_KEY set) against store.js's local JSON backend in
// a throwaway DATA_DIR, with global fetch stubbed as the fal queue API.
// Invoked by scripts/test-mapping.mjs (npm test); also runnable directly:
//   node scripts/test-recovery.mjs   (exit 1 on any failure)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

// Env must be set before lib modules load — hence dynamic imports below.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flatreel-recovery-test-'));
process.env.DATA_DIR = tmpDir;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.R2_ACCOUNT_ID;
delete process.env.R2_ACCESS_KEY_ID;
delete process.env.R2_SECRET_ACCESS_KEY;
delete process.env.R2_BUCKET;
process.env.FAL_KEY = 'test-key-not-real'; // live mode; fetch below is the provider

// ─── Mock fal queue API ─────────────────────────────────────────────────────
// Provider state per request id: { status: <status body> } or
// { statusError: <http code> }; result bodies per request id. Mutable so a
// scenario can move a request from IN_PROGRESS to COMPLETED between sweeps.
const provider = new Map();
const providerResults = new Map();
const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const statusMatch = u.match(/^https:\/\/queue\.fal\.run\/(.+)\/requests\/([^/]+)\/status$/);
  if (statusMatch) {
    const entry = provider.get(statusMatch[2]);
    if (!entry) return jsonRes(404, { detail: 'not found' });
    if (entry.statusError) return jsonRes(entry.statusError, { detail: 'boom' });
    return jsonRes(200, entry.status);
  }
  const resultMatch = u.match(/^https:\/\/queue\.fal\.run\/(.+)\/requests\/([^/]+)$/);
  if (resultMatch && (!opts.method || opts.method === 'GET')) {
    const body = providerResults.get(resultMatch[2]);
    if (!body) return jsonRes(404, { detail: 'not found' });
    return jsonRes(200, body);
  }
  if (u.startsWith('https://queue.fal.run/') && opts.method === 'POST') {
    // Submit: hand back the canonical queue URLs for a fresh request id.
    const endpoint = u.slice('https://queue.fal.run/'.length);
    const id = 'req-fresh';
    provider.set(id, { status: { status: 'COMPLETED' } });
    providerResults.set(id, { video: { url: 'https://cdn.example/req-fresh.mp4' } });
    return jsonRes(200, {
      request_id: id,
      status_url: `https://queue.fal.run/${endpoint}/requests/${id}/status`,
      response_url: `https://queue.fal.run/${endpoint}/requests/${id}`,
    });
  }
  throw new Error(`mock fetch: unexpected URL ${u}`);
};

const store = await import('../lib/store.js');
const { sweepStuckJobs, kickQueue } = await import('../lib/queue.js');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`  ok ${name}`); };
const MIN = 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

let seq = 0;
async function makeStuckJob(userId, requestId, startedAgoMs) {
  seq += 1;
  return store.createJob({
    userId,
    prompt: `recovery proof ${seq}`,
    modelId: 'minimax-hailuo-23',
    durationSec: 10,
    status: 'rendering',
    progress: 55, // runFal's IN_PROGRESS write — where the incident froze
    demo: false,
    imageUrl: null,
    providerRequestId: requestId,
    startedAt: ago(startedAgoMs),
    readyAt: ago(1000),
  });
}

async function cleanup(userId) {
  for (const j of await store.listJobsByUser(userId)) {
    if (j.status === 'queued' || j.status === 'rendering') {
      await store.updateJob(j.id, { status: 'done' });
    }
  }
}

try {
  console.log('— recovery: provider finished, poller died —');
  provider.set('req-done', { status: { status: 'COMPLETED' } });
  providerResults.set('req-done', { video: { url: 'https://cdn.example/req-done.mp4' } });
  const doneJob = await makeStuckJob('user-r1', 'req-done', 11 * MIN);
  await ok('stuck at 55 for 11 min + provider COMPLETED → done, render recovered', async () => {
    await sweepStuckJobs();
    const j = await store.getJob(doneJob.id);
    assert.equal(j.status, 'done');
    assert.equal(j.progress, 100);
    assert.equal(j.resultUrl, 'https://cdn.example/req-done.mp4');
    assert.equal(j.error, null);
    assert.ok(j.finishedAt);
  });
  await cleanup('user-r1');

  console.log('— recovery: provider failed the render —');
  provider.set('req-errbody', {
    status: { status: 'COMPLETED', error: 'prompt flagged by the runner', error_type: 'validation_error' },
  });
  const errBodyJob = await makeStuckJob('user-r2', 'req-errbody', 20 * MIN);
  await ok('COMPLETED-with-error → failed with the provider\'s own error', async () => {
    await sweepStuckJobs();
    const j = await store.getJob(errBodyJob.id);
    assert.equal(j.status, 'failed');
    assert.match(j.error, /validation_error/);
    assert.match(j.error, /prompt flagged by the runner/);
  });
  await cleanup('user-r2');

  provider.set('req-errstatus', { status: { status: 'ERROR' } });
  const errStatusJob = await makeStuckJob('user-r3', 'req-errstatus', 20 * MIN);
  await ok('status ERROR → failed with the provider failure message', async () => {
    await sweepStuckJobs();
    const j = await store.getJob(errStatusJob.id);
    assert.equal(j.status, 'failed');
    assert.match(j.error, /provider reported a failed render/);
  });
  await cleanup('user-r3');

  console.log('— recovery: provider still working —');
  provider.set('req-slow', { status: { status: 'IN_PROGRESS' } });
  const slowJob = await makeStuckJob('user-r4', 'req-slow', 11 * MIN);
  await ok('IN_PROGRESS at 11 min → left rendering (no premature fail)', async () => {
    await sweepStuckJobs();
    const j = await store.getJob(slowJob.id);
    assert.equal(j.status, 'rendering');
    assert.equal(j.error, null);
  });
  await ok('provider completes later → next sweep recovers it', async () => {
    provider.set('req-slow', { status: { status: 'COMPLETED' } });
    providerResults.set('req-slow', { video: { url: 'https://cdn.example/req-slow.mp4' } });
    await sweepStuckJobs();
    const j = await store.getJob(slowJob.id);
    assert.equal(j.status, 'done');
    assert.equal(j.resultUrl, 'https://cdn.example/req-slow.mp4');
  });
  await cleanup('user-r4');

  provider.set('req-forever', { status: { status: 'IN_PROGRESS' } });
  const foreverJob = await makeStuckJob('user-r5', 'req-forever', 31 * MIN);
  await ok('IN_PROGRESS past the 30-minute hard cap → failed visibly', async () => {
    await sweepStuckJobs();
    const j = await store.getJob(foreverJob.id);
    assert.equal(j.status, 'failed');
    assert.equal(j.error, 'Timed out — no progress for 10 minutes');
  });
  await cleanup('user-r5');

  console.log('— recovery: our status check is what failed —');
  provider.set('req-flaky', { statusError: 500 });
  const flakyJob = await makeStuckJob('user-r6', 'req-flaky', 11 * MIN);
  await ok('status check HTTP 500 at 11 min → left rendering, not failed', async () => {
    await sweepStuckJobs();
    const j = await store.getJob(flakyJob.id);
    assert.equal(j.status, 'rendering');
    assert.equal(j.error, null);
  });
  await ok('still unreachable past the hard cap → failed visibly', async () => {
    await store.updateJob(flakyJob.id, { startedAt: ago(31 * MIN) });
    await sweepStuckJobs();
    const j = await store.getJob(flakyJob.id);
    assert.equal(j.status, 'failed');
  });
  await cleanup('user-r6');

  console.log('— recovery: end-to-end through kickQueue —');
  provider.set('req-kick', { status: { status: 'COMPLETED' } });
  providerResults.set('req-kick', { video: { url: 'https://cdn.example/req-kick.mp4' } });
  const kickStuck = await makeStuckJob('user-r7', 'req-kick', 51 * MIN); // the incident's 51 minutes
  const kickQueued = await store.createJob({
    userId: 'user-r7',
    prompt: 'recovery proof queued',
    modelId: 'minimax-hailuo-23',
    durationSec: 10,
    status: 'queued',
    demo: false,
    imageUrl: null,
    readyAt: ago(1000),
  });
  await ok('kick recovers the 51-minute stuck job and drains the queued job behind it', async () => {
    await kickQueue();
    const stuck = await store.getJob(kickStuck.id);
    assert.equal(stuck.status, 'done');
    assert.equal(stuck.resultUrl, 'https://cdn.example/req-kick.mp4');
    const queued = await store.getJob(kickQueued.id);
    assert.equal(queued.status, 'done');
    assert.equal(queued.resultUrl, 'https://cdn.example/req-fresh.mp4');
  });
  await cleanup('user-r7');

  console.log(`  recovery proofs: ${n} checks passed`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
