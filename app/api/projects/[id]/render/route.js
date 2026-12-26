import { NextResponse, after } from 'next/server';
import * as store from '../../../../../lib/store.js';
import { readSession } from '../../../../../lib/auth.js';
import { canGenerate } from '../../../../../lib/billing.js';
import { kickQueue } from '../../../../../lib/queue.js';
import { publicJob } from '../../../../../lib/public-job.js';
import {
  loadOwnedProject,
  publicProject,
  queueSceneRenders,
} from '../../../../../lib/projects.js';

// A live fal render can run minutes; give the queue-draining invocation room.
export const maxDuration = 300;

async function requireUser() {
  const session = await readSession();
  if (!session) return null;
  return store.getUserById(session.uid);
}

// POST { sceneId? } — render one scene, or every un-rendered/failed scene
// in order ("Render all"). Either way each render is an ordinary job from
// the one creation path, so fair-use pacing applies scene by scene,
// exactly like loose renders. The subscription gate applies to scene
// renders exactly as to loose renders.
export async function POST(req, { params }) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  if (!canGenerate(user)) {
    return NextResponse.json(
      { error: 'An active subscription is required to generate.' },
      { status: 402 }
    );
  }
  const { id } = await params;
  const loaded = await loadOwnedProject(user.id, id);
  if (!loaded) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  const { sceneId } = await req.json().catch(() => ({}));

  const { jobs, errors } = await queueSceneRenders(user, loaded.project, loaded.scenesWithJobs, {
    sceneId: sceneId || null,
  });
  if (jobs.length > 0) {
    after(async () => {
      await kickQueue();
    });
  }
  const fresh = await loadOwnedProject(user.id, id);
  return NextResponse.json({
    jobs: jobs.map(publicJob),
    errors,
    project: publicProject(fresh.project, fresh.scenesWithJobs, { detail: true }),
  });
}
