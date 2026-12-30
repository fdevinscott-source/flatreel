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

// A fal RESULT body for a failed request → a failure CLASS plus a
// plain-English message, or null when the body is not a fal error
// body. The class is what lib/queue.js acts on; the message is what
// the user reads. Classes:
//   'model_moderated'    — the model RAN (status said COMPLETED with
//                          inference time) and its own output checker
//                          refused the finished render: loc ["body"],
//                          categories ["model_moderated"], no field
//                          named. The ONLY class the one-retry Wan
//                          fallback fires on (see lib/queue.js).
//   'input_flagged'      — a content checker flagged the prompt
//                          and/or the starting image (loc names the
//                          field; categories say why).
//   'no_media_generated' — the model produced nothing from the input.
//   'provider_error'     — any other fal detail entry (keeps fal's msg).
// Measured live 2026-12-30: a moderated render's STATUS body says
// COMPLETED with real inference metrics and NO error fields — the
// refusal only exists here, as HTTP 422 from the result endpoint,
// shaped:
//   { detail: [ { loc: ["body"] | ["body","prompt"] | ["body","image_url"],
//                 msg, type: "content_policy_violation" |
//                 "no_media_generated", url,
//                 input: <fal echoes the request back — NEVER persist
//                 it: for image jobs it embeds the signed image URL,
//                 token included>,
//                 categories: ["model_moderated"] | ["sexual"] | … } ] }
// So parse the detail and compose our own sentence; never store the
// raw body (the old path sliced it at 200 chars, cutting the message
// off mid-URL and dropping `categories` — the most diagnostic field).
function analyzeFalResult(data) {
  const detail = Array.isArray(data?.detail) ? data.detail : null;
  if (!detail || detail.length === 0) return null;
  const parts = [];
  let kind = null;
  // Aggregate content_policy_violation entries first: fal emits one
  // entry per flagged field (prompt, image_url) and the sentence
  // should name them together, with the union of categories.
  const violations = detail.filter((d) => d && d.type === 'content_policy_violation');
  if (violations.length) {
    const fields = new Set();
    const cats = new Set();
    let modelModerated = false;
    for (const d of violations) {
      const loc = (Array.isArray(d.loc) ? d.loc : []).filter((p) => p !== 'body');
      loc.forEach((f) => fields.add(f));
      (Array.isArray(d.categories) ? d.categories : []).forEach((c) => cats.add(c));
      if (loc.length === 0 && cats.has('model_moderated')) modelModerated = true;
    }
    if (modelModerated && fields.size === 0) {
      // The model RAN (status said COMPLETED with inference time)
      // and its own checker refused the finished frames. Veo's
      // checker does this to photorealistic people in particular.
      kind = 'model_moderated';
      parts.push(
        "This model's built-in content checker rejected the finished render. " +
          'It often refuses photorealistic people. Try Wan 2.5, or a different starting image.'
      );
    } else {
      kind = 'input_flagged';
      const what = fields.has('image_url')
        ? fields.has('prompt')
          ? 'your prompt and your starting image'
          : 'your starting image'
        : 'your prompt';
      const cat = cats.size ? ` (flagged as: ${[...cats].join(', ')})` : '';
      parts.push(
        `The content checker flagged ${what}${cat}. Adjust it and try again — a different model may also accept it.`
      );
    }
  }
  for (const d of detail) {
    if (!d || typeof d !== 'object' || d.type === 'content_policy_violation') continue;
    if (d.type === 'no_media_generated') {
      if (!kind) kind = 'no_media_generated';
      parts.push(
        'The model could not generate a video from that prompt and image. ' +
          'Check the prompt fits the image, or try a different model.'
      );
    } else if (d.msg) {
      if (!kind) kind = 'provider_error';
      parts.push(
        `The generation provider reported a failed render (${d.type || 'error'}): ${d.msg}`
      );
    }
  }
  return parts.length ? { kind, message: parts.join(' ') } : null;
}

// The plain-English failure message for a fal result body, or null
// when the body is not a fal error body.
export function falResultFailure(data) {
  const a = analyzeFalResult(data);
  return a ? a.message : null;
}

// The failure CLASS for a fal result body (see analyzeFalResult), or
// null when the body is not a fal error body.
export function falFailureKind(data) {
  const a = analyzeFalResult(data);
  return a ? a.kind : null;
}

// Parse a raw error body (submit or result) as JSON and describe it
// with falResultFailure; null when it is not a fal error body.
export function falErrorBodyFailure(text) {
  if (!text) return null;
  try {
    return falResultFailure(JSON.parse(text));
  } catch {
    return null;
  }
}

// The failure CLASS for a raw error body (submit or result); null
// when it is not a fal error body.
export function falErrorBodyKind(text) {
  if (!text) return null;
  try {
    return falFailureKind(JSON.parse(text));
  } catch {
    return null;
  }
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
