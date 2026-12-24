import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { readSession } from '../../../../lib/auth.js';
import { canGenerate } from '../../../../lib/billing.js';
import { stripeConfigured } from '../../../../lib/config.js';

export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ user: null }, { status: 401 });
  const user = await store.getUserById(session.uid);
  if (!user) return NextResponse.json({ user: null }, { status: 401 });
  return NextResponse.json({
    user,
    canGenerate: canGenerate(user),
    billingWired: stripeConfigured(),
  });
}
