// One-time operator setup: make sure the Stripe Billing Portal has an
// active configuration with FlatReel's feature spec (lib/billing.js →
// portalConfigurationSpec): subscription cancellation enabled at period
// end, payment-method update enabled, invoice history visible.
//
// Run with the project's Stripe secret key in the environment (the same
// key the app runs with — never paste it into chat or commit it):
//
//   STRIPE_SECRET_KEY=… node scripts/setup-billing-portal.mjs [returnUrl]
//
// returnUrl defaults to the production dashboard. Idempotent: if an
// active default configuration already exists it is reported and left
// untouched — this script never edits or deletes an existing one.
import { portalConfigurationSpec } from '../lib/billing.js';
import { PRODUCT_NAME } from '../lib/config.js';

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.error(
    'STRIPE_SECRET_KEY is not set. Run this with the project\u2019s Stripe secret key in the environment.'
  );
  process.exit(1);
}

const returnUrl = process.argv[2] || 'https://flatreel-app.vercel.app/dashboard';

const Stripe = (await import('stripe')).default;
const stripe = new Stripe(key);

const existing = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
const currentDefault = existing.data.find((c) => c.is_default);
if (currentDefault) {
  const cancel = currentDefault.features?.subscription_cancel;
  console.log(`Active default portal configuration already exists: ${currentDefault.id}`);
  console.log(
    `  subscription_cancel: enabled=${!!cancel?.enabled} mode=${cancel?.mode || '—'}`
  );
  console.log(
    '  Left untouched. If its features differ from the spec in lib/billing.js, ' +
      'adjust it in the Stripe Dashboard (Settings → Billing → Customer portal).'
  );
  process.exit(0);
}

const created = await stripe.billingPortal.configurations.create(
  portalConfigurationSpec(returnUrl)
);
console.log(`Created portal configuration for ${PRODUCT_NAME}: ${created.id}`);
console.log(`  active=${created.active} is_default=${created.is_default}`);
console.log('  subscription_cancel: enabled, mode=at_period_end');
console.log('  payment_method_update: enabled · invoice_history: enabled');
console.log(`  default_return_url: ${returnUrl}`);
