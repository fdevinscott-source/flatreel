'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import RenderForm from './render-form.js';
import { projectStatusLabel } from './project-status.js';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [canGenerate, setCanGenerate] = useState(false);
  const [billingWired, setBillingWired] = useState(false);
  const [config, setConfig] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [projects, setProjects] = useState([]);
  const [fairUse, setFairUse] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [subBusy, setSubBusy] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [planIntent, setPlanIntent] = useState('monthly');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const pollRef = useRef(null);

  const loadJobs = useCallback(async () => {
    const res = await fetch('/api/jobs');
    if (!res.ok) return;
    const data = await res.json();
    setJobs(data.jobs || []);
    setFairUse(data.fairUse || null);
  }, []);

  const loadProjects = useCallback(async () => {
    const res = await fetch('/api/projects');
    if (!res.ok) return; // projects surface unavailable — panel just stays empty
    const data = await res.json();
    setProjects(data.projects || []);
  }, []);

  useEffect(() => {
    (async () => {
      const cfgRes = await fetch('/api/config');
      const cfg = await cfgRes.json();
      setConfig(cfg);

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
      await loadProjects();

      // Returning from Stripe Checkout?
      const params = new URLSearchParams(window.location.search);
      // Arriving from the landing page's annual CTA (/signup?plan=annual)?
      if (params.get('plan') === 'annual') setPlanIntent('annual');
      if (params.get('plan') === 'starter') setPlanIntent('starter');
      if (params.get('plan') === 'starter-annual') setPlanIntent('starter-annual');
      if (params.get('plan') === 'creator') setPlanIntent('creator');
      if (params.get('plan') === 'creator-annual') setPlanIntent('creator-annual');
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
  }, [loadJobs, loadProjects, router]);

  // Poll while anything is queued or rendering.
  useEffect(() => {
    const active = jobs.some((j) => j.status === 'queued' || j.status === 'rendering');
    if (!active) return;
    pollRef.current = setInterval(loadJobs, 3000);
    return () => clearInterval(pollRef.current);
  }, [jobs, loadJobs]);

  // Arriving via the "Your clips" nav link (/dashboard#clips): the gallery
  // panel only mounts after the studio data loads, so scroll to it here —
  // the browser's native anchor jump happens before it exists.
  useEffect(() => {
    if (!user || !config) return;
    if (window.location.hash === '#clips') {
      document.getElementById('clips')?.scrollIntoView();
    }
  }, [user, config]);

  async function submitRender(form) {
    setNotice('');
    const res = await fetch('/api/jobs', { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return data.error || 'Could not queue that render.';
    await loadJobs();
    return null;
  }

  async function createProject(e) {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    setCreateBusy(true);
    setError('');
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    const data = await res.json().catch(() => ({}));
    setCreateBusy(false);
    if (!res.ok) return setError(data.error || 'Could not create that project.');
    router.push(`/dashboard/projects/${data.project.id}`);
  }

  async function subscribe(plan) {
    setSubBusy(true);
    setError('');
    const res = await fetch('/api/stripe/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan }),
    });
    const data = await res.json().catch(() => ({}));
    setSubBusy(false);
    if (!res.ok || !data.url) {
      return setError(data.error || 'Checkout is unavailable right now.');
    }
    window.location.href = data.url;
  }

  async function manageBilling() {
    setPortalBusy(true);
    setError('');
    const res = await fetch('/api/stripe/portal', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    setPortalBusy(false);
    if (!res.ok || !data.url) {
      return setError(data.error || 'The billing portal is unavailable right now.');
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
          <h2>Start your free trial</h2>
          <p className="hint">
            {config.trialDays} days free, then ${config.priceUsd}/month — or go annual at
            ${config.annualPriceUsd}/year (${config.annualPriceUsd / 12}/mo) and pay once.
            Card required — nothing is charged until the trial ends, and you can cancel
            before then in one click. No credits. Unlimited Relaxed Lane generations.
            Failed renders never cost you anything. {config.stripeTestMode && <strong>Stripe is in TEST MODE — use a test card, no real charge.</strong>}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              className={planIntent === 'starter' ? 'btn' : 'btn secondary'}
              onClick={() => subscribe('starter')}
              disabled={subBusy}
            >
              {subBusy ? 'Opening checkout…' : `Starter — $${config.starterPriceUsd}/month, no trial`}
            </button>
            <button
              className={planIntent === 'starter-annual' ? 'btn' : 'btn secondary'}
              onClick={() => subscribe('starter-annual')}
              disabled={subBusy}
            >
              {subBusy ? 'Opening checkout…' : `Starter annual — $${config.starterAnnualPriceUsd}/year, no trial`}
            </button>
            <button
              className={planIntent === 'creator' ? 'btn' : 'btn secondary'}
              onClick={() => subscribe('creator')}
              disabled={subBusy}
            >
              {subBusy ? 'Opening checkout…' : `Creator — $${config.creatorPriceUsd}/month, ${config.trialDays}-day trial`}
            </button>
            <button
              className={planIntent === 'creator-annual' ? 'btn' : 'btn secondary'}
              onClick={() => subscribe('creator-annual')}
              disabled={subBusy}
            >
              {subBusy ? 'Opening checkout…' : `Creator annual — $${config.creatorAnnualPriceUsd}/year`}
            </button>
            <button
              className={planIntent === 'annual' || planIntent === 'starter' || planIntent.startsWith('creator') ? 'btn secondary' : 'btn'}
              onClick={() => subscribe('monthly')}
              disabled={subBusy}
            >
              {subBusy ? 'Opening checkout…' : `Start ${config.trialDays}-day free trial — $${config.priceUsd}/month`}
            </button>
            <button
              className={planIntent === 'annual' ? 'btn' : 'btn secondary'}
              onClick={() => subscribe('annual')}
              disabled={subBusy}
            >
              {subBusy ? 'Opening checkout…' : `Go annual — $${config.annualPriceUsd}/year`}
            </button>
          </div>
        </div>
      )}

      {billingWired && user.stripeCustomerId && (
        <div className="panel">
          <h2>Subscription &amp; billing</h2>
          <p className="hint">
            Subscription: <strong>{user.subscriptionStatus}</strong>. Update your card,
            download invoices, or cancel from the secure billing portal. Cancelling takes
            effect at the end of the period you paid for — you keep access until then.
          </p>
          <button className="btn secondary" onClick={manageBilling} disabled={portalBusy}>
            {portalBusy ? 'Opening billing…' : 'Manage billing / Cancel'}
          </button>
        </div>
      )}

      <div className="panel">
        <h2>New render</h2>
        <p className="hint">
          Relaxed Lane: {config.lane.resolution}, up to {config.lane.maxDurationSec}s per clip,
          two renders at a time. Unlimited — the pace is the only throttle.
          {config.demoMode && <> <span className="badge-demo">DEMO</span> renders are simulated while the generation account is unfunded.</>}
        </p>
        {!canGenerate && billingWired && (
          <div className="error-box">Subscribe above to start generating.</div>
        )}
        <RenderForm
          config={config}
          disabled={billingWired && !canGenerate}
          onSubmit={submitRender}
          onError={setError}
        />
      </div>

      <div className="panel">
        <h2>Projects</h2>
        <p className="hint">
          Scenes: build a film from up to 30 clips — up to 5 minutes of scenes — then stitch
          them into one downloadable MP4 at {config.lane.resolution}. Scene renders are
          ordinary renders in the same lane. Stitched films are kept for 30 days.
        </p>
        {projects.length === 0 ? (
          <p className="empty">No projects yet. Start one and add scenes.</p>
        ) : (
          <div className="job-list">
            {projects.map((p) => (
              <div
                className="job"
                key={p.id}
                onClick={() => router.push(`/dashboard/projects/${p.id}`)}
                style={{ cursor: 'pointer' }}
              >
                <div className="top">
                  <span className="prompt">{p.title}</span>
                  <span className={`status ${p.status}`}>{projectStatusLabel(p.status)}</span>
                </div>
                <div className="meta">
                  {p.sceneCount} scene{p.sceneCount === 1 ? '' : 's'} · {p.totalDurationSec}s of scenes
                  {p.renderedDurationSec > 0 ? ` · ${p.renderedDurationSec}s rendered` : ''}
                  {' · '}{new Date(p.createdAt).toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
        {creating ? (
          <form onSubmit={createProject} style={{ marginTop: 14 }}>
            <div className="field">
              <label htmlFor="new-project-title">Project title</label>
              <input
                id="new-project-title"
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Title for the new project"
                maxLength={120}
                autoFocus
              />
            </div>
            <div className="scene-actions" style={{ marginTop: 0 }}>
              <button className="btn" type="submit" disabled={!newTitle.trim() || createBusy}>
                {createBusy ? 'Creating…' : 'Create project'}
              </button>
              <button
                className="btn secondary"
                type="button"
                onClick={() => { setCreating(false); setNewTitle(''); }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button className="btn" onClick={() => setCreating(true)} style={{ marginTop: 14 }}>
            New project
          </button>
        )}
      </div>

      <div className="panel">
        <h2>Queue</h2>
        <p className="hint">Two renders at a time in the Relaxed Lane. Failed renders never count against you.</p>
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
                  {j.durationSec}s · {config.lane.resolution}
                  {j.hasImage ? ' · from your image' : ''}
                  {j.projectTitle ? ` · Project: ${j.projectTitle}` : ''} ·{' '}
                  {new Date(j.createdAt).toLocaleString()}
                </div>
                {j.hasImage && j.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="job-thumb" src={j.imageUrl} alt="Starting frame" />
                )}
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

      <div className="panel" id="clips">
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
                  {j.hasImage ? ' · from your image' : ''}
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
