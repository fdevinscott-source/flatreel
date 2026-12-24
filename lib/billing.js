import { stripeConfigured } from './config.js';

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
