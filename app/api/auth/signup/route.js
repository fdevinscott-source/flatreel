import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { setSession } from '../../../../lib/auth.js';

export async function POST(req) {
  const { email, password, marketingOptIn } = await req.json().catch(() => ({}));
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }
  if (!password || password.length < 8) {
    return NextResponse.json(
      { error: 'Password must be at least 8 characters.' },
      { status: 400 }
    );
  }
  try {
    const user = await store.createUser(email, password, marketingOptIn === true);
    await setSession(user);
    return NextResponse.json({ user });
  } catch (err) {
    if (err.code === 'exists') {
      return NextResponse.json(
        { error: 'An account with that email already exists. Log in instead.' },
        { status: 409 }
      );
    }
    console.error('[signup]', err);
    return NextResponse.json({ error: 'Signup failed. Try again.' }, { status: 500 });
  }
}
