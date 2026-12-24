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
