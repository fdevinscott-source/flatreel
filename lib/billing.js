import { stripeConfigured, PRICE_USD, ANNUAL_PRICE_USD, PRODUCT_NAME } from './config.js';

// The two ways to buy the one product. Checkout builds Stripe price_data
// inline from these specs — no pre-created Stripe prices — the same way
// the monthly path has always worked. Both plans carry the same trial
// (TRIAL_DAYS, applied by the checkout route).
export const CHECKOUT_PLANS = {
  monthly: {
    id: 'monthly',
    amountCents: PRICE_USD * 100,
    interval: 'month',
    productName: `${PRODUCT_NAME} — Unlimited Relaxed Lane`,
    description:
      'One flat monthly price. No credits. Unlimited relaxed-lane generations; failed renders never cost you anything.',
  },
  annual: {
    id: 'annual',
    amountCents: ANNUAL_PRICE_USD * 100,
    interval: 'year',
    productName: `${PRODUCT_NAME} — Unlimited Relaxed Lane`,
    description:
      'One flat annual price. No credits. Unlimited relaxed-lane generations; failed renders never cost you anything.',
  },
};

// Unknown plan names resolve to null so the checkout route can refuse them
// plainly instead of silently selling the wrong plan.
export function checkoutPlanFor(plan) {
  return CHECKOUT_PLANS[plan] || null;
}

// Generation gate: when Stripe is wired, an active subscription is required.
// Before Stripe exists (demo/dev), access is open and the UI says so plainly —
// nobody is charged for a demo.
export function canGenerate(user) {
  if (!stripeConfigured()) return true;
  return user.subscriptionStatus === 'active';
}

let _stripe = null;
export async function getStripe() {
  if (!stripeConfigured()) return null;
  if (!_stripe) {
    const Stripe = (await import('stripe')).default;
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return _stripe;
}
