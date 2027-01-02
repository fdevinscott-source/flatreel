import { NextResponse, after } from 'next/server';
import * as store from '../../../lib/store.js';
import { readSession } from '../../../lib/auth.js';
import { canGenerate } from '../../../lib/billing.js';
import { fairUseDelaySeconds, lanePaceLabel } from '../../../lib/fairuse.js';
import { kickQueue } from '../../../lib/queue.js';
import { createRenderForUser } from '../../../lib/create-render.js';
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
  // Scene renders are ordinary jobs; label them with their project title
  // so the Queue panel can say which film a render belongs to.
  const titleBySceneId = {};
  for (const job of jobs) {
    if (!job.projectSceneId || titleBySceneId[job.projectSceneId] !== undefined) continue;
    titleBySceneId[job.projectSceneId] = null;
    const scene = await store.getScene(job.projectSceneId).catch(() => null);
    if (scene) {
      const project = await store.getProject(scene.projectId).catch(() => null);
      if (project && project.userId === user.id) titleBySceneId[job.projectSceneId] = project.title;
    }
  }
  return NextResponse.json({
    jobs: jobs.map((j) => ({
      ...publicJob(j),
      projectTitle: j.projectSceneId ? titleBySceneId[j.projectSceneId] : null,
    })),
    fairUse: {
      jobsToday,
      nextDelaySeconds: fairUseDelaySeconds(jobsToday, user.planTier),
      pace: lanePaceLabel(jobsToday, user.planTier),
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
  // All validation/moderation/storage/fair-use lives in the one creation
  // path (lib/create-render.js), shared with scene renders.
  let prompt, modelId, durationSec, aspectRatio, imageFile = null;
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: 'Could not read that upload.' }, { status: 400 });
    prompt = form.get('prompt');
    modelId = form.get('modelId');
    durationSec = form.get('durationSec');
    aspectRatio = form.get('aspectRatio');
    const f = form.get('image');
    if (f && typeof f === 'object' && f.size > 0) imageFile = f;
  } else {
    ({ prompt, modelId, durationSec, aspectRatio } = await req.json().catch(() => ({})));
  }

  const result = await createRenderForUser(user, { prompt, modelId, durationSec, aspectRatio, imageFile });
  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  after(async () => {
    await kickQueue();
  });

  return NextResponse.json({ job: publicJob(result.job) }, { status: 201 });
}
