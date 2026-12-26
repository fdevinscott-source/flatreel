import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { readSession } from '../../../../lib/auth.js';
import { loadOwnedProject, publicProject } from '../../../../lib/projects.js';
import { deleteProjectOutput } from '../../../../lib/project-files.js';

async function requireUser() {
  const session = await readSession();
  if (!session) return null;
  return store.getUserById(session.uid);
}

export async function GET(_req, { params }) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id } = await params;
  const loaded = await loadOwnedProject(user.id, id);
  if (!loaded) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  return NextResponse.json({
    project: publicProject(loaded.project, loaded.scenesWithJobs, { detail: true }),
  });
}

export async function PATCH(req, { params }) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id } = await params;
  const loaded = await loadOwnedProject(user.id, id);
  if (!loaded) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  const { title } = await req.json().catch(() => ({}));
  const clean = String(title || '').trim();
  if (clean.length < 1 || clean.length > 120) {
    return NextResponse.json(
      { error: 'Give the project a title (1–120 characters).' },
      { status: 400 }
    );
  }
  const updated = await store.updateProject(id, { title: clean });
  const scenesWithJobs = await loadOwnedProject(user.id, id).then((l) => l.scenesWithJobs);
  return NextResponse.json({
    project: publicProject(updated, scenesWithJobs, { detail: true }),
  });
}

export async function DELETE(_req, { params }) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id } = await params;
  const loaded = await loadOwnedProject(user.id, id);
  if (!loaded) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  if (loaded.project.outputRef) {
    await deleteProjectOutput(loaded.project.outputRef).catch(() => {});
  }
  await store.deleteProject(id);
  return NextResponse.json({ ok: true });
}
