import { NextResponse } from 'next/server';
import * as store from '../../../../../lib/store.js';
import { readSession } from '../../../../../lib/auth.js';
import { getModel, LANE, isDemoMode, supabaseConfigured } from '../../../../../lib/config.js';
import { checkPrompt } from '../../../../../lib/moderation.js';
import { storeImage, validateImage } from '../../../../../lib/images.js';
import {
  loadOwnedProject,
  publicProject,
  publicScene,
  validateSceneSet,
  headTrimFor,
  invalidateStitch,
} from '../../../../../lib/projects.js';

async function requireUser() {
  const session = await readSession();
  if (!session) return null;
  return store.getUserById(session.uid);
}

// Add a scene. Accepts multipart/form-data (with an optional starting-image
// file, like the New render form) or plain JSON (text-only scene). The
// scene OWNS its render spec; the image — when present — is stored once,
// here, and every later render attempt reuses the stored reference.
export async function POST(req, { params }) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id } = await params;
  const loaded = await loadOwnedProject(user.id, id);
  if (!loaded) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  const { project, scenesWithJobs } = loaded;

  let prompt, modelId, durationSec, imageFile = null;
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: 'Could not read that upload.' }, { status: 400 });
    prompt = form.get('prompt');
    modelId = form.get('modelId');
    durationSec = form.get('durationSec');
    const f = form.get('image');
    if (f && typeof f === 'object' && f.size > 0) imageFile = f;
  } else {
    ({ prompt, modelId, durationSec } = await req.json().catch(() => ({})));
  }

  const cleanPrompt = String(prompt || '').trim();
  if (cleanPrompt.length < 3 || cleanPrompt.length > 1000) {
    return NextResponse.json(
      { error: 'Describe the scene in 3–1000 characters.' },
      { status: 400 }
    );
  }
  const mod = checkPrompt(cleanPrompt);
  if (!mod.ok) return NextResponse.json({ error: mod.reason }, { status: 400 });

  const model = getModel(modelId);
  const duration = LANE.durations.includes(Number(durationSec))
    ? Number(durationSec)
    : LANE.durations[LANE.durations.length - 1];
  if (duration > LANE.maxDurationSec) {
    return NextResponse.json(
      { error: `The relaxed lane caps clips at ${LANE.maxDurationSec} seconds.` },
      { status: 400 }
    );
  }

  // Project caps (printed on the door): 30 scenes, ≤300s total requested.
  const existing = scenesWithJobs.map(({ scene }) => scene);
  const cap = validateSceneSet(existing, duration);
  if (!cap.ok) return NextResponse.json({ error: cap.error }, { status: 400 });

  let imageUrl = null;
  if (imageFile) {
    if (!model.supportsImage || !model.falImageEndpoint) {
      return NextResponse.json(
        { error: `${model.label} does not support image-to-video. Pick another model or remove the image.` },
        { status: 400 }
      );
    }
    if (!isDemoMode() && !supabaseConfigured()) {
      return NextResponse.json(
        { error: 'Image-to-video needs image storage configured (Supabase) before it can run live. Text scenes still work.' },
        { status: 503 }
      );
    }
    const buffer = Buffer.from(await imageFile.arrayBuffer());
    const check = validateImage(buffer, imageFile.type || null);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    try {
      imageUrl = await storeImage(user.id, buffer, check.contentType);
    } catch (err) {
      console.error('[scenes] image store failed', err);
      return NextResponse.json(
        { error: 'Could not store that image. Try again.' },
        { status: 500 }
      );
    }
  }

  await invalidateStitch(project);
  const scene = await store.createScene({
    projectId: id,
    position: existing.length,
    prompt: cleanPrompt,
    modelId: model.id,
    durationSec: duration,
    imageUrl,
    headTrimMs: headTrimFor(imageUrl),
  });
  const fresh = await loadOwnedProject(user.id, id);
  return NextResponse.json(
    {
      scene: publicScene(id, { scene, job: null }),
      project: publicProject(fresh.project, fresh.scenesWithJobs, { detail: true }),
    },
    { status: 201 }
  );
}
