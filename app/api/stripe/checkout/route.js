import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { readSession } from '../../../../lib/auth.js';
import { getStripe } from '../../../../lib/billing.js';
import { PRODUCT_NAME, PRICE_USD, TRIAL_DAYS, stripeConfigured } from '../../../../lib/config.js';

// Stripe Checkout for the $49/mo flat subscription.
// TEST MODE ONLY in this MVP: use an sk_test_ key. Live mode is a launch gate.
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
    subscription_data: { trial_period_days: TRIAL_DAYS },
    customer: customerId,
    client_reference_id: user.id,
    metadata: { userId: user.id },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: PRICE_USD * 100,
          recurring: { interval: 'month' },
          product_data: {
            name: `${PRODUCT_NAME} — Unlimited Relaxed Lane`,
            description:
              'One flat monthly price. No credits. Unlimited relaxed-lane generations; failed renders never cost you anything.',
          },
        },
      },
    ],
    success_url: `${origin}/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/dashboard?checkout=cancelled`,
  });

  return NextResponse.json({ url: checkout.url });
}
