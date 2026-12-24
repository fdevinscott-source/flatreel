'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [canGenerate, setCanGenerate] = useState(false);
  const [billingWired, setBillingWired] = useState(false);
  const [config, setConfig] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [fairUse, setFairUse] = useState(null);
  const [prompt, setPrompt] = useState('');
  const [modelId, setModelId] = useState('');
  const [durationSec, setDurationSec] = useState(10);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [subBusy, setSubBusy] = useState(false);
  const pollRef = useRef(null);

  const loadJobs = useCallback(async () => {
    const res = await fetch('/api/jobs');
    if (!res.ok) return;
    const data = await res.json();
    setJobs(data.jobs || []);
    setFairUse(data.fairUse || null);
  }, []);

  useEffect(() => {
    (async () => {
      const cfgRes = await fetch('/api/config');
      const cfg = await cfgRes.json();
      setConfig(cfg);
      setModelId(cfg.models?.[0]?.id || '');

      const meRes = await fetch('/api/auth/me');
      if (!meRes.ok) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      setUser(me.user);
      setCanGenerate(me.canGenerate);
      setBillingWired(me.billingWired);
      await loadJobs();

      // Returning from Stripe Checkout?
      const params = new URLSearchParams(window.location.search);
      if (params.get('checkout') === 'success' && params.get('session_id')) {
        const cRes = await fetch('/api/stripe/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: params.get('session_id') }),
        });
        const cData = await cRes.json().catch(() => ({}));
        if (cData.active) {
          setNotice('Subscription active — welcome aboard. Generate away.');
          setCanGenerate(true);
          const me2 = await fetch('/api/auth/me');
          if (me2.ok) setUser((await me2.json()).user);
        }
        window.history.replaceState({}, '', '/dashboard');
      } else if (params.get('checkout') === 'cancelled') {
        setNotice('Checkout cancelled — no charge was made.');
        window.history.replaceState({}, '', '/dashboard');
      }
    })();
  }, [loadJobs, router]);

  // Poll while anything is queued or rendering.
  useEffect(() => {
    const active = jobs.some((j) => j.status === 'queued' || j.status === 'rendering');
    if (!active) return;
    pollRef.current = setInterval(loadJobs, 3000);
    return () => clearInterval(pollRef.current);
  }, [jobs, loadJobs]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, modelId, durationSec }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error || 'Could not queue that render.');
    setPrompt('');
    await loadJobs();
  }

  async function subscribe() {
    setSubBusy(true);
    setError('');
    const res = await fetch('/api/stripe/checkout', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setSubBusy(false);
    if (!res.ok || !data.url) {
      return setError(data.error || 'Checkout is unavailable right now.');
    }
    window.location.href = data.url;
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
    router.refresh();
  }

  if (!user || !config) return <p className="empty" style={{ marginTop: 40 }}>Loading your studio…</p>;

  const done = jobs.filter((j) => j.status === 'done');
  const subscribed = user.subscriptionStatus === 'active';

  return (
    <>
      <div className="dash-head">
        <div>
          <h1>Your studio</h1>
          <div className="who">
            {user.email} ·{' '}
            {billingWired
              ? subscribed
                ? 'Subscription: active'
                : 'Subscription: not started'
              : 'Demo access — billing is not wired yet, nothing can be charged'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {fairUse && (
            <span className="pace-pill">
              Lane today: <strong>{fairUse.pace}</strong> · {fairUse.jobsToday} render
              {fairUse.jobsToday === 1 ? '' : 's'}
            </span>
          )}
          <button className="btn secondary" onClick={logout}>Log out</button>
        </div>
      </div>

      {notice && <div className="panel" style={{ borderColor: 'var(--accent-2)' }}>{notice}</div>}
      {error && <div className="error-box" style={{ marginTop: 18 }}>{error}</div>}

      {billingWired && !subscribed && (
        <div className="panel">
          <h2>Start your flat subscription</h2>
          <p className="hint">
            ${config.priceUsd}/month. No credits. Unlimited Relaxed Lane generations. Failed
            renders never cost you anything. {config.stripeTestMode && <strong>Stripe is in TEST MODE — use a test card, no real charge.</strong>}
          </p>
          <button className="btn" onClick={subscribe} disabled={subBusy}>
            {subBusy ? 'Opening checkout…' : `Subscribe — $${config.priceUsd}/mo flat`}
          </button>
        </div>
      )}

      <div className="panel">
        <h2>New render</h2>
        <p className="hint">
          Relaxed Lane: {config.lane.resolution}, up to {config.lane.maxDurationSec}s per clip,
          one render at a time. Unlimited — the pace is the only throttle.
          {config.demoMode && <> <span className="badge-demo">DEMO</span> renders are simulated while the generation account is unfunded.</>}
        </p>
        {!canGenerate && billingWired && (
          <div className="error-box">Subscribe above to start generating.</div>
        )}
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="prompt">Describe your clip</label>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="A lighthouse at dawn, waves rolling in, gulls circling…"
              required
              maxLength={1000}
            />
          </div>
          <div className="form-row">
            <div className="field">
              <label htmlFor="model">Model</label>
              <select id="model" value={modelId} onChange={(e) => setModelId(e.target.value)}>
                {config.models.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="duration">Duration</label>
              <select
                id="duration"
                value={durationSec}
                onChange={(e) => setDurationSec(Number(e.target.value))}
              >
                {config.lane.durations.map((d) => (
                  <option key={d} value={d}>{d} seconds</option>
                ))}
              </select>
            </div>
          </div>
          <button className="btn" type="submit" disabled={busy || (billingWired && !canGenerate)}>
            {busy ? 'Queueing…' : 'Queue render'}
          </button>
        </form>
      </div>

      <div className="panel">
        <h2>Queue</h2>
        <p className="hint">One render at a time in the Relaxed Lane. Failed renders never count against you.</p>
        {jobs.length === 0 ? (
          <p className="empty">Nothing queued yet. Describe a clip above and hit Queue render.</p>
        ) : (
          <div className="job-list">
            {jobs.map((j) => (
              <div className="job" key={j.id}>
                <div className="top">
                  <span className="prompt">
                    {j.prompt} {j.demo && <span className="badge-demo">DEMO</span>}
                  </span>
                  <span className={`status ${j.status}`}>{j.status}</span>
                </div>
                <div className="meta">
                  {config.models.find((m) => m.id === j.modelId)?.label || j.modelId} ·{' '}
                  {j.durationSec}s · {config.lane.resolution} ·{' '}
                  {new Date(j.createdAt).toLocaleString()}
                </div>
                {(j.status === 'rendering' || j.status === 'queued') && (
                  <div className="progress"><div style={{ width: `${j.progress || 2}%` }} /></div>
                )}
                {j.status === 'failed' && (
                  <div className="err">Render failed: {j.error || 'unknown error'} — it cost you nothing. Queue it again anytime.</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Your clips</h2>
        {done.length === 0 ? (
          <p className="empty">Finished clips will land here.</p>
        ) : (
          <div className="gallery">
            {done.map((j) => (
              <figure key={j.id}>
                <video controls src={j.resultUrl} preload="metadata" />
                <figcaption>
                  <strong>{j.prompt}</strong>
                  {config.models.find((m) => m.id === j.modelId)?.label || j.modelId} · {j.durationSec}s
                  {j.demo ? ' · demo render (placeholder clip)' : ''}
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
