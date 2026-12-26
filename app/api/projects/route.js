import { NextResponse } from 'next/server';
import * as store from '../../../lib/store.js';
import { readSession } from '../../../lib/auth.js';
import { loadProjectScenes, publicProject } from '../../../lib/projects.js';

async function requireUser() {
  const session = await readSession();
  if (!session) return null;
  return store.getUserById(session.uid);
}

export async function GET() {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  try {
    const projects = await store.listProjectsByUser(user.id);
    const out = [];
    for (const project of projects) {
      const scenesWithJobs = await loadProjectScenes(project.id);
      out.push(publicProject(project, scenesWithJobs));
    }
    return NextResponse.json({ projects: out });
  } catch (err) {
    console.error('[projects] list failed', err);
    return NextResponse.json(
      { error: 'Projects are not available yet.' },
      { status: 503 }
    );
  }
}

export async function POST(req) {
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { title } = await req.json().catch(() => ({}));
  const clean = String(title || '').trim();
  if (clean.length < 1 || clean.length > 120) {
    return NextResponse.json(
      { error: 'Give the project a title (1–120 characters).' },
      { status: 400 }
    );
  }
  try {
    const project = await store.createProject({ userId: user.id, title: clean });
    return NextResponse.json(
      { project: publicProject(project, []) },
      { status: 201 }
    );
  } catch (err) {
    console.error('[projects] create failed', err);
    return NextResponse.json(
      { error: 'Projects are not available yet.' },
      { status: 503 }
    );
  }
}
