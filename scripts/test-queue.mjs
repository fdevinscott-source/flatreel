// Queue behavior proofs (no Supabase project, no network, $0):
//  a. per-user concurrency cap is 2 — a second render may start while one
//     is active, a third waits, the cap is per-user, and the fair-use
//     readyAt wait still gates job starts
//  b. the stuck-job sweep fails a 'rendering' job with no progress for
//     10+ minutes (the 2026-12-25 incident: progress 55 for 51 minutes),
//     leaves fresh renders and non-rendering jobs alone, and frees the
//     lane so the next queued job can start
// Runs against store.js's local JSON backend in a throwaway DATA_DIR.
// Invoked by scripts/test-mapping.mjs (npm test); also runnable directly:
//   node scripts/test-queue.mjs   (exit 1 on any failure)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

// Env must be set before lib modules load — hence dynamic imports below.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flatreel-queue-test-'));
process.env.DATA_DIR = tmpDir;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.FAL_KEY; // demo mode: no provider calls are made here anyway

const store = await import('../lib/store.js');
const { LANE } = await import('../lib/config.js');
const { pickNextJob, sweepStuckJobs } = await import('../lib/queue.js');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`  ok ${name}`); };
const MIN = 60 * 1000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();

let seq = 0;
async function makeJob(userId, patch = {}) {
  seq += 1;
  return store.createJob({
    userId,
    prompt: `queue proof ${seq}`,
    modelId: 'minimax-hailuo-23',
    durationSec: 10,
    status: 'queued',
    demo: true,
    imageUrl: null,
    readyAt: ago(1000), // fair-use wait already elapsed unless overridden
    ...patch,
  });
}

// pickNextJob scans every user's queued jobs in creation order, so each
// scenario closes its own jobs out before the next one runs.
async function cleanup(userId) {
  for (const j of await store.listJobsByUser(userId)) {
    if (j.status === 'queued' || j.status === 'rendering') {
      await store.updateJob(j.id, { status: 'done' });
    }
  }
}

try {
  console.log('— queue: per-user concurrency cap —');
  await ok('lane cap is 2 concurrent renders per user', () => {
    assert.equal(LANE.concurrencyPerUser, 2);
  });

  const a = await makeJob('user-a');
  await ok('first queued job is picked when nothing is rendering', async () => {
    assert.equal((await pickNextJob())?.id, a.id);
  });
  await cleanup('user-a');

  await makeJob('user-b', { status: 'rendering', startedAt: ago(60 * 1000) });
  const bQueued = await makeJob('user-b');
  await ok('second render may start while one is already active', async () => {
    assert.equal(await store.countRenderingJobs('user-b'), 1);
    assert.equal(await store.hasRenderingJob('user-b'), true);
    assert.equal((await pickNextJob())?.id, bQueued.id);
  });
  await cleanup('user-b');

  await makeJob('user-c', { status: 'rendering', startedAt: ago(60 * 1000) });
  await makeJob('user-c', { status: 'rendering', startedAt: ago(30 * 1000) });
  const cQueued = await makeJob('user-c');
  await ok('third job waits while two renders are active', async () => {
    assert.equal(await store.countRenderingJobs('user-c'), 2);
    assert.equal(await pickNextJob(), null);
    assert.equal((await store.getJob(cQueued.id)).status, 'queued');
  });
  await cleanup('user-c');

  await makeJob('user-d', { status: 'rendering', startedAt: ago(60 * 1000) });
  await makeJob('user-d', { status: 'rendering', startedAt: ago(30 * 1000) });
  await makeJob('user-d'); // capped out — must be skipped, not returned
  const eQueued = await makeJob('user-e');
  await ok('cap is per-user: another user\'s job still starts', async () => {
    assert.equal((await pickNextJob())?.id, eQueued.id);
  });
  await cleanup('user-d');
  await cleanup('user-e');

  await makeJob('user-f', { readyAt: new Date(Date.now() + 60 * 1000).toISOString() });
  await ok('fair-use readyAt wait still gates job starts', async () => {
    assert.equal(await pickNextJob(), null);
  });
  await cleanup('user-f');

  console.log('— queue: stuck-job sweep —');
  const gStuck = await makeJob('user-g', { status: 'rendering', progress: 55, startedAt: ago(51 * MIN) });
  await ok('render stuck 51 minutes at progress 55 is failed with the timeout error', async () => {
    await sweepStuckJobs();
    const j = await store.getJob(gStuck.id);
    assert.equal(j.status, 'failed');
    assert.equal(j.error, 'Timed out — no progress for 10 minutes');
    assert.equal(j.progress, 0);
    assert.ok(j.finishedAt);
  });

  const hFresh = await makeJob('user-h', { status: 'rendering', progress: 55, startedAt: ago(2 * MIN) });
  await ok('fresh render (2 minutes in) is left alone', async () => {
    await sweepStuckJobs();
    const j = await store.getJob(hFresh.id);
    assert.equal(j.status, 'rendering');
    assert.equal(j.error, null);
  });
  await cleanup('user-h');

  const iNine = await makeJob('user-i', { status: 'rendering', startedAt: ago(9 * MIN) });
  const iEleven = await makeJob('user-i', { status: 'rendering', startedAt: ago(11 * MIN) });
  await ok('threshold is 10 minutes: 9-minute render survives, 11-minute render is swept', async () => {
    await sweepStuckJobs();
    assert.equal((await store.getJob(iNine.id)).status, 'rendering');
    assert.equal((await store.getJob(iEleven.id)).status, 'failed');
  });
  await cleanup('user-i');

  const jQueued = await makeJob('user-j', { createdAt: ago(60 * MIN) });
  const jDone = await makeJob('user-j', { status: 'done', progress: 100, finishedAt: ago(30 * MIN) });
  await ok('sweep touches only rendering jobs (old queued and done jobs untouched)', async () => {
    await sweepStuckJobs();
    assert.equal((await store.getJob(jQueued.id)).status, 'queued');
    assert.equal((await store.getJob(jDone.id)).status, 'done');
  });
  await cleanup('user-j');

  await makeJob('user-k', { status: 'rendering', progress: 55, startedAt: ago(51 * MIN) });
  await makeJob('user-k', { status: 'rendering', progress: 15, startedAt: ago(30 * MIN) });
  const kQueued = await makeJob('user-k');
  await ok('sweep frees the lane: queued job behind stuck renders becomes pickable', async () => {
    assert.equal(await pickNextJob(), null); // both slots held by stuck renders
    assert.equal(await sweepStuckJobs(), 2);
    assert.equal((await pickNextJob())?.id, kQueued.id);
  });
  await cleanup('user-k');

  console.log(`  queue proofs: ${n} checks passed`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
