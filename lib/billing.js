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

// — Stripe Billing Portal (self-serve manage / cancel) —
//
// The portal is Stripe-hosted: the customer updates their payment method,
// reads invoice history, and cancels there. Cancellation is configured
// END OF PERIOD — the customer keeps access through the period they paid
// for; nothing here terminates a subscription immediately.

// The one spec for the portal configuration, shared by the operator setup
// script (scripts/setup-billing-portal.mjs) and the tests, so what is
// configured on Stripe's side can never drift from what is proven here.
export function portalConfigurationSpec(defaultReturnUrl) {
  return {
    business_profile: {
      headline: `${PRODUCT_NAME} — manage your subscription`,
    },
    features: {
      customer_update: { enabled: true, allowed_updates: ['email', 'address', 'phone'] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: {
        enabled: true,
        mode: 'at_period_end',
        cancellation_reason: {
          enabled: true,
          options: ['too_expensive', 'missing_features', 'switched_service', 'unused', 'other'],
        },
      },
      // Plan switching stays in our own checkout (monthly ↔ annual are
      // sold there), so the portal does not offer subscription updates.
      subscription_update: { enabled: false },
    },
    default_return_url: defaultReturnUrl,
  };
}

// The portal route's whole decision, kept here so it is testable with a
// mock Stripe client (no live sessions in tests). Returns { status, url }
// on success or { status, error } with a customer-safe message:
//   no session            → 401
//   billing not wired     → 400 (no Stripe client)
//   session without a user row → 401
//   user has no Stripe customer yet → 400, plainly (they never checked out)
//   Stripe itself refuses → 502, plainly (never a crash, never raw Stripe text)
export async function resolveBillingPortal({ session, user, stripe, returnUrl }) {
  if (!session) return { status: 401, error: 'Not logged in.' };
  if (!stripe) {
    return {
      status: 400,
      error: 'Billing is not wired up yet — there is no billing account to manage.',
    };
  }
  if (!user) return { status: 401, error: 'Not logged in.' };
  if (!user.stripeCustomerId) {
    return {
      status: 400,
      error: 'No billing account yet — once you start a subscription you can manage it here.',
    };
  }
  try {
    const portal = await stripe.billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: returnUrl,
    });
    return { status: 200, url: portal.url };
  } catch {
    return {
      status: 502,
      error: 'The billing portal is unavailable right now — please try again in a bit.',
    };
  }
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
