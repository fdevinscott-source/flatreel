'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import RecoveryRedirect from '../recovery-redirect.js';

export default function LoginPage() {
  const router = useRouter();
  // 'login' | 'forgot' | 'sent'
  const [view, setView] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // /login?forgot=1 (linked from an expired reset link) opens the forgot
  // form directly instead of making the user find it again.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('forgot')) {
      setView('forgot');
    }
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || 'Login failed.');
    router.push('/dashboard');
    router.refresh();
  }

  async function submitForgot(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/auth/forgot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || 'Could not send the reset email.');
    setView('sent');
  }

  return (
    <div className="auth-wrap">
      <RecoveryRedirect />
      <div className="auth-card">
        {view === 'login' && (
          <>
            <h1>Welcome back</h1>
            <p>Log in to your studio.</p>
            {error && <div className="error-box">{error}</div>}
            <form onSubmit={submit}>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input
                  id="email" type="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)} autoComplete="email"
                />
              </div>
              <div className="field">
                <label htmlFor="password">Password</label>
                <input
                  id="password" type="password" required value={password}
                  onChange={(e) => setPassword(e.target.value)} autoComplete="current-password"
                />
              </div>
              <button className="btn" type="submit" disabled={busy}>
                {busy ? 'Logging in…' : 'Log in'}
              </button>
              <p className="forgot-row">
                <button
                  type="button" className="link-btn"
                  onClick={() => { setError(''); setView('forgot'); }}
                >
                  Forgot password?
                </button>
              </p>
            </form>
          </>
        )}
        {view === 'forgot' && (
          <>
            <h1>Reset your password</h1>
            <p>Enter your account email and we&apos;ll send you a reset link.</p>
            {error && <div className="error-box">{error}</div>}
            <form onSubmit={submitForgot}>
              <div className="field">
                <label htmlFor="forgot-email">Email</label>
                <input
                  id="forgot-email" type="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)} autoComplete="email"
                />
              </div>
              <button className="btn" type="submit" disabled={busy}>
                {busy ? 'Sending…' : 'Send reset link'}
              </button>
            </form>
            <p className="back-row">
              <button
                type="button" className="link-btn"
                onClick={() => { setError(''); setView('login'); }}
              >
                Back to log in
              </button>
            </p>
          </>
        )}
        {view === 'sent' && (
          <>
            <h1>Check your email</h1>
            <div className="ok-box">
              If an account exists for {email || 'that address'}, a reset link is on its way.
            </div>
            <p>The link expires in an hour. Didn&apos;t get it? Check spam, or try again.</p>
            <button
              type="button" className="btn"
              onClick={() => { setError(''); setView('login'); }}
            >
              Back to log in
            </button>
          </>
        )}
      </div>
      <p className="swap">
        New here? <a href="/signup">Create an account</a>
      </p>
    </div>
  );
}
