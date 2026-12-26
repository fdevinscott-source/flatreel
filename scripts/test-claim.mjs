// Atomic-claim proofs (no Supabase project, no network, $0):
// store.claimJob is the guard that lets more than one poller (parallel
// Vercel invocations, the server worker) share the jobs table without
// ever double-submitting a job to fal — a double submit is a double
// bill. Proofs:
//  a. a claim moves a queued job to rendering with the render-start
//     writes (progress 5, started_at) and returns the job
//  b. a second claim on the same job returns null — exactly one owner
//  c. two claims racing in the same tick (Promise.all): exactly one wins
//  d. claims on done / unknown jobs return null
//  e. a claimed job counts against the per-user lane and is no longer
//     pickable as queued
// Runs against store.js's local JSON backend in a throwaway DATA_DIR
// (the local check-and-set is await-free, hence atomic in-process; the
// Supabase backend expresses the same contract as one conditional
// UPDATE ... WHERE status='queued', atomic in Postgres).
// Invoked by scripts/test-mapping.mjs (npm test); also runnable directly:
//   node scripts/test-claim.mjs   (exit 1 on any failure)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

// Env must be set before lib modules load — hence dynamic imports below.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flatreel-claim-test-'));
process.env.DATA_DIR = tmpDir;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.FAL_KEY;

const store = await import('../lib/store.js');
const { pickNextJob } = await import('../lib/queue.js');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`  ok ${name}`); };
const ago = (ms) => new Date(Date.now() - ms).toISOString();

let seq = 0;
async function makeJob(userId, patch = {}) {
  seq += 1;
  return store.createJob({
    userId,
    prompt: `claim proof ${seq}`,
    modelId: 'minimax-hailuo-23',
    durationSec: 10,
    status: 'queued',
    demo: true,
    imageUrl: null,
    readyAt: ago(1000),
    ...patch,
  });
}

try {
  console.log('— claim: exactly one owner —');
  const j1 = await makeJob('user-claim-a');
  await ok('claim returns the job, moved to rendering with progress 5 + startedAt', async () => {
    const claimed = await store.claimJob(j1.id);
    assert.ok(claimed);
    assert.equal(claimed.id, j1.id);
    assert.equal(claimed.status, 'rendering');
    assert.equal(claimed.progress, 5);
    assert.ok(claimed.startedAt);
    const stored = await store.getJob(j1.id);
    assert.equal(stored.status, 'rendering');
    assert.equal(stored.startedAt, claimed.startedAt);
  });
  await ok('second claim on the same job returns null', async () => {
    assert.equal(await store.claimJob(j1.id), null);
    assert.equal((await store.getJob(j1.id)).status, 'rendering');
  });

  const j2 = await makeJob('user-claim-b');
  await ok('two claims racing in the same tick: exactly one wins', async () => {
    const [c1, c2] = await Promise.all([store.claimJob(j2.id), store.claimJob(j2.id)]);
    const winners = [c1, c2].filter(Boolean);
    assert.equal(winners.length, 1);
    assert.equal(winners[0].id, j2.id);
    assert.equal((await store.getJob(j2.id)).status, 'rendering');
  });

  const j3 = await makeJob('user-claim-c', { status: 'done', progress: 100, finishedAt: ago(1000) });
  await ok('claims on a done job and on an unknown id return null', async () => {
    assert.equal(await store.claimJob(j3.id), null);
    assert.equal(await store.claimJob('no-such-job'), null);
    assert.equal((await store.getJob(j3.id)).status, 'done');
  });

  const j4 = await makeJob('user-claim-d');
  await ok('claimed job counts against the lane and leaves the queued pool', async () => {
    assert.equal((await pickNextJob())?.id, j4.id); // pickable before the claim
    await store.claimJob(j4.id);
    assert.equal(await store.countRenderingJobs('user-claim-d'), 1);
    assert.equal(await pickNextJob(), null); // nothing queued remains
  });

  console.log(`  claim proofs: ${n} checks passed`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
