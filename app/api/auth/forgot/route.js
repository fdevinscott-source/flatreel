import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';

export async function POST(req) {
  const { email } = await req.json().catch(() => ({}));
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }
  const origin = new URL(req.url).origin;
  await store.requestPasswordReset(email, `${origin}/reset-password`);
  // Always ok: the response must not reveal whether the account exists.
  return NextResponse.json({ ok: true });
}
