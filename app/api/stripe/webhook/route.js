import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { getStripe } from '../../../../lib/billing.js';
import { stripeConfigured } from '../../../../lib/config.js';

// Stripe webhook — the source of truth for subscription state once
// STRIPE_WEBHOOK_SECRET is set. Until then it acknowledges and no-ops.
export async function POST(req) {
  if (!stripeConfigured()) {
    return NextResponse.json({ received: true, note: 'stripe not configured' });
  }
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripe = await getStripe();
  const body = await req.text();

  let event;
  if (secret) {
    const sig = req.headers.get('stripe-signature');
    try {
      event = stripe.webhooks.constructEvent(body, sig, secret);
    } catch (err) {
      return NextResponse.json({ error: `Signature verification failed: ${err.message}` }, { status: 400 });
    }
  } else {
    event = JSON.parse(body || '{}');
  }

  const setStatusByCustomer = async (customerId, status) => {
    const user = await store.getUserByStripeCustomer(customerId);
    if (user) await store.updateUser(user.id, { subscriptionStatus: status });
  };

  switch (event.type) {
    case 'checkout.session.completed': {
      const s = event.data.object;
      const userId = s.client_reference_id || s.metadata?.userId;
      if (userId) {
        await store.updateUser(userId, {
          subscriptionStatus: 'active',
          stripeCustomerId: s.customer,
          ...(s.metadata?.tier ? { planTier: s.metadata.tier } : {}),
        });
      }
      break;
    }
    case 'customer.subscription.updated': {
      const sub = event.data.object;
      const status =
        sub.status === 'active' || sub.status === 'trialing'
          ? 'active'
          : sub.status === 'past_due'
            ? 'past_due'
            : 'canceled';
      await setStatusByCustomer(sub.customer, status);
      break;
    }
    case 'customer.subscription.deleted':
      await setStatusByCustomer(event.data.object.customer, 'canceled');
      break;
    default:
      break;
  }

  return NextResponse.json({ received: true });
}
