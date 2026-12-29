'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import RenderForm from '../../render-form.js';
import { projectStatusLabel } from '../../project-status.js';

export default function ProjectPage() {
  const router = useRouter();
  const { id } = useParams();
  const [user, setUser] = useState(null);
  const [canGenerate, setCanGenerate] = useState(false);
  const [billingWired, setBillingWired] = useState(false);
  const [config, setConfig] = useState(null);
  const [project, setProject] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameTitle, setRenameTitle] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editPrompt, setEditPrompt] = useState('');
  const [editModelId, setEditModelId] = useState('');
  const [editDuration, setEditDuration] = useState(10);
  const pollRef = useRef(null);

  const loadProject = useCallback(async () => {
    const res = await fetch(`/api/projects/${id}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setLoadError(data.error || 'Could not load that project.');
      return;
    }
    const data = await res.json();
    setProject(data.project);
  }, [id]);

  useEffect(() => {
    (async () => {
      const cfgRes = await fetch('/api/config');
      setConfig(await cfgRes.json());
      const meRes = await fetch('/api/auth/me');
      if (!meRes.ok) {
        router.push('/login');
        return;
      }
      const me = await meRes.json();
      setUser(me.user);
      setCanGenerate(me.canGenerate);
      setBillingWired(me.billingWired);
      await loadProject();
    })();
  }, [loadProject, router]);

  // Poll while any scene is rendering or a stitch is running.
  const active =
    project &&
    (project.status === 'rendering' ||
      project.status === 'stitching' ||
      project.scenes?.some(
        ({ job }) => job && (job.status === 'queued' || job.status === 'rendering')
      ));
  useEffect(() => {
    if (!active) return;
    pollRef.current = setInterval(loadProject, 3000);
    return () => clearInterval(pollRef.current);
  }, [active, loadProject]);

  async function call(url, opts, busyKey) {
    setBusy(busyKey);
    setError('');
    setNotice('');
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    setBusy('');
    if (!res.ok) {
      setError(data.error || 'Something went wrong. Try again.');
      return null;
    }
    if (data.project) setProject(data.project);
    return data;
  }

  async function addScene(form) {
    const res = await fetch(`/api/projects/${id}/scenes`, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return data.error || 'Could not add that scene.';
    if (data.project) setProject(data.project);
    return null;
  }

  const renderScene = (sceneId) =>
    call(
      `/api/projects/${id}/render`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sceneId }),
      },
      `render-${sceneId}`
    );

  const renderAll = () =>
    call(
      `/api/projects/${id}/render`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
      'render-all'
    );

  const stitch = () =>
    call(`/api/projects/${id}/stitch`, { method: 'POST' }, 'stitch');

  const move = (scene, dir) =>
    call(
      `/api/projects/${id}/scenes/${scene.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ position: scene.position + dir }),
      },
      `move-${scene.id}`
    );

  const removeScene = async (scene) => {
    if (!window.confirm('Delete this scene? Its renders stay in your history.')) return;
    await call(`/api/projects/${id}/scenes/${scene.id}`, { method: 'DELETE' }, `del-${scene.id}`);
  };

  function startEdit(scene) {
    setEditingId(scene.id);
    setEditPrompt(scene.prompt);
    setEditModelId(scene.modelId);
    setEditDuration(scene.durationSec);
  }

  const saveEdit = (scene) =>
    call(
      `/api/projects/${id}/scenes/${scene.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: editPrompt,
          modelId: editModelId,
          durationSec: editDuration,
        }),
      },
      `edit-${scene.id}`
    ).then((data) => {
      if (data) setEditingId(null);
    });

  function startRename() {
    setRenameTitle(project.title);
    setRenaming(true);
  }

  async function saveRename() {
    const title = renameTitle.trim();
    if (!title || title === project.title) {
      setRenaming(false);
      return;
    }
    const data = await call(
      `/api/projects/${id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      },
      'rename'
    );
    if (data) setRenaming(false);
  }

  async function removeProject() {
    if (!window.confirm('Delete this whole project? Its renders stay in your history.')) return;
    const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    if (res.ok) router.push('/dashboard');
    else setError('Could not delete that project.');
  }

  if (loadError) {
    return (
      <>
        <p style={{ marginTop: 40 }}>
          <a href="/dashboard">← Back to your studio</a>
        </p>
        <div className="error-box" style={{ marginTop: 18 }}>{loadError}</div>
      </>
    );
  }
  if (!user || !config || !project) {
    return <p className="empty" style={{ marginTop: 40 }}>Loading your project…</p>;
  }

  const scenes = project.scenes || [];
  const modelLabel = (mid) => config.models.find((m) => m.id === mid)?.label || mid;
  const subscribed = user.subscriptionStatus === 'active';
  const renderBlocked = billingWired && !canGenerate;

  return (
    <>
      <p style={{ marginTop: 28 }}>
        <a href="/dashboard">← Back to your studio</a>
      </p>
      <div className="dash-head" style={{ marginTop: 10 }}>
        <div>
          {renaming ? (
            <form
              onSubmit={(e) => { e.preventDefault(); saveRename(); }}
              style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
            >
              <div className="field" style={{ marginBottom: 0, minWidth: 260 }}>
                <input
                  type="text"
                  value={renameTitle}
                  onChange={(e) => setRenameTitle(e.target.value)}
                  aria-label="Project title"
                  maxLength={120}
                  autoFocus
                />
              </div>
              <button className="btn small" type="submit" disabled={busy === 'rename' || !renameTitle.trim()}>
                Save
              </button>
              <button className="btn secondary small" type="button" onClick={() => setRenaming(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <h1>{project.title}</h1>
          )}
          <div className="who">
            {scenes.length} scene{scenes.length === 1 ? '' : 's'} · {project.totalDurationSec}s of scenes
            {' · '}{billingWired
              ? subscribed
                ? 'Subscription: active'
                : 'Subscription: not started'
              : 'Demo access — billing is not wired yet, nothing can be charged'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className={`status ${project.status}`}>{projectStatusLabel(project.status)}</span>
          {!renaming && (
            <button className="btn secondary" onClick={startRename}>Rename</button>
          )}
          <button className="btn secondary" onClick={removeProject}>Delete project</button>
        </div>
      </div>

      {notice && <div className="panel" style={{ borderColor: 'var(--accent-2)' }}>{notice}</div>}
      {error && <div className="error-box" style={{ marginTop: 18 }}>{error}</div>}

      <div className="panel">
        <h2>Scenes</h2>
        <p className="hint">
          Up to {project.limits.maxScenes} scenes, {project.limits.maxTotalDurationSec}s of
          scenes total. Render all queues one ordinary render per scene, in order — the
          lane's fair-use pacing applies scene by scene, exactly like loose renders, so a
          long project paces itself on a heavy day instead of stalling.
        </p>
        {scenes.length === 0 ? (
          <p className="empty">No scenes yet. Describe the first scene below.</p>
        ) : (
          <div className="job-list">
            {scenes.map((scene, idx) => {
              const job = scene.job;
              const sceneStatus = !job
                ? 'not rendered'
                : job.status;
              return (
                <div className="job" key={scene.id}>
                  <div className="top">
                    <span className="prompt">
                      {idx + 1}. {scene.prompt} {job?.demo && <span className="badge-demo">DEMO</span>}
                    </span>
                    <span className={`status ${job ? job.status : 'queued'}`}>{sceneStatus}</span>
                  </div>
                  <div className="meta">
                    {modelLabel(scene.modelId)} · {scene.durationSec}s · {config.lane.resolution}
                    {scene.hasImage ? ' · from your image' : ''}
                    {scene.headTrimMs > 0
                      ? ` · first ${(scene.headTrimMs / 1000).toFixed(1)}s trimmed at the stitch (covers the starting-photo flash)`
                      : ''}
                  </div>
                  {scene.hasImage && scene.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="job-thumb" src={scene.imageUrl} alt="Scene starting frame" />
                  )}
                  {job && (job.status === 'rendering' || job.status === 'queued') && (
                    <div className="progress"><div style={{ width: `${job.progress || 2}%` }} /></div>
                  )}
                  {job && job.status === 'done' && job.resultUrl && (
                    <video
                      controls
                      src={job.resultUrl}
                      preload="metadata"
                      style={{ width: '100%', marginTop: 10, borderRadius: 10, background: '#000' }}
                    />
                  )}
                  {job && job.status === 'failed' && (
                    <div className="err">
                      Render failed: {job.error || 'unknown error'} — it cost you nothing. Re-render anytime.
                    </div>
                  )}
                  {editingId === scene.id ? (
                    <div style={{ marginTop: 12 }}>
                      <div className="field">
                        <label>Scene prompt</label>
                        <textarea
                          value={editPrompt}
                          onChange={(e) => setEditPrompt(e.target.value)}
                          maxLength={1000}
                        />
                      </div>
                      <div className="form-row">
                        <div className="field">
                          <label>Model</label>
                          <select value={editModelId} onChange={(e) => setEditModelId(e.target.value)}>
                            {config.models.map((m) => (
                              <option key={m.id} value={m.id}>{m.label}</option>
                            ))}
                          </select>
                        </div>
                        <div className="field">
                          <label>Duration</label>
                          <select
                            value={editDuration}
                            onChange={(e) => setEditDuration(Number(e.target.value))}
                          >
                            {config.lane.durations.map((d) => (
                              <option key={d} value={d}>{d} seconds</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <p className="hint">
                        Editing a scene clears its current render — the old clip stays in your history.
                      </p>
                      <div className="scene-actions">
                        <button className="btn small" onClick={() => saveEdit(scene)} disabled={busy === `edit-${scene.id}`}>
                          Save scene
                        </button>
                        <button className="btn secondary small" onClick={() => setEditingId(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="scene-actions">
                      <button
                        className="btn small"
                        onClick={() => renderScene(scene.id)}
                        disabled={
                          busy === `render-${scene.id}` ||
                          renderBlocked ||
                          (job && (job.status === 'queued' || job.status === 'rendering'))
                        }
                      >
                        {job && job.status === 'done'
                          ? 'Re-render'
                          : job && job.status === 'failed'
                            ? 'Re-render'
                            : 'Render'}
                      </button>
                      <button className="btn secondary small" onClick={() => startEdit(scene)}>
                        Edit
                      </button>
                      <button
                        className="btn secondary small"
                        onClick={() => move(scene, -1)}
                        disabled={idx === 0 || busy === `move-${scene.id}`}
                      >
                        ↑ Up
                      </button>
                      <button
                        className="btn secondary small"
                        onClick={() => move(scene, 1)}
                        disabled={idx === scenes.length - 1 || busy === `move-${scene.id}`}
                      >
                        ↓ Down
                      </button>
                      <button
                        className="btn secondary small"
                        onClick={() => removeScene(scene)}
                        disabled={busy === `del-${scene.id}`}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="scene-actions" style={{ marginTop: 16 }}>
          <button
            className="btn"
            onClick={renderAll}
            disabled={busy === 'render-all' || renderBlocked || scenes.length === 0}
          >
            {busy === 'render-all' ? 'Queueing…' : 'Render all'}
          </button>
          {renderBlocked && <span className="hint" style={{ margin: 0 }}>Subscribe to start generating.</span>}
        </div>
      </div>

      <div className="panel">
        <h2>Stitch &amp; download</h2>
        {project.stitchStatus === 'done' && project.output ? (
          <>
            <p className="hint">
              Your film is ready: {project.output.durationSec ? `${Math.round(project.output.durationSec)}s` : ''}
              {project.output.bytes ? ` · ${(project.output.bytes / 1024 / 1024).toFixed(1)} MB` : ''}
              {' · '}stitched at 1280×720. Download it within {project.limits.outputRetentionDays} days
              {project.output.expiresAt
                ? ` — this copy is kept until ${new Date(project.output.expiresAt).toLocaleDateString()}`
                : ''}
              . After that the scenes remain and you can stitch again.
            </p>
            <a className="btn" href={project.output.url}>Download MP4</a>
          </>
        ) : project.stitchStatus === 'queued' || project.stitchStatus === 'stitching' ? (
          <p className="hint">
            Stitching now — every scene is being conformed to 1280×720, image scenes lose
            their first half-second at the join (that is where a render can flash its
            starting photo), and the film is joined into one MP4. This page updates itself.
          </p>
        ) : (
          <>
            {project.stitchStatus === 'failed' && (
              <div className="error-box">
                The stitch failed: {project.stitchError || 'unknown error'} Your scenes are
                untouched — stitch again anytime.
              </div>
            )}
            <p className="hint">
              When every scene has a finished render, stitch them into one film at
              1280×720. The stitched film is kept for {project.limits.outputRetentionDays} days;
              your scenes and clips stay.
            </p>
            <button
              className="btn"
              onClick={stitch}
              disabled={busy === 'stitch' || !project.canStitch}
            >
              {busy === 'stitch' ? 'Requesting…' : project.stitchStatus === 'failed' ? 'Stitch again' : 'Stitch & download'}
            </button>
            {!project.canStitch && scenes.length > 0 && (
              <p className="hint" style={{ marginTop: 10 }}>
                Stitching unlocks when every scene is rendered.
              </p>
            )}
          </>
        )}
      </div>

      <div className="panel">
        <h2>Add a scene</h2>
        <p className="hint">
          Same form as a loose render — a scene is a render with a place in the film.
          A scene with a starting image loses its first half-second at the stitch, where
          a render can flash that photo before the motion starts.
        </p>
        <RenderForm
          config={config}
          onSubmit={addScene}
          onError={setError}
          submitLabel="Add scene"
          busyLabel="Adding…"
          promptLabel="Describe this scene"
          promptPlaceholder="The camera pushes through the market at golden hour…"
          showAspect={false}
        />
      </div>
    </>
  );
}
