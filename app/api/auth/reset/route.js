import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { readRecovery, clearRecovery, setSession } from '../../../../lib/auth.js';

export async function POST(req) {
  const recovery = await readRecovery();
  if (!recovery) {
    return NextResponse.json(
      { error: 'This reset link is invalid or expired. Request a new one.' },
      { status: 401 }
    );
  }
  const { password } = await req.json().catch(() => ({}));
  if (!password || password.length < 8) {
    return NextResponse.json(
      { error: 'Password must be at least 8 characters.' },
      { status: 400 }
    );
  }
  try {
    const user = await store.updateUserPassword(recovery.uid, password);
    if (!user) throw new Error('user not found');
    await clearRecovery();
    // Same landing as login/signup: a fresh session, straight to the studio.
    await setSession(user);
    return NextResponse.json({ user });
  } catch (err) {
    console.error('[reset]', err);
    return NextResponse.json(
      { error: 'Could not update your password. Try again.' },
      { status: 500 }
    );
  }
}
