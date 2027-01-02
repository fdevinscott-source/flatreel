// The ONE job-creation path. Extracted from app/api/jobs/route.js so a
// scene render and a loose render are created by literally the same code:
// validation → moderation → image store → fair-use readyAt → createJob.
// There is no second creation path and no bulk insert — Render-all on a
// project calls this once per scene, in order, so fair-use counts scene
// renders exactly like loose ones (they are the same rows in the same
// table, counted by countUserJobsToday).
//
// The caller owns the HTTP concerns: session, the subscription gate
// (canGenerate), and the after(kickQueue) that follows a successful
// creation. This module never imports next/server, so the test suite can
// exercise it directly.
//
// input: {
//   prompt, modelId, durationSec, aspectRatio,
//   imageFile?: File-like (multipart upload, loose renders),
//   imageBuffer?: { buffer, contentType } (already-validated bytes),
//   imageUrl?: string (an already-stored supabase:// / local:// reference —
//             the scene path, where the image was stored at scene creation),
//   projectSceneId?: string|null,
// }
// returns { job } or { error, status }.

import { getModel, LANE, isDemoMode, supabaseConfigured } from './config.js';
import { checkPrompt } from './moderation.js';
import { fairUseDelaySeconds } from './fairuse.js';
import { storeImage, validateImage } from './images.js';
import * as store from './store.js';

export async function createRenderForUser(user, input = {}) {
  const cleanPrompt = String(input.prompt || '').trim();
  if (cleanPrompt.length < 3 || cleanPrompt.length > 1000) {
    return { error: 'Describe your clip in 3–1000 characters.', status: 400 };
  }
  const mod = checkPrompt(cleanPrompt);
  if (!mod.ok) return { error: mod.reason, status: 400 };

  const model = getModel(input.modelId);
  const duration = LANE.durations.includes(Number(input.durationSec))
    ? Number(input.durationSec)
    : LANE.durations[LANE.durations.length - 1];
  if (duration > LANE.maxDurationSec) {
    return {
      error: `The relaxed lane caps clips at ${LANE.maxDurationSec} seconds.`,
      status: 400,
    };
  }

  // Optional first-frame image (image-to-video), from exactly one source:
  // an upload to store now, or a reference stored earlier (scene renders).
  let imageUrl = null;
  if (input.imageUrl) {
    if (!model.supportsImage || !model.falImageEndpoint) {
      return {
        error: `${model.label} does not support image-to-video. Pick another model or remove the image.`,
        status: 400,
      };
    }
    imageUrl = input.imageUrl;
  } else if (input.imageFile || input.imageBuffer) {
    if (!model.supportsImage || !model.falImageEndpoint) {
      return {
        error: `${model.label} does not support image-to-video. Pick another model or remove the image.`,
        status: 400,
      };
    }
    if (!isDemoMode() && !supabaseConfigured()) {
      // Live renders fetch the image from Supabase Storage; local disk on
      // Vercel is ephemeral and unreachable by fal. Say so, don't fake it.
      return {
        error: 'Image-to-video needs image storage configured (Supabase) before it can run live. Text renders still work.',
        status: 503,
      };
    }
    let buffer;
    let contentType;
    if (input.imageBuffer) {
      ({ buffer, contentType } = input.imageBuffer);
    } else {
      buffer = Buffer.from(await input.imageFile.arrayBuffer());
      const check = validateImage(buffer, input.imageFile.type || null);
      if (!check.ok) return { error: check.error, status: 400 };
      contentType = check.contentType;
    }
    try {
      imageUrl = await storeImage(user.id, buffer, contentType);
    } catch (err) {
      console.error('[create-render] image store failed', err);
      return { error: 'Could not store that image. Try again.', status: 500 };
    }
  }

  // Fair-use wait: heavy days start later, never blocked (research §2 #5).
  const jobsToday = await store.countUserJobsToday(user.id);
  const delay = fairUseDelaySeconds(jobsToday, user.planTier);
  const readyAt = new Date(Date.now() + delay * 1000).toISOString();

  // Frame for a TEXT render (image renders follow their image's frame —
  // aspect is meaningless there and is stored as null). Loose renders
  // default to the lane's vertical-first default (9:16); scene renders
  // stay 16:9 because the stitch conforms every clip to a landscape
  // frame. An unrecognized value falls back to the same defaults rather
  // than failing the render.
  const aspectRatio = imageUrl
    ? null
    : LANE.aspects.includes(input.aspectRatio)
      ? input.aspectRatio
      : input.projectSceneId
        ? '16:9'
        : LANE.defaultAspect;

  const job = await store.createJob({
    userId: user.id,
    prompt: cleanPrompt,
    modelId: model.id,
    durationSec: duration,
    aspectRatio,
    status: 'queued',
    demo: isDemoMode(),
    imageUrl,
    readyAt,
    projectSceneId: input.projectSceneId || null,
  });
  return { job };
}
