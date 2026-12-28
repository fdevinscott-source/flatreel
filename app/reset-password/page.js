'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function ResetPasswordPage() {
  const router = useRouter();
  // checking → ready (form) | invalid (dead link) | done (password set)
  const [state, setState] = useState('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // The emailed link lands here carrying the recovery proof in the URL:
  // a fragment access_token (implicit flow), a ?code= (PKCE flow), or the
  // local backend's ?token=. Hand it to /api/auth/recovery, which verifies
  // it server-side and answers with the signed fr_reset cookie; the token
  // itself is then scrubbed from the address bar and never used again.
  useEffect(() => {
    (async () => {
      const search = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      if (search.get('error') || hash.get('error')) return setState('invalid');
      const payload = {};
      if (hash.get('access_token') && hash.get('type') === 'recovery') {
        payload.accessToken = hash.get('access_token');
      } else if (search.get('code')) {
        payload.code = search.get('code');
      } else if (search.get('token')) {
        payload.token = search.get('token');
      } else {
        return setState('invalid');
      }
      const res = await fetch('/api/auth/recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return setState('invalid');
      window.history.replaceState(null, '', '/reset-password');
      setState('ready');
    })();
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true);
    const res = await fetch('/api/auth/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || 'Could not update your password.');
    setState('done');
    setTimeout(() => {
      router.push('/dashboard');
      router.refresh();
    }, 1600);
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>Set a new password</h1>
        {state === 'checking' && <p>Checking your reset link…</p>}
        {state === 'invalid' && (
          <>
            <p>This link is invalid or expired — request a new one.</p>
            <a className="btn" href="/login?forgot=1">
              Request a new link
            </a>
          </>
        )}
        {state === 'done' && (
          <>
            <div className="ok-box">Your password has been updated.</div>
            <p>Taking you to your studio…</p>
          </>
        )}
        {state === 'ready' && (
          <>
            <p>Choose a new password for your account.</p>
            {error && <div className="error-box">{error}</div>}
            <form onSubmit={submit}>
              <div className="field">
                <label htmlFor="password">New password (8+ characters)</label>
                <input
                  id="password" type="password" required minLength={8} value={password}
                  onChange={(e) => setPassword(e.target.value)} autoComplete="new-password"
                />
              </div>
              <div className="field">
                <label htmlFor="confirm">Confirm new password</label>
                <input
                  id="confirm" type="password" required minLength={8} value={confirm}
                  onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password"
                />
              </div>
              <button className="btn" type="submit" disabled={busy}>
                {busy ? 'Updating…' : 'Update password'}
              </button>
            </form>
          </>
        )}
      </div>
      <p className="swap">
        Remembered it after all? <a href="/login">Log in</a>
      </p>
    </div>
  );
}
