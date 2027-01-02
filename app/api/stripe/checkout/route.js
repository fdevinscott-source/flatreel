import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { readSession } from '../../../../lib/auth.js';
import { getStripe, checkoutPlanFor } from '../../../../lib/billing.js';
import { TRIAL_DAYS, stripeConfigured } from '../../../../lib/config.js';

// Stripe Checkout for the FlatReel subscription: monthly ($49/mo) or
// annual ($468/yr), picked by the request body's `plan` (default monthly).
// Both plans get the same free trial. Live or test follows the configured
// Stripe key.
export async function POST(req) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  if (!stripeConfigured()) {
    return NextResponse.json(
      { error: 'Billing is not wired up yet — no charge is possible right now.' },
      { status: 400 }
    );
  }
  const user = await store.getUserById(session.uid);
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });

  const { plan } = await req.json().catch(() => ({}));
  const spec = checkoutPlanFor(plan || 'monthly');
  if (!spec) return NextResponse.json({ error: 'Unknown plan.' }, { status: 400 });

  const stripe = await getStripe();
  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: user.email,
      metadata: { userId: user.id },
    });
    customerId = customer.id;
    await store.updateUser(user.id, { stripeCustomerId: customerId });
  }

  const origin = req.headers.get('origin') || new URL(req.url).origin;
  const checkout = await stripe.checkout.sessions.create({
    mode: 'subscription',
    payment_method_collection: 'always', // card on file from day one, even during the trial
    subscription_data: {
      ...(spec.trialDays > 0 ? { trial_period_days: spec.trialDays } : {}),
      metadata: { userId: user.id, plan: spec.id, tier: spec.tier },
    },
    customer: customerId,
    client_reference_id: user.id,
    metadata: { userId: user.id, plan: spec.id, tier: spec.tier },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: spec.amountCents,
          recurring: { interval: spec.interval },
          product_data: {
            name: spec.productName,
            description: spec.description,
          },
        },
      },
    ],
    success_url: `${origin}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/dashboard?checkout=cancelled`,
  });

  return NextResponse.json({ url: checkout.url });
}
