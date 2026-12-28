// Stateless signed session cookie (HMAC-SHA256). Works identically on the
// local store and Supabase backends — the cookie carries only the user id.

import crypto from 'node:crypto';
import { cookies } from 'next/headers';

const COOKIE = 'fr_session';
const SECRET = process.env.SESSION_SECRET || 'dev-only-secret-change-me';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function sign(payload) {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
}

export async function setSession(user) {
  const payload = Buffer.from(
    JSON.stringify({ uid: user.id, email: user.email, exp: Date.now() + MAX_AGE * 1000 })
  ).toString('base64url');
  const value = `${payload}.${sign(payload)}`;
  const jar = await cookies();
  jar.set(COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
    secure: process.env.NODE_ENV === 'production',
  });
}

export async function clearSession() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

// ─── Password-recovery cookie ─────────────────────────────────────────────
// Short-lived proof that the holder arrived through a valid recovery link.
// /api/auth/recovery sets it after the Supabase token from the emailed link
// is verified server-side (lib/store.js verifyRecoveryToken); /api/auth/reset
// consumes it. Carries only the user id, like the session cookie — the
// Supabase recovery token itself is never stored anywhere.
const RESET_COOKIE = 'fr_reset';
const RESET_MAX_AGE = 60 * 15; // 15 minutes

export async function setRecovery(userId) {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, purpose: 'pwreset', exp: Date.now() + RESET_MAX_AGE * 1000 })
  ).toString('base64url');
  const value = `${payload}.${sign(payload)}`;
  const jar = await cookies();
  jar.set(RESET_COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: RESET_MAX_AGE,
    secure: process.env.NODE_ENV === 'production',
  });
}

export async function readRecovery() {
  const jar = await cookies();
  const raw = jar.get(RESET_COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig || sign(payload) !== sig) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.uid || data.purpose !== 'pwreset' || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export async function clearRecovery() {
  const jar = await cookies();
  jar.delete(RESET_COOKIE);
}

export async function readSession() {
  const jar = await cookies();
  const raw = jar.get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig || sign(payload) !== sig) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.uid || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}
