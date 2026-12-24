import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { setSession } from '../../../../lib/auth.js';

export async function POST(req) {
  const { email, password } = await req.json().catch(() => ({}));
  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password are required.' }, { status: 400 });
  }
  const user = await store.verifyUser(email, password);
  if (!user) {
    return NextResponse.json({ error: 'Wrong email or password.' }, { status: 401 });
  }
  await setSession(user);
  return NextResponse.json({ user });
}
