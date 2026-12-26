import { NextResponse } from 'next/server';
import * as store from '../../../../../lib/store.js';
import { readSession } from '../../../../../lib/auth.js';
import {
  loadOwnedProject,
  publicProject,
  scenesCanStitch,
} from '../../../../../lib/projects.js';

// Request a stitch. Stitch work is NOT a jobs row — it lives on the
// project's stitch_status and is claimed by the server worker's stitch
// loop (atomic queued → stitching claim, same pattern as jobs). This
// route only records the request; the worker does the ffmpeg work.
export async function POST(_req, { params }) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id } = await params;
  const loaded = await loadOwnedProject(user.id, id);
  if (!loaded) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  const { project, scenesWithJobs } = loaded;

  if (project.stitchStatus === 'queued' || project.stitchStatus === 'stitching') {
    // Already on its way — idempotent, hand back the current state.
    return NextResponse.json({
      project: publicProject(project, scenesWithJobs, { detail: true }),
    });
  }
  if (!scenesCanStitch(project, scenesWithJobs)) {
    return NextResponse.json(
      { error: 'Every scene needs a finished render before the film can be stitched.' },
      { status: 400 }
    );
  }
  const updated = await store.updateProject(id, {
    stitchStatus: 'queued',
    stitchError: null,
    stitchRequestedAt: new Date().toISOString(),
  });
  const fresh = await loadOwnedProject(user.id, id);
  return NextResponse.json({
    project: publicProject(updated || fresh.project, fresh.scenesWithJobs, { detail: true }),
  });
}

async function requireUser() {
  const session = await readSession();
  if (!session) return null;
  return store.getUserById(session.uid);
}
