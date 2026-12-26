// Scenes domain logic: the printed limits, the derived status roll-up,
// client-safe shapes, and the render fan-out. Kept out of lib/store.js
// (pure persistence) and out of the API routes (HTTP only), so the test
// suite can exercise every rule directly.
//
// The limits below are the ones printed on the door (landing page +
// project page) — scenes-spec §6. Change them here and in the copy
// together, never one without the other.

import * as store from './store.js';
import { publicJob } from './public-job.js';
import { createRenderForUser } from './create-render.js';
import { deleteProjectOutput } from './project-files.js';

export const SCENES = {
  maxScenesPerProject: 30,
  maxTotalDurationSec: 300, // sum of REQUESTED scene durations
  stitchHardCapSec: 330, // probed real total the stitcher refuses to exceed
  headTrimI2vMs: 500, // covers the worst observed i2v input-photo leak (~420ms)
  outputRetentionDays: 30,
  maxConcurrentStitchesPerUser: 1,
  maxConcurrentStitchesOnBox: 2,
};

// The head trim is set at scene creation, by kind: an image-to-video
// render opens with its raw input photo for the first frames (measured
// Dec 25 — up to 10 frames + a morph), so i2v scenes carry a 500ms trim
// the stitcher applies at the join. Text-to-video has no input photo and
// nothing to leak: 0. Stored per scene so the number can be tuned per
// model later without a schema change.
export function headTrimFor(imageUrl) {
  return imageUrl ? SCENES.headTrimI2vMs : 0;
}

export function validateSceneSet(existingScenes, candidateDurationSec) {
  if (existingScenes.length >= SCENES.maxScenesPerProject) {
    return {
      ok: false,
      error: `A project holds at most ${SCENES.maxScenesPerProject} scenes.`,
    };
  }
  const total =
    existingScenes.reduce((sum, s) => sum + s.durationSec, 0) + candidateDurationSec;
  if (total > SCENES.maxTotalDurationSec) {
    return {
      ok: false,
      error: `A stitched film is at most ${SCENES.maxTotalDurationSec} seconds of scenes — that scene would take this project to ${total}s.`,
    };
  }
  return { ok: true };
}

// Same cap check for an edit that changes one scene's duration.
export function validateSceneEdit(scenes, sceneId, newDurationSec) {
  const total = scenes.reduce(
    (sum, s) => sum + (s.id === sceneId ? newDurationSec : s.durationSec),
    0
  );
  if (total > SCENES.maxTotalDurationSec) {
    return {
      ok: false,
      error: `A stitched film is at most ${SCENES.maxTotalDurationSec} seconds of scenes — that change would take this project to ${total}s.`,
    };
  }
  return { ok: true };
}

// ─── Derived status roll-up ─────────────────────────────────────────────────
// NEVER stored. A project's render state is computed from its scenes'
// current jobs on every read, so it cannot drift from job state — the
// lesson of the 55% stall is that stored progress lies when a writer
// dies. The stored stitch_status overlays once stitching starts.
// scenesWithJobs: [{ scene, job|null }] in position order.
export function deriveProjectStatus(project, scenesWithJobs) {
  if (project.stitchStatus === 'queued' || project.stitchStatus === 'stitching') {
    return 'stitching';
  }
  if (project.stitchStatus === 'done') return 'stitched';
  if (project.stitchStatus === 'failed') return 'stitch-failed';
  if (!scenesWithJobs || scenesWithJobs.length === 0) return 'draft';
  let withJob = 0;
  let active = 0;
  let failed = 0;
  let done = 0;
  for (const { job } of scenesWithJobs) {
    if (!job) continue;
    withJob += 1;
    if (job.status === 'queued' || job.status === 'rendering') active += 1;
    else if (job.status === 'failed') failed += 1;
    else if (job.status === 'done') done += 1;
  }
  if (active > 0) return 'rendering';
  if (withJob === scenesWithJobs.length && done === scenesWithJobs.length) return 'ready';
  if (failed > 0) return 'partial';
  if (withJob === 0) return 'draft';
  return 'building'; // some scenes rendered, the rest not started, none failed
}

export function scenesCanStitch(project, scenesWithJobs) {
  if (!scenesWithJobs || scenesWithJobs.length === 0) return false;
  if (project.stitchStatus === 'queued' || project.stitchStatus === 'stitching') {
    return false;
  }
  return scenesWithJobs.every(({ job }) => job && job.status === 'done');
}

// ─── Loading ────────────────────────────────────────────────────────────────
// Projects read their scenes/jobs through their own queries (join via
// current_job_id), never through listJobsByUser — its 100-row cap would
// silently drop clips once a user's history passes it (spec §2).
export async function loadProjectScenes(projectId) {
  const scenes = await store.listScenesByProject(projectId);
  const withJobs = [];
  for (const scene of scenes) {
    const job = scene.currentJobId ? await store.getJob(scene.currentJobId) : null;
    withJobs.push({ scene, job });
  }
  return withJobs;
}

export async function loadOwnedProject(userId, projectId) {
  const project = await store.getProject(projectId);
  if (!project || project.userId !== userId) return null;
  const scenesWithJobs = await loadProjectScenes(projectId);
  return { project, scenesWithJobs };
}

// ─── Client-safe shapes ─────────────────────────────────────────────────────

export function publicScene(projectId, { scene, job }) {
  const { imageUrl, ...rest } = scene;
  return {
    ...rest,
    hasImage: !!imageUrl,
    imageUrl: imageUrl
      ? `/api/projects/${projectId}/scenes/${scene.id}/image`
      : null,
    job: job ? publicJob(job) : null,
  };
}

export function publicProject(project, scenesWithJobs, { detail = false } = {}) {
  const scenes = scenesWithJobs || [];
  const totalDurationSec = scenes.reduce((sum, { scene }) => sum + scene.durationSec, 0);
  const renderedDurationSec = scenes.reduce(
    (sum, { scene, job }) => sum + (job && job.status === 'done' ? scene.durationSec : 0),
    0
  );
  const out = {
    id: project.id,
    title: project.title,
    createdAt: project.createdAt,
    status: deriveProjectStatus(project, scenes),
    stitchStatus: project.stitchStatus,
    stitchError: project.stitchError,
    sceneCount: scenes.length,
    totalDurationSec,
    renderedDurationSec,
    canStitch: scenesCanStitch(project, scenes),
    output: null,
    limits: {
      maxScenes: SCENES.maxScenesPerProject,
      maxTotalDurationSec: SCENES.maxTotalDurationSec,
      outputRetentionDays: SCENES.outputRetentionDays,
    },
  };
  if (project.stitchStatus === 'done' && project.outputRef) {
    out.output = {
      durationSec: project.outputDurationSec,
      bytes: project.outputBytes,
      stitchedAt: project.stitchedAt,
      expiresAt: project.outputExpiresAt,
      url: `/api/projects/${project.id}/output`,
    };
  }
  if (detail) {
    out.scenes = scenes.map((swj) => publicScene(project.id, swj));
  }
  return out;
}

// ─── Stitch invalidation ────────────────────────────────────────────────────
// Any scene change (add/edit/reorder/delete) makes a finished or failed
// stitch stale: the output no longer matches the scene list. Reset the
// stitch lifecycle and drop the stored output file (best-effort — the
// 30-day retention sweep is the backstop for the file).
export async function invalidateStitch(project) {
  if (project.stitchStatus !== 'done' && project.stitchStatus !== 'failed') return;
  if (project.outputRef) {
    await deleteProjectOutput(project.outputRef).catch(() => {});
  }
  await store.updateProject(project.id, {
    stitchStatus: 'none',
    stitchError: null,
    outputRef: null,
    outputDurationSec: null,
    outputBytes: null,
    stitchedAt: null,
    outputExpiresAt: null,
    stitchRequestedAt: null,
  });
}

// ─── Render fan-out ─────────────────────────────────────────────────────────
// Render-all is NOT a bulk insert: it calls the one job-creation path
// once per un-rendered scene, in order — so each scene render receives
// its own fair-use readyAt from the day's running count, exactly like
// loose renders pressed one after another. A scene counts as rendered
// when its current job is queued, rendering, or done; failed and
// never-rendered scenes are (re)created. A single-scene render (sceneId)
// always creates a fresh attempt, including a re-render of a done scene
// (but never a duplicate of a scene already queued/rendering).
export async function queueSceneRenders(user, project, scenesWithJobs, { sceneId = null } = {}) {
  const jobs = [];
  const errors = [];
  let targets;
  if (sceneId) {
    const found = scenesWithJobs.find(({ scene }) => scene.id === sceneId);
    if (!found) return { jobs, errors: [{ sceneId, error: 'Scene not found.' }] };
    if (found.job && (found.job.status === 'queued' || found.job.status === 'rendering')) {
      return { jobs, errors: [{ sceneId, error: 'That scene is already rendering.' }] };
    }
    targets = [found];
  } else {
    targets = scenesWithJobs.filter(
      ({ job }) => !job || job.status === 'failed'
    );
  }
  for (const { scene } of targets) {
    const result = await createRenderForUser(user, {
      prompt: scene.prompt,
      modelId: scene.modelId,
      durationSec: scene.durationSec,
      imageUrl: scene.imageUrl,
      projectSceneId: scene.id,
    });
    if (result.error) {
      errors.push({ sceneId: scene.id, error: result.error });
      continue;
    }
    await store.updateScene(scene.id, { currentJobId: result.job.id });
    jobs.push(result.job);
  }
  return { jobs, errors };
}
