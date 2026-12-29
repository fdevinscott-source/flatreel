'use client';

import { useRef, useState } from 'react';

// The one render form — extracted from the dashboard's "New render" panel
// so a loose render and a project scene are described through literally
// the same fields (prompt, optional starting image, model, duration).
// The parent owns the POST: onSubmit(formData) resolves to an error
// string, or null on success (the form then clears itself).
export default function RenderForm({
  config,
  disabled = false,
  onSubmit,
  onError,
  submitLabel = 'Queue render',
  busyLabel = 'Queueing…',
  promptLabel = 'Describe your clip',
  promptPlaceholder = 'A lighthouse at dawn, waves rolling in, gulls circling…',
  showAspect = true,
}) {
  const [prompt, setPrompt] = useState('');
  const [modelId, setModelId] = useState('');
  const [durationSec, setDurationSec] = useState(10);
  const [aspectRatio, setAspectRatio] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const effectiveModelId = modelId || config.models?.[0]?.id || '';
  const aspectOptions = config.lane?.aspects || ['9:16', '16:9'];
  const effectiveAspect = aspectOptions.includes(aspectRatio)
    ? aspectRatio
    : config.lane?.defaultAspect || aspectOptions[0];
  // Hailuo's text-to-video endpoint has no aspect parameter at all — it
  // always renders landscape. Say so before the user queues, not after.
  const hailuoLandscapeOnly =
    showAspect && !imageFile && effectiveModelId === 'minimax-hailuo-23';

  function pickImage(e) {
    const f = e.target.files?.[0] || null;
    onError('');
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    if (!f) {
      setImageFile(null);
      setImagePreview('');
      return;
    }
    const max = config?.imageUpload?.maxBytes || 4 * 1024 * 1024;
    if (f.size > max) {
      onError(`Image is too large — the limit is ${Math.floor(max / 1024 / 1024)} MB.`);
      e.target.value = '';
      setImageFile(null);
      setImagePreview('');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) {
      onError('Use a JPEG, PNG, or WebP image.');
      e.target.value = '';
      setImageFile(null);
      setImagePreview('');
      return;
    }
    setImageFile(f);
    setImagePreview(URL.createObjectURL(f));
  }

  function clearImage() {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview('');
    if (fileRef.current) fileRef.current.value = '';
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    onError('');
    const form = new FormData();
    form.set('prompt', prompt);
    form.set('modelId', effectiveModelId);
    form.set('durationSec', String(durationSec));
    if (showAspect) form.set('aspectRatio', effectiveAspect);
    if (imageFile) form.set('image', imageFile);
    const err = await onSubmit(form);
    setBusy(false);
    if (err) return onError(err);
    setPrompt('');
    clearImage();
  }

  return (
    <form onSubmit={submit}>
      <div className="field">
        <label>{promptLabel}</label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={promptPlaceholder}
          required
          maxLength={1000}
        />
      </div>
      <div className="field">
        <label>
          Starting image (optional — animate a photo instead of starting from text)
        </label>
        <input
          ref={fileRef}
          type="file"
          accept={config.imageUpload?.accept || 'image/jpeg,image/png,image/webp'}
          onChange={pickImage}
        />
        <p className="hint" style={{ margin: '6px 0 0' }}>
          JPEG, PNG, or WebP, up to {Math.floor((config.imageUpload?.maxBytes || 4194304) / 1024 / 1024)} MB.
          Your prompt still directs the motion. Only upload images you have the right to use.
        </p>
        <p className="hint" style={{ margin: '4px 0 0' }}>
          Only upload photos you own or have consent to use.
        </p>
        {imagePreview && (
          <div className="upload-preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imagePreview} alt="Starting frame preview" />
            <div>
              <div>{imageFile?.name}</div>
              <button type="button" className="btn secondary" onClick={clearImage}>
                Remove image
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="form-row">
        <div className="field">
          <label>Model</label>
          <select value={effectiveModelId} onChange={(e) => setModelId(e.target.value)}>
            {config.models.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Duration</label>
          <select
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value))}
          >
            {config.lane.durations.map((d) => (
              <option key={d} value={d}>{d} seconds</option>
            ))}
          </select>
        </div>
        {showAspect && (
          <div className="field">
            <label>Frame</label>
            <select
              value={effectiveAspect}
              onChange={(e) => setAspectRatio(e.target.value)}
              disabled={!!imageFile}
            >
              <option value="9:16">9:16 — Vertical (TikTok / Reels / Shorts)</option>
              <option value="16:9">16:9 — Landscape (YouTube / web)</option>
            </select>
          </div>
        )}
      </div>
      <p className="hint">
        {config.models.find((m) => m.id === effectiveModelId)?.blurb}
        {imageFile ? ' Image-to-video: your image is the first frame, and the clip follows its frame.' : ''}
        {hailuoLandscapeOnly
          ? ' Heads up: MiniMax Hailuo 2.3 has no vertical mode — text renders always come out landscape (16:9), whatever frame you pick.'
          : ''}
      </p>
      <button className="btn" type="submit" disabled={busy || disabled}>
        {busy ? busyLabel : submitLabel}
      </button>
    </form>
  );
}
