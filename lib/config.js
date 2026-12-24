// ─── FlatReel central config ────────────────────────────────────────────────
// The product name lives HERE (plus NEXT_PUBLIC_PRODUCT_NAME). Rename the
// product by changing this one value / env var — nowhere else.

export const PRODUCT_NAME = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'FlatReel';

export const PRICE_USD = 49; // flat monthly subscription, no credits anywhere
export const ANNUAL_PRICE_USD = 468; // $39/mo billed yearly — churn defense (research §2)

// Relaxed-lane guardrails (research §2 — these ARE the product):
// unlimited generations, throttled by speed, never by count.
export const LANE = {
  name: 'Relaxed Lane',
  resolution: '720p',
  maxDurationSec: 10,
  durations: [5, 10], // seconds
  concurrencyPerUser: 1, // one active render per user, hard cap
};

// Cheap models only in the relaxed lane (research §1A / verdict).
// fal endpoint IDs: re-verify at fal.ai/models before enabling live mode —
// this market reprices and renames endpoints without notice.
export const MODELS = [
  {
    id: 'minimax-hailuo-23',
    label: 'MiniMax Hailuo 2.3',
    falEndpoint: 'fal-ai/minimax/hailuo-2.3/standard/text-to-video',
    costPerSec: 0.05,
    blurb: 'Fast and reliable. Great for people, motion, everyday scenes.',
  },
  {
    id: 'wan-25',
    label: 'Wan 2.5',
    falEndpoint: 'fal-ai/wan-25-preview/text-to-video',
    costPerSec: 0.1,
    blurb: 'Cinematic look, strong scene detail.',
  },
  {
    id: 'veo-31-lite',
    label: 'Veo 3.1 Lite',
    falEndpoint: 'fal-ai/veo3.1/lite/text-to-video',
    costPerSec: 0.05,
    blurb: "Google's budget tier. Clean, quick, dependable.",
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
