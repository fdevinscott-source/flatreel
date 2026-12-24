import { NextResponse, after } from 'next/server';
import * as store from '../../../lib/store.js';
import { readSession } from '../../../lib/auth.js';
import { canGenerate } from '../../../lib/billing.js';
import { getModel, LANE, isDemoMode } from '../../../lib/config.js';
import { checkPrompt } from '../../../lib/moderation.js';
import { fairUseDelaySeconds, lanePaceLabel } from '../../../lib/fairuse.js';
import { kickQueue } from '../../../lib/queue.js';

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
  return NextResponse.json({
    jobs,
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

  const { prompt, modelId, durationSec } = await req.json().catch(() => ({}));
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
    readyAt,
  });

  after(async () => {
    await kickQueue();
  });

  return NextResponse.json({ job }, { status: 201 });
}
