'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Arriving from the landing page's annual CTA carries ?plan=annual through
  // to the dashboard, where the annual checkout is offered first.
  const [plan] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('plan')
      : null
  );

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, marketingOptIn }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || 'Signup failed.');
    router.push(['annual','starter','starter-annual','creator','creator-annual'].includes(plan) ? `/dashboard?plan=${plan}` : '/dashboard');
    router.refresh();
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>Create your account</h1>
        <p>
          {plan === 'annual'
            ? 'Pro annual — one flat yearly price. No credits. Unlimited Relaxed Lane generations.'
            : plan === 'creator' || plan === 'creator-annual'
              ? 'Creator — $29/month flat with a 3-day free trial (annual $290). No credits. Unlimited Relaxed Lane generations, one render at a time.'
              : plan === 'starter' || plan === 'starter-annual'
              ? 'Starter — $18/month flat (annual $180), paid from day one, no trial. No credits. Unlimited Relaxed Lane generations, one render at a time.'
              : 'Pro — one flat monthly price with a 3-day free trial. No credits. Unlimited Relaxed Lane generations.'}
        </p>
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
            <label htmlFor="password">Password (8+ characters)</label>
            <input
              id="password" type="password" required minLength={8} value={password}
              onChange={(e) => setPassword(e.target.value)} autoComplete="new-password"
            />
          </div>
          <div className="check-field">
            <input
              id="marketingOptIn" type="checkbox" checked={marketingOptIn}
              onChange={(e) => setMarketingOptIn(e.target.checked)}
            />
            <label htmlFor="marketingOptIn">Also send me offers from Enodare Wear.</label>
          </div>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Create account'}
          </button>
        </form>
      </div>
      <p className="swap">
        Already have an account? <a href="/login">Log in</a>
      </p>
    </div>
  );
}
