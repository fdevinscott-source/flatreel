import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { setRecovery } from '../../../../lib/auth.js';

// The /reset-password page posts back the token that arrived in the emailed
// link's URL (fragment access_token, ?code=, or the local backend's
// ?token=). Validating it here and answering with the signed fr_reset
// cookie means the Supabase token never has to be stored or trusted again.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const userId = await store.verifyRecoveryToken({
    accessToken: body.accessToken,
    code: body.code,
    token: body.token,
  });
  if (!userId) {
    return NextResponse.json(
      { error: 'This link is invalid or expired.' },
      { status: 400 }
    );
  }
  await setRecovery(userId);
  return NextResponse.json({ ok: true });
}
