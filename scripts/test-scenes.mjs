// Scenes proofs (no Supabase project, no network, $0):
//  a. project/scene store CRUD on the local backend (fresh db defaults)
//  b. printed caps enforced: 30 scenes/project, ≤300s requested total
//  c. head_trim_ms defaults: 500 for image scenes, 0 for text scenes
//  d. the derived status roll-up across the full state matrix
//  e. claimStitch: exactly one stitcher owns a project
//  f. render fan-out: Render-all creates ordinary jobs through the one
//     creation path — countUserJobsToday rises by exactly N and the
//     fair-use readyAt staggers per the tiers; failed scenes re-render,
//     done scenes are skipped, a single done scene re-renders on request
//  g. demo stitch end-to-end through the stitcher's claim loop, and a
//     stitch requested before scenes finish settles FAILED, visibly
//  h. stitch command construction: per-clip trims, 1280×720/24fps
//     conform, silence slices for audio-less clips, one concat
//  i. REAL ffmpeg stitch on synthetic mixed-spec clips (1366×768@24
//     with audio + 1280×720@30 without): one 1280×720/24fps MP4 out,
//     duration ≈ Σ durations − Σ trims, audio + video streams present
// Runs in DEMO mode (no FAL_KEY) against store.js's local JSON backend
// in a throwaway DATA_DIR. Invoked by scripts/test-mapping.mjs
// (npm test); also runnable directly: node scripts/test-scenes.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);

// Env must be set before lib modules load — hence dynamic imports below.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flatreel-scenes-test-'));
process.env.DATA_DIR = tmpDir;
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.FAL_KEY; // demo mode: simulated renders, placeholder stitch
delete process.env.R2_ACCOUNT_ID;
delete process.env.R2_ACCESS_KEY_ID;
delete process.env.R2_SECRET_ACCESS_KEY;
delete process.env.R2_BUCKET;

const store = await import('../lib/store.js');
const {
  SCENES,
  headTrimFor,
  validateSceneSet,
  validateSceneEdit,
  deriveProjectStatus,
  scenesCanStitch,
  loadProjectScenes,
  queueSceneRenders,
} = await import('../lib/projects.js');
const { buildStitchArgs, stitchFiles, probeClip, createStitcher } = await import(
  '../worker/stitch.js'
);

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`  ok ${name}`); };

async function makeProject(userId, sceneSpecs) {
  const project = await store.createProject({ userId, title: 'proof project' });
  const scenes = [];
  for (let i = 0; i < sceneSpecs.length; i++) {
    scenes.push(
      await store.createScene({
        projectId: project.id,
        position: i,
        prompt: `scene ${i + 1}`,
        modelId: 'minimax-hailuo-23',
        durationSec: sceneSpecs[i],
        imageUrl: null,
        headTrimMs: 0,
      })
    );
  }
  return { project, scenes };
}

try {
  console.log('— scenes: store CRUD on a fresh local db —');
  await ok('create/get/list projects + scenes (loadDb array defaults)', async () => {
    const { project, scenes } = await makeProject('user-crud', [10, 5]);
    assert.equal((await store.getProject(project.id)).title, 'proof project');
    assert.equal((await store.listProjectsByUser('user-crud')).length, 1);
    const listed = await store.listScenesByProject(project.id);
    assert.deepEqual(listed.map((s) => s.position), [0, 1]);
    assert.deepEqual(listed.map((s) => s.id), scenes.map((s) => s.id));
    await store.deleteProject(project.id);
    assert.equal(await store.getProject(project.id), null);
    assert.equal((await store.listScenesByProject(project.id)).length, 0);
  });

  console.log('— scenes: caps + trim defaults —');
  await ok('30 scenes / 300s pass; the 31st scene and the 301st second are rejected', async () => {
    const full = Array.from({ length: 30 }, () => ({ durationSec: 10 }));
    assert.equal(validateSceneSet(full.slice(0, 29), 10).ok, true); // 30th scene, 300s exactly
    assert.equal(validateSceneSet(full, 5).ok, false); // 31st scene
    const almost = Array.from({ length: 29 }, () => ({ durationSec: 10 }));
    assert.equal(validateSceneSet(almost, 10).ok, true); // 300s exactly
    const over = validateSceneSet(almost, 11);
    assert.equal(over.ok, false);
    assert.match(over.error, /300/);
    assert.equal(validateSceneEdit(almost.map((s, i) => ({ ...s, id: `s${i}` })), 's0', 20).ok, true); // 300s exactly
    assert.equal(validateSceneEdit(almost.map((s, i) => ({ ...s, id: `s${i}` })), 's0', 21).ok, false); // 301s
  });
  await ok('head trim: 500ms for image scenes, 0 for text scenes', async () => {
    assert.equal(headTrimFor(null), 0);
    assert.equal(headTrimFor('supabase://uploads/u/x.png'), SCENES.headTrimI2vMs);
    assert.equal(SCENES.headTrimI2vMs, 500);
  });

  console.log('— scenes: derived roll-up —');
  await ok('roll-up matrix: draft/building/rendering/partial/ready + stitch overlay', async () => {
    const base = { stitchStatus: 'none' };
    const swj = (jobs) => jobs.map((job, i) => ({ scene: { id: `s${i}` }, job }));
    const J = (status) => (status ? { status } : null);
    assert.equal(deriveProjectStatus(base, []), 'draft');
    assert.equal(deriveProjectStatus(base, swj([null, null])), 'draft');
    assert.equal(deriveProjectStatus(base, swj([J('done'), null])), 'building');
    assert.equal(deriveProjectStatus(base, swj([J('queued'), null])), 'rendering');
    assert.equal(deriveProjectStatus(base, swj([J('rendering'), J('done')])), 'rendering');
    assert.equal(deriveProjectStatus(base, swj([J('failed'), null])), 'partial');
    assert.equal(deriveProjectStatus(base, swj([J('failed'), J('done')])), 'partial');
    assert.equal(deriveProjectStatus(base, swj([J('done'), J('done')])), 'ready');
    assert.equal(deriveProjectStatus({ stitchStatus: 'queued' }, swj([J('done')])), 'stitching');
    assert.equal(deriveProjectStatus({ stitchStatus: 'stitching' }, swj([J('done')])), 'stitching');
    assert.equal(deriveProjectStatus({ stitchStatus: 'done' }, swj([J('done')])), 'stitched');
    assert.equal(deriveProjectStatus({ stitchStatus: 'failed' }, swj([J('done')])), 'stitch-failed');
    assert.equal(scenesCanStitch(base, swj([J('done'), J('done')])), true);
    assert.equal(scenesCanStitch(base, swj([J('done'), null])), false);
    assert.equal(scenesCanStitch(base, []), false);
  });

  console.log('— scenes: stitch claim —');
  await ok('claimStitch: first claim wins, second gets null, unrequested gets null', async () => {
    const { project } = await makeProject('user-claim', [5]);
    assert.equal(await store.claimStitch(project.id), null); // still 'none'
    await store.updateProject(project.id, {
      stitchStatus: 'queued',
      stitchRequestedAt: new Date().toISOString(),
    });
    const [first, second] = await Promise.all([
      store.claimStitch(project.id),
      store.claimStitch(project.id),
    ]);
    assert.ok(first && first.stitchStatus === 'stitching');
    assert.equal(second, null);
  });

  console.log('— scenes: render fan-out through the one creation path —');
  const fanUser = { id: 'user-fanout' };
  const fan = await makeProject(fanUser.id, [10, 10, 5]);
  await ok('render-all creates 3 ordinary jobs, links both ways, fair-use count +3', async () => {
    const before = await store.countUserJobsToday(fanUser.id);
    const scenesWithJobs = await loadProjectScenes(fan.project.id);
    const { jobs, errors } = await queueSceneRenders(fanUser, fan.project, scenesWithJobs);
    assert.deepEqual(errors, []);
    assert.equal(jobs.length, 3);
    assert.equal((await store.countUserJobsToday(fanUser.id)) - before, 3);
    for (const [i, job] of jobs.entries()) {
      assert.equal(job.projectSceneId, fan.scenes[i].id);
      assert.equal(job.status, 'queued');
      const scene = await store.getScene(fan.scenes[i].id);
      assert.equal(scene.currentJobId, job.id);
    }
  });
  await ok('re-render pass: failed scenes re-created, active/done scenes skipped', async () => {
    const scene0 = await store.getScene(fan.scenes[0].id);
    const firstJob = await store.getJob(scene0.currentJobId);
    assert.ok(firstJob, 'scene 1 has a current job after render-all');
    await store.updateJob(firstJob.id, { status: 'failed', error: 'provider said no' });
    const scenesWithJobs = await loadProjectScenes(fan.project.id);
    const { jobs, errors } = await queueSceneRenders(fanUser, fan.project, scenesWithJobs);
    assert.deepEqual(errors, []);
    assert.equal(jobs.length, 1); // only the failed scene
    assert.equal(jobs[0].projectSceneId, fan.scenes[0].id);
    assert.notEqual(jobs[0].id, firstJob.id); // a fresh attempt; the old one stays in history
    // single-scene render of a still-queued scene is refused, not duplicated
    const again = await queueSceneRenders(fanUser, fan.project, await loadProjectScenes(fan.project.id), {
      sceneId: fan.scenes[1].id,
    });
    assert.equal(again.jobs.length, 0);
    assert.match(again.errors[0].error, /already rendering/);
  });
  await ok('fair-use readyAt staggers across a 12-scene render-all (0s ×10, then 30s)', async () => {
    const staggerUser = { id: 'user-stagger' };
    const big = await makeProject(staggerUser.id, Array(12).fill(5));
    const startedAt = Date.now();
    const { jobs } = await queueSceneRenders(
      staggerUser,
      big.project,
      await loadProjectScenes(big.project.id)
    );
    assert.equal(jobs.length, 12);
    const offsets = jobs.map((j) => Date.parse(j.readyAt) - startedAt);
    assert.ok(offsets[0] < 5000, `first job offset ${offsets[0]}ms`);
    assert.ok(offsets[9] < 5000, `tenth job offset ${offsets[9]}ms`);
    assert.ok(offsets[10] >= 25000, `eleventh job offset ${offsets[10]}ms — the 30s tier`);
    assert.ok(offsets[11] >= 25000, `twelfth job offset ${offsets[11]}ms — the 30s tier`);
  });

  console.log('— scenes: demo stitch through the claim loop —');
  await ok('all scenes done → stitch claims, settles done with a labeled placeholder + 30d expiry', async () => {
    const demoUser = { id: 'user-demo-stitch' };
    const dp = await makeProject(demoUser.id, [10, 5]);
    const { jobs } = await queueSceneRenders(demoUser, dp.project, await loadProjectScenes(dp.project.id));
    for (const job of jobs) {
      await store.updateJob(job.id, { status: 'done', progress: 100, resultUrl: '/api/demo-clip' });
    }
    await store.updateProject(dp.project.id, {
      stitchStatus: 'queued',
      stitchRequestedAt: new Date().toISOString(),
    });
    const stitcher = createStitcher({});
    await stitcher.stitchTick();
    await stitcher.drain();
    const settled = await store.getProject(dp.project.id);
    assert.equal(settled.stitchStatus, 'done');
    assert.equal(settled.outputRef, 'demo://placeholder');
    assert.equal(settled.outputDurationSec, 15);
    const days = (Date.parse(settled.outputExpiresAt) - Date.now()) / 86400000;
    assert.ok(days > 29 && days <= 30, `expiry in ${days.toFixed(2)} days`);
  });
  await ok('stitch requested before scenes finish settles FAILED with the reason — never a hang', async () => {
    const early = await makeProject('user-early-stitch', [10]);
    await store.updateProject(early.project.id, {
      stitchStatus: 'queued',
      stitchRequestedAt: new Date().toISOString(),
    });
    const stitcher = createStitcher({});
    await stitcher.stitchTick();
    await stitcher.drain();
    const settled = await store.getProject(early.project.id);
    assert.equal(settled.stitchStatus, 'failed');
    assert.match(settled.stitchError, /finished render/);
  });

  console.log('— stitch: command construction —');
  await ok('trims + conform + silence slices + one concat, libx264/aac', async () => {
    const { args, filterComplex } = buildStitchArgs(
      [
        { path: 'a.mp4', trimMs: 500, durationSec: 10.125, hasAudio: true },
        { path: 'b.mp4', trimMs: 0, durationSec: 5, hasAudio: false },
      ],
      'out.mp4'
    );
    assert.ok(filterComplex.includes('[0:v]trim=start=0.500'));
    assert.ok(filterComplex.includes('[0:a]atrim=start=0.500'));
    assert.ok(filterComplex.includes('scale=1280:720'));
    assert.ok(filterComplex.includes('pad=1280:720'));
    assert.ok(filterComplex.includes('fps=24'));
    // the silent clip's slice starts where the first clip ends (10.125 − 0.5)
    assert.ok(filterComplex.includes('[2:a]atrim=start=9.625:end=14.625'));
    assert.ok(filterComplex.includes('concat=n=2:v=1:a=1'));
    assert.ok(args.includes('anullsrc=channel_layout=stereo:sample_rate=48000'));
    assert.ok(args.includes('libx264'));
    assert.ok(args.includes('aac'));
    const allAudio = buildStitchArgs(
      [{ path: 'a.mp4', trimMs: 0, durationSec: 5, hasAudio: true }],
      'out.mp4'
    );
    assert.ok(!allAudio.args.includes('lavfi'), 'no silence input when every clip has audio');
  });

  console.log('— stitch: real ffmpeg proof on synthetic mixed-spec clips —');
  await ok('1366×768@24 + audio and 1280×720@30 silent → one 1280×720/24fps MP4, duration = Σ − trims', async () => {
    const dir = fs.mkdtempSync(path.join(tmpDir, 'ffmpeg-proof-'));
    const clipA = path.join(dir, 'a.mp4');
    const clipB = path.join(dir, 'b.mp4');
    const out = path.join(dir, 'out.mp4');
    await execFileP('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'color=c=red:s=1366x768:r=24:d=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:d=2',
      '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac',
      clipA,
    ]);
    await execFileP('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'color=c=blue:s=1280x720:r=30:d=1.5',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      clipB,
    ]);
    const result = await stitchFiles(
      [
        { path: clipA, trimMs: 500 }, // i2v-style head trim
        { path: clipB, trimMs: 0 },
      ],
      out
    );
    assert.equal(result.width, 1280);
    assert.equal(result.height, 720);
    assert.ok(Math.abs(result.fps - 24) < 0.5, `fps ${result.fps}`);
    // (2.0 − 0.5) + 1.5 = 3.0s, ±0.35 for frame/encoder rounding
    assert.ok(Math.abs(result.durationSec - 3.0) < 0.35, `duration ${result.durationSec}`);
    assert.ok(result.bytes > 0);
    const probe = await probeClip(out);
    assert.equal(probe.hasAudio, true, 'output carries an audio stream');
  });

  console.log(`  scenes proofs: ${n} checks passed`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
