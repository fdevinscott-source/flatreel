// The render queue — where the relaxed-lane guardrails actually live:
//  • ONE active render per user (concurrency cap, research §2 guardrail #2)
//  • Fair-use readyAt: a job does not start before its fair-use wait elapses
//  • 720p / ≤10s caps are enforced at job creation (app/api/jobs)
//  • Failed generations end as 'failed' and never count against the user
//
// Generation goes through fal.ai's queue API when FAL_KEY is set.
// Without a key the app runs in DEMO mode: jobs transition queued → rendering
// → done with a clearly-labeled placeholder clip, spending nothing.

import { getModel, isDemoMode, r2Configured } from './config.js';
import { buildFalInput, falEndpointFor } from './fal.js';
import { resolveImageUrlForFal } from './images.js';
import * as store from './store.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let processing = false;

export async function kickQueue() {
  if (processing) return;
  processing = true;
  try {
    for (;;) {
      const next = await pickNextJob();
      if (!next) break;
      await processJob(next);
    }
  } catch (err) {
    console.error('[queue] drain error', err);
  } finally {
    processing = false;
  }
}

async function pickNextJob() {
  const queued = await store.listQueuedJobs();
  const now = Date.now();
  for (const job of queued) {
    if (new Date(job.readyAt).getTime() > now) continue; // fair-use wait still running
    if (await store.hasRenderingJob(job.userId)) continue; // one at a time per user
    return job;
  }
  return null;
}

async function processJob(job) {
  await store.updateJob(job.id, {
    status: 'rendering',
    progress: 5,
    startedAt: new Date().toISOString(),
  });
  try {
    const resultUrl = isDemoMode() ? await runDemo(job) : await runFal(job);
    await store.updateJob(job.id, {
      status: 'done',
      progress: 100,
      resultUrl,
      finishedAt: new Date().toISOString(),
    });
  } catch (err) {
    await store.updateJob(job.id, {
      status: 'failed',
      progress: 0,
      error: friendlyError(err),
      finishedAt: new Date().toISOString(),
    });
  }
}

function friendlyError(err) {
  const msg = String((err && err.message) || err || 'unknown error');
  return msg.slice(0, 300);
}

// ─── Demo mode: simulate a render end-to-end, spend $0 ──────────────────────

async function runDemo(job) {
  for (const p of [20, 40, 60, 80, 95]) {
    await sleep(2200);
    await store.updateJob(job.id, { progress: p });
  }
  return '/api/demo-clip'; // placeholder clip, labeled as demo in the UI
}

// ─── fal.ai live mode ───────────────────────────────────────────────────────

async function runFal(job) {
  const model = getModel(job.modelId);
  const key = process.env.FAL_KEY;
  const endpoint = falEndpointFor(model, job);
  if (!endpoint) {
    throw new Error(`${model.label} does not support image-to-video. Pick another model.`);
  }
  // Image jobs: mint a signed URL fal can fetch (Supabase Storage). Text
  // jobs skip this entirely. Request shape per lib/fal.js (verified params).
  const imageUrl = job.imageUrl ? await resolveImageUrlForFal(job.imageUrl) : null;
  const submit = await fetch(`https://queue.fal.run/${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(buildFalInput(model, job, imageUrl)),
  });
  if (!submit.ok) {
    const detail = (await submit.text().catch(() => '')).slice(0, 200);
    throw new Error(
      `Generation provider rejected the job (HTTP ${submit.status}).${detail ? ` ${detail}` : ''}`
    );
  }
  const { request_id, status_url, response_url } = await submit.json();
  await store.updateJob(job.id, { providerRequestId: request_id, progress: 15 });

  const deadline = Date.now() + 10 * 60 * 1000; // 10-minute render ceiling
  for (;;) {
    if (Date.now() > deadline) throw new Error('Render timed out at the provider.');
    await sleep(5000);
    const st = await fetch(status_url, { headers: { Authorization: `Key ${key}` } });
    if (!st.ok) throw new Error(`Provider status check failed (HTTP ${st.status}).`);
    const body = await st.json();
    if (body.status === 'COMPLETED') {
      // fal marks FAILED requests COMPLETED too — the failure rides in
      // the status body's error/error_type fields (fal queue docs), and
      // the result fetch then returns that error (422 for a runner-side
      // validation failure). Surface it here instead of marching on to
      // a doomed fetch with a misleading message.
      if (body.error || body.error_type) {
        throw new Error(
          `The generation provider reported a failed render (${body.error_type || 'error'}): ${body.error || 'no detail given'}`
        );
      }
      break;
    }
    if (body.status === 'ERROR' || body.status === 'FAILED') {
      throw new Error('The generation provider reported a failed render.');
    }
    if (body.status === 'IN_PROGRESS') await store.updateJob(job.id, { progress: 55 });
  }

  const res = await fetch(response_url, { headers: { Authorization: `Key ${key}` } });
  if (!res.ok) {
    // fal's result op returns the request's own error here (e.g. the
    // runner's 422 validation detail) — keep it, it names the problem.
    // Mirrors the submit path's detail capture above.
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    throw new Error(
      `Could not fetch the finished render (HTTP ${res.status}).${detail ? ` ${detail}` : ''}`
    );
  }
  const data = await res.json();
  const falUrl = data?.video?.url || data?.video_url || data?.output?.video?.url;
  if (!falUrl) throw new Error('Provider finished but returned no video URL.');

  // Copy into our own storage when R2 is configured — provider URLs are not
  // a delivery strategy (research §1A: some providers expire output URLs).
  if (r2Configured()) {
    try {
      return await copyToR2(falUrl, job.id);
    } catch (err) {
      console.error('[queue] R2 copy failed, keeping provider URL', err);
      return falUrl;
    }
  }
  return falUrl;
}

async function copyToR2(sourceUrl, jobId) {
  const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
    },
  });
  const resp = await fetch(sourceUrl);
  if (!resp.ok) throw new Error(`download failed HTTP ${resp.status}`);
  const buf = Buffer.from(await resp.arrayBuffer());
  const keyName = `renders/${jobId}.mp4`;
  await client.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: keyName,
      Body: buf,
      ContentType: 'video/mp4',
    })
  );
  const base = (process.env.R2_PUBLIC_URL || '').replace(/\/$/, '');
  return base ? `${base}/${keyName}` : sourceUrl;
}
