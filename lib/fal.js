// fal.ai request shaping — pure functions, unit-tested in
// scripts/test-mapping.mjs. Parameter names/types verified against the
// fal model API pages on 2026-12-24 (see lib/config.js for sources),
// aspect support re-verified 2026-12-29 (also in lib/config.js).
//
// Lane choices are 5s / 10s; each model renders its nearest supported
// duration and the dashboard copy says so plainly:
//   Hailuo 2.3 : "6" | "10"   (string enum, NO resolution/aspect params —
//                              text renders are fixed landscape; the
//                              aspect choice cannot be honored and the
//                              form warns before queueing)
//   Wan 2.5    : "5" | "10"   (string enum, resolution "720p" is REQUIRED
//                              in practice — fal defaults to 1080p pricing;
//                              aspect_ratio "16:9" | "9:16" | "1:1")
//   Veo 3.1 Lite: "6s" | "8s" (string enum, resolution "720p",
//                              aspect_ratio "16:9" | "9:16",
//                              generate_audio ONLY when the prompt asks
//                              for speech — see promptRequestsSpeech)
// Aspect applies to TEXT-to-video only: image-to-video follows the
// starting image's own frame on every model, so no aspect is ever sent
// for an image job.

// Queue-API URLs for an already-submitted request, rebuilt from the
// request_id the submit stored on the job row (provider_request_id). The
// submit response's status_url / response_url have exactly these shapes;
// rebuilding them is what lets a LATER invocation re-check a render whose
// original poller died (see sweepStuckJobs in lib/queue.js).
export function falStatusUrl(endpoint, requestId) {
  return `https://queue.fal.run/${endpoint}/requests/${requestId}/status`;
}

export function falResultUrl(endpoint, requestId) {
  return `https://queue.fal.run/${endpoint}/requests/${requestId}`;
}

// The finished-render URL inside a fal result body (shapes vary by model).
export function extractFalVideoUrl(data) {
  return data?.video?.url || data?.video_url || data?.output?.video?.url || null;
}

// A fal queue status body → a failure message, or null when the request
// has not failed. fal marks FAILED requests COMPLETED too — the failure
// rides in the status body's error/error_type fields (fal queue docs).
export function falStatusFailure(body) {
  if (!body) return null;
  if (body.error || body.error_type) {
    return `The generation provider reported a failed render (${body.error_type || 'error'}): ${body.error || 'no detail given'}`;
  }
  if (body.status === 'ERROR' || body.status === 'FAILED') {
    return 'The generation provider reported a failed render.';
  }
  return null;
}

export function falEndpointFor(model, job) {
  if (job && job.imageUrl) {
    if (!model.falImageEndpoint) return null; // no i2v route — caller fails plainly
    return model.falImageEndpoint;
  }
  return model.falEndpoint;
}

// imageUrl: a URL fal can fetch (Supabase Storage signed URL in production).
// Required when job.imageUrl is set; ignored otherwise.
// Does this prompt ask Veo to SPEAK? Veo 3.1 Lite bills audio per
// second ($0.05/s with audio vs $0.03/s silent), so the lane stays
// silent unless the prompt actually calls for speech — that keeps
// silent renders on the cheap lane price while a prompt carrying a
// spoken line no longer renders mute. Detection is deliberately
// simple and predictable:
//   • a quoted span is the primary signal — "double quotes" (straight
//     or curly) or a ‘curly single-quoted’ span;
//   • an explicit speech cue (says / said / shouts / whispers /
//     calls out, …) introducing a quote also counts — this is what
//     catches straight single-quoted dialogue ('...'), which can't be
//     detected on its own without mistaking apostrophes (don't, it's)
//     for quote marks.
// Anything else renders silent.
const QUOTED_SPAN = /"[^"\n]+"|“[^”\n]+”|‘[^’\n]+’/;
const SPEECH_CUE_QUOTE =
  /\b(?:says|said|shouts|shouted|whispers|whispered|calls\s+out|called\s+out)\b[^.!?\n]{0,40}?(?:["“‘]|(?<=[\s:])')/i;

export function promptRequestsSpeech(prompt) {
  if (!prompt) return false;
  return QUOTED_SPAN.test(prompt) || SPEECH_CUE_QUOTE.test(prompt);
}

export function buildFalInput(model, job, imageUrl) {
  const wantLong = Number(job.durationSec) >= 10;
  const input = { prompt: job.prompt };
  // Text-to-video aspect: the job's stored choice, else the lane default
  // (9:16 — vertical is the creator default since 2026-12-29). Anything
  // outside the lane's two choices falls back to the default rather than
  // sending a value fal would reject. Never applied to image jobs.
  const aspect = ['9:16', '16:9'].includes(job.aspectRatio) ? job.aspectRatio : '9:16';

  switch (model.id) {
    case 'minimax-hailuo-23':
      input.duration = wantLong ? '10' : '6';
      // No aspect_ratio exists on this endpoint — text renders come out
      // landscape whatever was picked; the form warns, we don't fake it.
      break;
    case 'wan-25':
      input.duration = wantLong ? '10' : '5';
      input.resolution = '720p';
      if (!job.imageUrl) input.aspect_ratio = aspect; // i2v follows the image
      break;
    case 'veo-31-lite':
      input.duration = wantLong ? '8s' : '6s';
      input.resolution = '720p';
      input.generate_audio = promptRequestsSpeech(job.prompt);
      if (!job.imageUrl) input.aspect_ratio = aspect; // i2v follows the image
      break;
    default:
      input.duration = wantLong ? '10' : '5';
      break;
  }

  if (job.imageUrl) {
    if (!imageUrl) throw new Error('Image job is missing its image URL.');
    input.image_url = imageUrl;
  }
  return input;
}
