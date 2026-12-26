import { NextResponse } from 'next/server';
import * as store from '../../../../../../lib/store.js';
import { readSession } from '../../../../../../lib/auth.js';
import { getModel, LANE } from '../../../../../../lib/config.js';
import { checkPrompt } from '../../../../../../lib/moderation.js';
import {
  loadOwnedProject,
  publicProject,
  validateSceneEdit,
  invalidateStitch,
} from '../../../../../../lib/projects.js';

async function requireUser() {
  const session = await readSession();
  if (!session) return null;
  return store.getUserById(session.uid);
}

async function loadScene(user, projectId, sceneId) {
  const loaded = await loadOwnedProject(user.id, projectId);
  if (!loaded) return null;
  const found = loaded.scenesWithJobs.find(({ scene }) => scene.id === sceneId);
  if (!found) return null;
  return { ...loaded, scene: found.scene };
}

// PATCH: edit prompt/model/duration and/or move the scene to a new
// position. Editing the render spec resets the scene to un-rendered (its
// old job stays in the user's history as a past attempt). Reorder swaps
// positions via a temporary slot because (project_id, position) is
// unique in Postgres — a direct two-step swap would collide mid-flight.
export async function PATCH(req, { params }) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id, sceneId } = await params;
  const ctx = await loadScene(user, id, sceneId);
  if (!ctx) return NextResponse.json({ error: 'Scene not found.' }, { status: 404 });
  const { project, scenesWithJobs, scene } = ctx;
  const body = await req.json().catch(() => ({}));

  const patch = {};
  let specChanged = false;

  if (body.prompt !== undefined) {
    const clean = String(body.prompt || '').trim();
    if (clean.length < 3 || clean.length > 1000) {
      return NextResponse.json(
        { error: 'Describe the scene in 3–1000 characters.' },
        { status: 400 }
      );
    }
    const mod = checkPrompt(clean);
    if (!mod.ok) return NextResponse.json({ error: mod.reason }, { status: 400 });
    if (clean !== scene.prompt) {
      patch.prompt = clean;
      specChanged = true;
    }
  }
  if (body.modelId !== undefined) {
    const model = getModel(body.modelId);
    if (model.id !== scene.modelId) {
      patch.modelId = model.id;
      specChanged = true;
    }
  }
  if (body.durationSec !== undefined) {
    const duration = LANE.durations.includes(Number(body.durationSec))
      ? Number(body.durationSec)
      : LANE.durations[LANE.durations.length - 1];
    if (duration !== scene.durationSec) {
      const cap = validateSceneEdit(
        scenesWithJobs.map(({ scene: s }) => s),
        sceneId,
        duration
      );
      if (!cap.ok) return NextResponse.json({ error: cap.error }, { status: 400 });
      patch.durationSec = duration;
      specChanged = true;
    }
  }
  if (specChanged) patch.currentJobId = null; // back to un-rendered

  let targetPosition = null;
  if (body.position !== undefined) {
    const n = scenesWithJobs.length;
    const wanted = Math.max(0, Math.min(n - 1, Math.trunc(Number(body.position))));
    if (Number.isFinite(wanted) && wanted !== scene.position) targetPosition = wanted;
  }

  if (Object.keys(patch).length > 0) {
    await invalidateStitch(project);
    await store.updateScene(sceneId, patch);
  }

  if (targetPosition !== null) {
    await invalidateStitch(project);
    const other = scenesWithJobs.find(({ scene: s }) => s.position === targetPosition);
    if (other) {
      await store.updateScene(sceneId, { position: -1 });
      await store.updateScene(other.scene.id, { position: scene.position });
      await store.updateScene(sceneId, { position: targetPosition });
    }
  }

  const fresh = await loadOwnedProject(user.id, id);
  return NextResponse.json({
    project: publicProject(fresh.project, fresh.scenesWithJobs, { detail: true }),
  });
}

export async function DELETE(_req, { params }) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id, sceneId } = await params;
  const ctx = await loadScene(user, id, sceneId);
  if (!ctx) return NextResponse.json({ error: 'Scene not found.' }, { status: 404 });
  await invalidateStitch(ctx.project);
  await store.deleteScene(sceneId);
  // Re-pack positions to 0..n-1. Two passes via a high offset so the
  // unique (project_id, position) constraint never sees a duplicate.
  const remaining = await store.listScenesByProject(id);
  for (let i = 0; i < remaining.length; i++) {
    if (remaining[i].position !== i + 1000) {
      await store.updateScene(remaining[i].id, { position: i + 1000 });
    }
  }
  for (let i = 0; i < remaining.length; i++) {
    await store.updateScene(remaining[i].id, { position: i });
  }
  const fresh = await loadOwnedProject(user.id, id);
  return NextResponse.json({
    project: publicProject(fresh.project, fresh.scenesWithJobs, { detail: true }),
  });
}
