// FlatReel stitch worker — joins a project's scene clips into one MP4.
//
// WHY THIS LIVES ON THE BOX: stitching needs frame-level control the
// serverless routes cannot offer — per-clip head trims (an image-to-video
// render opens with its raw input photo for the first frames; at a join
// that reads as a photo flash, the defect that got a finished film pulled
// on 2026-12-25), normalization of mixed provider specs (Hailuo returns
// 1366×768 or 1364×768, Wan/Veo 1280×720-class, real durations differ
// from the requested 5/10), and an encode with no invocation cap.
// Stream-copy concat is therefore impossible: every input is trimmed,
// scaled/padded to 1280×720, conformed to 24fps, and the film is
// re-encoded once (libx264 veryfast, CRF 20 — the manual final's class).
//
// STATE: stitch work is NOT a jobs row (every jobs consumer assumes fal
// provider semantics). The lifecycle lives on projects.stitch_status and
// is claimed atomically (store.claimStitch — queued → stitching), the
// same pattern as jobs. Failures settle the project 'failed' with the
// reason — never a silent hang. Outputs go to the private Supabase
// Storage bucket "projects" (or local disk without Supabase) via
// lib/project-files.js and are retained 30 days; the retention sweep
// below deletes expired files and clears the output fields (the project
// and its scene clips remain, and a re-stitch is one click).
//
// DEMO MODE: with no FAL_KEY the worker refuses to start at all (see
// worker/index.js), so the demo branch here serves local runs and the
// test suite: the project is marked stitched with the labeled demo clip
// as a placeholder output — the full flow stays testable for $0 and the
// placeholder never pretends to be a real film (spec §11.7).

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import * as store from '../lib/store.js';
import { getModel, isDemoMode } from '../lib/config.js';
import { falEndpointFor, falResultUrl, extractFalVideoUrl } from '../lib/fal.js';
import { SCENES } from '../lib/projects.js';
import {
  projectOutputRef,
  uploadProjectOutput,
  deleteProjectOutput,
} from '../lib/project-files.js';

const execFileP = promisify(execFile);
export const STITCH_TIMEOUT_MS = 30 * 60 * 1000;
export const OUTPUT_SPEC = { width: 1280, height: 720, fps: 24 };

// ─── ffprobe ────────────────────────────────────────────────────────────────

export async function probeClip(file) {
  const { stdout } = await execFileP(
    'ffprobe',
    ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file],
    { maxBuffer: 16 * 1024 * 1024 }
  );
  const info = JSON.parse(stdout);
  const video = (info.streams || []).find((s) => s.codec_type === 'video');
  const hasAudio = (info.streams || []).some((s) => s.codec_type === 'audio');
  let fps = null;
  if (video?.avg_frame_rate) {
    const [num, den] = video.avg_frame_rate.split('/').map(Number);
    if (den) fps = num / den;
  }
  return {
    durationSec: Number(info.format?.duration) || Number(video?.duration) || 0,
    hasAudio,
    width: video?.width || null,
    height: video?.height || null,
    fps,
  };
}

// ─── The conform + trim + concat command ────────────────────────────────────
// Pure construction (probe results in, argv out) so the test suite can
// assert the graph without running ffmpeg. inputs:
// [{ path, trimMs, durationSec (probed, real), hasAudio }]

export function buildStitchArgs(inputs, outputPath) {
  const n = inputs.length;
  const silenceIndex = n; // appended lavfi input, used for audio-less clips
  const needsSilence = inputs.some((i) => !i.hasAudio);
  const postTrim = inputs.map((i) => Math.max(0, i.durationSec - i.trimMs / 1000));
  const totalSec = postTrim.reduce((a, b) => a + b, 0);

  const filters = [];
  let silenceOffset = 0;
  inputs.forEach((input, i) => {
    const trimSec = ((input.trimMs || 0) / 1000).toFixed(3);
    filters.push(
      `[${i}:v]trim=start=${trimSec},setpts=PTS-STARTPTS,` +
        `scale=${OUTPUT_SPEC.width}:${OUTPUT_SPEC.height}:force_original_aspect_ratio=decrease,` +
        `pad=${OUTPUT_SPEC.width}:${OUTPUT_SPEC.height}:(ow-iw)/2:(oh-ih)/2,` +
        `fps=${OUTPUT_SPEC.fps},setsar=1[v${i}]`
    );
    if (input.hasAudio) {
      filters.push(
        `[${i}:a]atrim=start=${trimSec},asetpts=PTS-STARTPTS,aresample=48000,` +
          `aformat=channel_layouts=stereo[a${i}]`
      );
    } else {
      const start = silenceOffset.toFixed(3);
      const end = (silenceOffset + postTrim[i]).toFixed(3);
      filters.push(
        `[${silenceIndex}:a]atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS[a${i}]`
      );
    }
    silenceOffset += postTrim[i];
  });
  const concatInputs = inputs.map((_, i) => `[v${i}][a${i}]`).join('');
  filters.push(`${concatInputs}concat=n=${n}:v=1:a=1[vout][aout]`);

  const args = ['-y'];
  for (const input of inputs) args.push('-i', input.path);
  if (needsSilence) {
    args.push(
      '-f', 'lavfi',
      '-t', (totalSec + 2).toFixed(3),
      '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000'
    );
  }
  args.push(
    '-filter_complex', filters.join(';'),
    '-map', '[vout]',
    '-map', '[aout]',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    outputPath
  );
  return { args, filterComplex: filters.join(';'), totalSec };
}

// Probe → conform/trim/concat → probe the result. clips:
// [{ path, trimMs }]. Returns the output's probed facts.
export async function stitchFiles(clips, outputPath) {
  const inputs = [];
  for (const clip of clips) {
    const probe = await probeClip(clip.path);
    if (!probe.durationSec) {
      throw new Error(`A scene clip could not be read (${path.basename(clip.path)}).`);
    }
    inputs.push({ ...clip, durationSec: probe.durationSec, hasAudio: probe.hasAudio });
  }
  const probedTotal = inputs.reduce((sum, i) => sum + i.durationSec, 0);
  if (probedTotal > SCENES.stitchHardCapSec) {
    throw new Error(
      `The rendered scenes run ${Math.round(probedTotal)}s — past the ${SCENES.stitchHardCapSec}s stitch limit. Shorten the project and stitch again.`
    );
  }
  const { args } = buildStitchArgs(inputs, outputPath);
  await execFileP('ffmpeg', args, {
    maxBuffer: 64 * 1024 * 1024,
    timeout: STITCH_TIMEOUT_MS,
  });
  const out = await probeClip(outputPath);
  const stat = fs.statSync(outputPath);
  return {
    durationSec: out.durationSec,
    bytes: stat.size,
    width: out.width,
    height: out.height,
    fps: out.fps,
  };
}

// ─── Clip download, with provider recovery ──────────────────────────────────
// Scene result_urls live on the provider's CDN (or R2 when configured).
// Provider URLs are not a permanence strategy: if a download fails, the
// job's stored provider_request_id rebuilds the fal result URL and the
// finished file is fetched from there — the same recovery the stuck-job
// sweep uses. Failing that, the stitch fails visibly and re-render is
// the recovery.

async function downloadToFile(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fsp.writeFile(dest, buf);
  return buf.length;
}

async function recoverResultUrl(job) {
  if (!job.providerRequestId || !process.env.FAL_KEY) return null;
  const model = getModel(job.modelId);
  const endpoint = falEndpointFor(model, job);
  if (!endpoint) return null;
  const res = await fetch(falResultUrl(endpoint, job.providerRequestId), {
    headers: { Authorization: `Key ${process.env.FAL_KEY}` },
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return extractFalVideoUrl(data);
}

async function downloadSceneClip(job, dest) {
  const url = job.resultUrl;
  if (url && /^https?:\/\//.test(url)) {
    try {
      await downloadToFile(url, dest);
      return;
    } catch {
      // fall through to provider recovery
    }
  }
  const recovered = await recoverResultUrl(job);
  if (recovered) {
    await downloadToFile(recovered, dest);
    return;
  }
  throw new Error('A scene clip could not be downloaded. Re-render that scene and stitch again.');
}

// ─── One project's stitch ───────────────────────────────────────────────────

async function settleStitchFailed(project, err) {
  const message = String((err && err.message) || err || 'unknown error').slice(0, 300);
  await store.updateProject(project.id, { stitchStatus: 'failed', stitchError: message });
  return 'failed';
}

export async function stitchProject(project, log = () => {}) {
  try {
    const scenes = await store.listScenesByProject(project.id);
    if (scenes.length === 0) throw new Error('The project has no scenes.');
    const jobs = [];
    for (const scene of scenes) {
      const job = scene.currentJobId ? await store.getJob(scene.currentJobId) : null;
      if (!job || job.status !== 'done') {
        throw new Error('Every scene needs a finished render before stitching.');
      }
      jobs.push(job);
    }

    const expiresAt = new Date(
      Date.now() + SCENES.outputRetentionDays * 24 * 60 * 60 * 1000
    ).toISOString();

    // Demo mode: no real inputs exist (every demo job's result is the
    // placeholder clip route) — mark stitched with the labeled demo clip
    // as the output so the full flow is testable for $0 (spec §11.7).
    if (isDemoMode() || jobs.every((j) => j.demo)) {
      const durationSec = scenes.reduce(
        (sum, s) => sum + Math.max(0, s.durationSec - (s.headTrimMs || 0) / 1000),
        0
      );
      await store.updateProject(project.id, {
        stitchStatus: 'done',
        stitchError: null,
        outputRef: 'demo://placeholder',
        outputDurationSec: durationSec,
        outputBytes: null,
        stitchedAt: new Date().toISOString(),
        outputExpiresAt: expiresAt,
      });
      log(`project ${project.id} stitched as DEMO placeholder (${scenes.length} scenes)`);
      return 'done';
    }

    const workdir = await fsp.mkdtemp(path.join(os.tmpdir(), 'flatreel-stitch-'));
    try {
      const clips = [];
      for (let i = 0; i < scenes.length; i++) {
        const dest = path.join(workdir, `scene-${String(i).padStart(2, '0')}.mp4`);
        await downloadSceneClip(jobs[i], dest);
        clips.push({ path: dest, trimMs: scenes[i].headTrimMs || 0 });
      }
      const outputPath = path.join(workdir, 'output.mp4');
      const result = await stitchFiles(clips, outputPath);
      const buffer = await fsp.readFile(outputPath);
      const ref = projectOutputRef(project.userId, project.id);
      await uploadProjectOutput(ref, buffer);
      await store.updateProject(project.id, {
        stitchStatus: 'done',
        stitchError: null,
        outputRef: ref,
        outputDurationSec: result.durationSec,
        outputBytes: result.bytes,
        stitchedAt: new Date().toISOString(),
        outputExpiresAt: expiresAt,
      });
      log(
        `project ${project.id} stitched: ${scenes.length} scenes → ` +
          `${result.durationSec.toFixed(1)}s, ${(result.bytes / 1024 / 1024).toFixed(1)} MB`
      );
      return 'done';
    } finally {
      await fsp.rm(workdir, { recursive: true, force: true }).catch(() => {});
    }
  } catch (err) {
    return settleStitchFailed(project, err);
  }
}

// ─── Worker integration ─────────────────────────────────────────────────────
// Claim pass + retention sweep, shaped like the render worker's loops.
// Caps (spec §6): at most 2 stitches at once on the box, at most 1 per
// user — a 30-scene epic must not starve everyone else's short film.

export function createStitcher({ log = () => {}, logErr = () => {} } = {}) {
  const inflight = new Map(); // projectId -> { userId, promise }

  async function stitchTick() {
    let started = 0;
    if (inflight.size >= SCENES.maxConcurrentStitchesOnBox) return started;
    const queued = await store.listQueuedStitchProjects();
    for (const candidate of queued) {
      if (inflight.size >= SCENES.maxConcurrentStitchesOnBox) break;
      if ([...inflight.values()].some((e) => e.userId === candidate.userId)) continue;
      const claimed = await store.claimStitch(candidate.id);
      if (!claimed) continue;
      started += 1;
      log(`claimed stitch for project ${claimed.id} (user ${claimed.userId})`);
      const p = (async () => {
        try {
          const outcome = await stitchProject(claimed, log);
          log(`stitch for project ${claimed.id} settled as ${outcome}`);
        } catch (err) {
          // stitchProject settles the row itself; reaching here means
          // the settle write failed too. Log loudly — never hang silent.
          logErr(`stitch for project ${claimed.id} runner error`, err);
        }
      })();
      inflight.set(claimed.id, { userId: claimed.userId, promise: p });
      p.finally(() => inflight.delete(claimed.id));
    }
    return started;
  }

  // 30-day retention: delete expired output files and clear the output
  // fields. Project + scenes + clips remain; re-stitch is one click.
  async function sweepExpiredOutputs() {
    const expired = await store.listExpiredOutputProjects(new Date().toISOString());
    for (const project of expired) {
      await deleteProjectOutput(project.outputRef).catch(() => {});
      await store.updateProject(project.id, {
        stitchStatus: 'none',
        stitchError: null,
        outputRef: null,
        outputDurationSec: null,
        outputBytes: null,
        stitchedAt: null,
        outputExpiresAt: null,
        stitchRequestedAt: null,
      });
      log(`project ${project.id} stitched output expired and was removed`);
    }
    return expired.length;
  }

  async function drain() {
    await Promise.allSettled([...inflight.values()].map((e) => e.promise));
  }

  return { stitchTick, sweepExpiredOutputs, drain, inflightCount: () => inflight.size };
}
