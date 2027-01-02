// ─── FlatReel central config ────────────────────────────────────────────────
// The product name lives HERE (plus NEXT_PUBLIC_PRODUCT_NAME). Rename the
// product by changing this one value / env var — nowhere else.

export const PRODUCT_NAME = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'FlatReel';

export const STARTER_PRICE_USD = 18; // Starter door: paid from day one, no trial at any term
export const STARTER_ANNUAL_PRICE_USD = 180;
export const CREATOR_PRICE_USD = 29;
export const CREATOR_ANNUAL_PRICE_USD = 290;
export const PRICE_USD = 49; // flat monthly subscription, no credits anywhere
export const TRIAL_DAYS = 3; // free trial, card on file, charged only when the trial ends
export const ANNUAL_PRICE_USD = 468; // $39/mo billed yearly — churn defense (research §2)

// Relaxed-lane guardrails (research §2 — these ARE the product):
// unlimited generations, throttled by speed, never by count.
export const LANE = {
  name: 'Relaxed Lane',
  resolution: '720p',
  maxDurationSec: 10,
  durations: [5, 10], // seconds (user-facing choices; see lib/fal.js for the
  // per-model mapping — Hailuo renders 6/10s, Veo Lite renders 6/8s)
  aspects: ['9:16', '16:9'], // text-to-video frame choices (vertical first —
  // the creator audience posts to TikTok / Reels / Shorts)
  defaultAspect: '9:16', // text-to-video default; image-to-video always
  // follows the starting image, and scene renders stay 16:9 (the stitch
  // conforms to a landscape frame — see lib/create-render.js)
  concurrencyPerUser: 2, // two active renders per user, hard cap (raised 1 → 2, 2026-12-25)
};

// Image-to-video upload limits. The 4 MB cap is set by Vercel's serverless
// request-body limit (4.5 MB), not by the models (Veo accepts up to 8 MB).
// JPEG/PNG/WebP only — the formats every lane model accepts as a first frame.
export const IMAGE_UPLOAD = {
  maxBytes: 4 * 1024 * 1024,
  types: ['image/jpeg', 'image/png', 'image/webp'],
  accept: 'image/jpeg,image/png,image/webp',
};

// Cheap models only in the relaxed lane (research §1A / verdict).
// fal endpoint IDs verified against fal.ai model API pages 2026-12-24:
//  • MiniMax Hailuo 2.3 Standard: fal-ai/minimax/hailuo-2.3/standard/{text,image}-to-video
//    duration enum "6"|"10" (string), 768p, $0.28/6s · $0.56/10s
//  • Wan 2.5: fal-ai/wan-25-preview/{text,image}-to-video
//    duration enum "5"|"10" (string), resolution MUST be sent ("720p") —
//    the fal default is 1080p at $0.15/s vs $0.10/s at 720p
//  • Veo 3.1 Lite: text-to-video is fal-ai/veo3.1/lite (NO /text-to-video
//    suffix — that path 404s; fixed 2026-12-24), image is
//    fal-ai/veo3.1/lite/image-to-video; duration enum "4s"|"6s"|"8s",
//    resolution "720p", generate_audio ONLY when the prompt asks for
//    speech (quoted dialogue or a speech cue — see promptRequestsSpeech
//    in lib/fal.js): $0.03/s silent vs $0.05/s with audio, so silent
//    prompts keep the cheap lane price and spoken lines still render
// All three accept image_url (required) + prompt (required) for i2v.
// Aspect support for TEXT-to-video, re-verified against the fal API
// schema pages on 2026-12-29:
//  • Veo 3.1 Lite: aspect_ratio enum "16:9" | "9:16" — true vertical ✓
//  • Wan 2.5:      aspect_ratio enum "16:9" | "9:16" | "1:1" — true
//                  vertical ✓ (the lane offers 9:16 / 16:9 only)
//  • Hailuo 2.3 Standard: NO aspect_ratio (or resolution) parameter at
//    all — t2v is fixed 768p landscape. There is no vertical to map to,
//    so the form says so plainly when Hailuo is picked for a text render
//    (see app/dashboard/render-form.js). Its i2v follows the image, like
//    the others.
// Re-verify at fal.ai/models before changing: endpoints rename/reprice
// without notice.
export const MODELS = [
  {
    id: 'minimax-hailuo-23',
    label: 'MiniMax Hailuo 2.3',
    falEndpoint: 'fal-ai/minimax/hailuo-2.3/standard/text-to-video',
    falImageEndpoint: 'fal-ai/minimax/hailuo-2.3/standard/image-to-video',
    supportsImage: true,
    costPerSec: 0.05,
    blurb: 'Fast and reliable. Great for people, motion, everyday scenes. Renders 6s / 10s, landscape only.',
  },
  {
    id: 'wan-25',
    label: 'Wan 2.5',
    falEndpoint: 'fal-ai/wan-25-preview/text-to-video',
    falImageEndpoint: 'fal-ai/wan-25-preview/image-to-video',
    supportsImage: true,
    costPerSec: 0.1,
    blurb: 'Cinematic look, strong scene detail. Renders exactly 5s / 10s at 720p.',
  },
  {
    id: 'veo-31-lite',
    label: 'Veo 3.1 Lite',
    falEndpoint: 'fal-ai/veo3.1/lite',
    falImageEndpoint: 'fal-ai/veo3.1/lite/image-to-video',
    supportsImage: true,
    costPerSec: 0.03,
    blurb: "Google's budget tier. Silent unless your prompt asks for speech — put dialogue in quotes and it talks. Renders 6s / 8s at 720p.",
  },
];

export function getModel(id) {
  return MODELS.find((m) => m.id === id) || MODELS[0];
}

// ─── Feature detection from environment ─────────────────────────────────────

export const isDemoMode = () => !process.env.FAL_KEY; // no funded fal account → simulated renders
export const stripeConfigured = () => !!process.env.STRIPE_SECRET_KEY;
export const stripeIsTestMode = () => (process.env.STRIPE_SECRET_KEY || '').startsWith('sk_test_');
export const supabaseConfigured = () =>
  !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
export const r2Configured = () =>
  !!(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET
  );
