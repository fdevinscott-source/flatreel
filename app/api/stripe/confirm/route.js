import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { readSession } from '../../../../lib/auth.js';
import { getStripe } from '../../../../lib/billing.js';
import { stripeConfigured } from '../../../../lib/config.js';

// After Stripe redirects back with ?checkout=success&session_id=…, verify the
// session server-side and activate the subscription. This makes the test-mode
// flow work end-to-end without a public webhook endpoint; the webhook below
// remains the source of truth once it is wired.
export async function POST(req) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  if (!stripeConfigured()) {
    return NextResponse.json({ error: 'Billing is not wired up yet.' }, { status: 400 });
  }
  const { sessionId } = await req.json().catch(() => ({}));
  if (!sessionId) return NextResponse.json({ error: 'Missing session.' }, { status: 400 });

  const stripe = await getStripe();
  const checkout = await stripe.checkout.sessions.retrieve(sessionId);
  const ownerId = checkout.client_reference_id || checkout.metadata?.userId;
  if (ownerId !== session.uid) {
    return NextResponse.json({ error: 'That checkout belongs to another account.' }, { status: 403 });
  }
  if (checkout.payment_status !== 'paid') {
    return NextResponse.json({ active: false, status: checkout.payment_status });
  }
  const user = await store.updateUser(session.uid, {
    subscriptionStatus: 'active',
    stripeCustomerId: checkout.customer,
  });
  return NextResponse.json({ active: true, user });
}
