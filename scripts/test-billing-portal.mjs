// Billing portal proofs (no network, no live Stripe, $0): the portal
// route's decision logic (lib/billing.js → resolveBillingPortal) against a
// mock Stripe client, plus the portal configuration spec the operator
// setup script ships. Run standalone or via scripts/test-mapping.mjs.
import assert from 'node:assert';
import { resolveBillingPortal, portalConfigurationSpec } from '../lib/billing.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ok ${name}`); };
const okAsync = async (name, fn) => { await fn(); n++; console.log(`  ok ${name}`); };

// A mock Stripe client that records its calls and can be told to refuse.
function mockStripe({ fail = false } = {}) {
  const calls = [];
  return {
    calls,
    billingPortal: {
      sessions: {
        create: async (params) => {
          calls.push(params);
          if (fail) throw new Error('mock stripe refusal');
          return { id: 'bps_mock', url: 'https://billing.stripe.com/p/session/mock' };
        },
      },
    },
  };
}

const RETURN = 'https://flatreel-app.vercel.app/dashboard';
const session = { uid: 'u1' };
const userWithCustomer = { id: 'u1', email: 'a@b.c', stripeCustomerId: 'cus_mock123' };
const userNoCustomer = { id: 'u2', email: 'd@e.f', stripeCustomerId: null };

await okAsync('signed-out → 401, Stripe never touched', async () => {
  const stripe = mockStripe();
  const r = await resolveBillingPortal({ session: null, user: null, stripe, returnUrl: RETURN });
  assert.equal(r.status, 401);
  assert.equal(r.url, undefined);
  assert.equal(stripe.calls.length, 0);
});

await okAsync('billing not wired (no Stripe client) → clean 400', async () => {
  const r = await resolveBillingPortal({ session, user: userWithCustomer, stripe: null, returnUrl: RETURN });
  assert.equal(r.status, 400);
  assert.match(r.error, /not wired up yet/);
});

await okAsync('session without a user row → 401', async () => {
  const stripe = mockStripe();
  const r = await resolveBillingPortal({ session, user: null, stripe, returnUrl: RETURN });
  assert.equal(r.status, 401);
  assert.equal(stripe.calls.length, 0);
});

await okAsync('no Stripe customer yet → clean 400, no session created', async () => {
  const stripe = mockStripe();
  const r = await resolveBillingPortal({ session, user: userNoCustomer, stripe, returnUrl: RETURN });
  assert.equal(r.status, 400);
  assert.match(r.error, /No billing account yet/);
  assert.equal(stripe.calls.length, 0);
});

await okAsync('with customer → portal URL, session bound to customer + dashboard return', async () => {
  const stripe = mockStripe();
  const r = await resolveBillingPortal({ session, user: userWithCustomer, stripe, returnUrl: RETURN });
  assert.equal(r.status, 200);
  assert.equal(r.url, 'https://billing.stripe.com/p/session/mock');
  assert.equal(stripe.calls.length, 1);
  assert.equal(stripe.calls[0].customer, 'cus_mock123');
  assert.equal(stripe.calls[0].return_url, RETURN);
});

await okAsync('Stripe refusal → clean 502, no raw error leaked', async () => {
  const stripe = mockStripe({ fail: true });
  const r = await resolveBillingPortal({ session, user: userWithCustomer, stripe, returnUrl: RETURN });
  assert.equal(r.status, 502);
  assert.equal(r.url, undefined);
  assert.doesNotMatch(r.error, /mock stripe refusal/);
});

ok('portal configuration spec: cancel at period end, card update, invoice history', () => {
  const spec = portalConfigurationSpec(RETURN);
  assert.equal(spec.features.subscription_cancel.enabled, true);
  assert.equal(spec.features.subscription_cancel.mode, 'at_period_end');
  assert.equal(spec.features.payment_method_update.enabled, true);
  assert.equal(spec.features.invoice_history.enabled, true);
  assert.equal(spec.features.subscription_update.enabled, false);
  assert.equal(spec.default_return_url, RETURN);
});

console.log(`\nbilling portal: ${n}/${n} checks passed`);
