import { NextResponse, after } from 'next/server';
import * as store from '../../../lib/store.js';
import { readSession } from '../../../lib/auth.js';
import { canGenerate } from '../../../lib/billing.js';
import { getModel, LANE, isDemoMode, supabaseConfigured } from '../../../lib/config.js';
import { checkPrompt } from '../../../lib/moderation.js';
import { fairUseDelaySeconds, lanePaceLabel } from '../../../lib/fairuse.js';
import { kickQueue } from '../../../lib/queue.js';
import { storeImage, validateImage } from '../../../lib/images.js';
import { publicJob } from '../../../lib/public-job.js';

// A live fal render can run minutes; give the queue-draining invocation room.
// (Vercel Pro allows this; the job row, not this request, is the record.)
export const maxDuration = 300;

async function requireUser() {
  const session = await readSession();
  if (!session) return null;
  return store.getUserById(session.uid);
}

export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const jobs = await store.listJobsByUser(user.id);
  const jobsToday = await store.countUserJobsToday(user.id);
  // Opportunistic queue kick: a job whose fair-use wait elapsed after the
  // creating request finished would otherwise sit queued until the next
  // POST. Dashboard polling makes this the heartbeat. Rendering counts too:
  // kickQueue's stuck-job sweep is what frees a lane whose render lost its
  // poller, and a lone stuck job has nothing queued behind it to trigger
  // the kick on its own.
  if (jobs.some((j) => j.status === 'queued' || j.status === 'rendering')) {
    after(async () => {
      await kickQueue();
    });
  }
  return NextResponse.json({
    jobs: jobs.map(publicJob),
    fairUse: {
      jobsToday,
      nextDelaySeconds: fairUseDelaySeconds(jobsToday),
      pace: lanePaceLabel(jobsToday),
    },
  });
}

export async function POST(req) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  if (!canGenerate(user)) {
    return NextResponse.json(
      { error: 'An active subscription is required to generate.' },
      { status: 402 }
    );
  }

  // Accept multipart/form-data (dashboard, with optional image file) and
  // plain JSON (text-only API callers) — text-only still works either way.
  let prompt, modelId, durationSec, imageFile = null;
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: 'Could not read that upload.' }, { status: 400 });
    prompt = form.get('prompt');
    modelId = form.get('modelId');
    durationSec = form.get('durationSec');
    const f = form.get('image');
    if (f && typeof f === 'object' && f.size > 0) imageFile = f;
  } else {
    ({ prompt, modelId, durationSec } = await req.json().catch(() => ({})));
  }

  const cleanPrompt = String(prompt || '').trim();
  if (cleanPrompt.length < 3 || cleanPrompt.length > 1000) {
    return NextResponse.json(
      { error: 'Describe your clip in 3–1000 characters.' },
      { status: 400 }
    );
  }
  const mod = checkPrompt(cleanPrompt);
  if (!mod.ok) return NextResponse.json({ error: mod.reason }, { status: 400 });

  const model = getModel(modelId);
  const duration = LANE.durations.includes(Number(durationSec))
    ? Number(durationSec)
    : LANE.durations[LANE.durations.length - 1];
  if (duration > LANE.maxDurationSec) {
    return NextResponse.json(
      { error: `The relaxed lane caps clips at ${LANE.maxDurationSec} seconds.` },
      { status: 400 }
    );
  }

  // Optional first-frame image (image-to-video).
  let imageUrl = null;
  if (imageFile) {
    if (!model.supportsImage || !model.falImageEndpoint) {
      return NextResponse.json(
        { error: `${model.label} does not support image-to-video. Pick another model or remove the image.` },
        { status: 400 }
      );
    }
    if (!isDemoMode() && !supabaseConfigured()) {
      // Live renders fetch the image from Supabase Storage; local disk on
      // Vercel is ephemeral and unreachable by fal. Say so, don't fake it.
      return NextResponse.json(
        { error: 'Image-to-video needs image storage configured (Supabase) before it can run live. Text renders still work.' },
        { status: 503 }
      );
    }
    const buffer = Buffer.from(await imageFile.arrayBuffer());
    const check = validateImage(buffer, imageFile.type || null);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    try {
      imageUrl = await storeImage(user.id, buffer, check.contentType);
    } catch (err) {
      console.error('[jobs] image store failed', err);
      return NextResponse.json(
        { error: 'Could not store that image. Try again.' },
        { status: 500 }
      );
    }
  }

  // Fair-use wait: heavy days start later, never blocked (research §2 #5).
  const jobsToday = await store.countUserJobsToday(user.id);
  const delay = fairUseDelaySeconds(jobsToday);
  const readyAt = new Date(Date.now() + delay * 1000).toISOString();

  const job = await store.createJob({
    userId: user.id,
    prompt: cleanPrompt,
    modelId: model.id,
    durationSec: duration,
    status: 'queued',
    demo: isDemoMode(),
    imageUrl,
    readyAt,
  });

  after(async () => {
    await kickQueue();
  });

  return NextResponse.json({ job: publicJob(job) }, { status: 201 });
}
