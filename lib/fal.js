// fal.ai request shaping — pure functions, unit-tested in
// scripts/test-mapping.mjs. Parameter names/types verified against the
// fal model API pages on 2026-12-24 (see lib/config.js for sources).
//
// Lane choices are 5s / 10s; each model renders its nearest supported
// duration and the dashboard copy says so plainly:
//   Hailuo 2.3 : "6" | "10"   (string enum, no resolution/aspect params)
//   Wan 2.5    : "5" | "10"   (string enum, resolution "720p" is REQUIRED
//                              in practice — fal defaults to 1080p pricing)
//   Veo 3.1 Lite: "6s" | "8s" (string enum, resolution "720p",
//                              generate_audio false — silent lane pricing)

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
export function buildFalInput(model, job, imageUrl) {
  const wantLong = Number(job.durationSec) >= 10;
  const input = { prompt: job.prompt };

  switch (model.id) {
    case 'minimax-hailuo-23':
      input.duration = wantLong ? '10' : '6';
      break;
    case 'wan-25':
      input.duration = wantLong ? '10' : '5';
      input.resolution = '720p';
      if (!job.imageUrl) input.aspect_ratio = '16:9'; // i2v follows the image
      break;
    case 'veo-31-lite':
      input.duration = wantLong ? '8s' : '6s';
      input.resolution = '720p';
      input.generate_audio = false;
      if (!job.imageUrl) input.aspect_ratio = '16:9'; // i2v: "auto" default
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
