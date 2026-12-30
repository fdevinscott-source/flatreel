import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { readSession } from '../../../../lib/auth.js';
import { getStripe, resolveBillingPortal } from '../../../../lib/billing.js';

// Stripe Billing Portal entry: for the signed-in user, create a portal
// session for their Stripe customer and hand back the URL — the dashboard
// sends the browser there. The portal (Stripe-hosted) is where customers
// update their payment method, read invoices, and cancel; cancellation is
// configured end-of-period (see lib/billing.js portalConfigurationSpec and
// scripts/setup-billing-portal.mjs). Return lands back on the dashboard.
// All decisions (signed-out, billing unwired, no customer yet, Stripe
// refusal) live in resolveBillingPortal and answer with clean errors.
export async function POST(req) {
  const session = await readSession();
  const stripe = await getStripe(); // null when billing is not configured
  const user = session ? await store.getUserById(session.uid) : null;

  const origin = req.headers.get('origin') || new URL(req.url).origin;
  const result = await resolveBillingPortal({
    session,
    user,
    stripe,
    returnUrl: `${origin}/dashboard`,
  });

  if (!result.url) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ url: result.url });
}
