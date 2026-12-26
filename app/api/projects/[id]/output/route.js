import { NextResponse } from 'next/server';
import * as store from '../../../../../lib/store.js';
import { readSession } from '../../../../../lib/auth.js';
import { projectOutputForViewing } from '../../../../../lib/project-files.js';

// Owner-checked download of a stitched film. Supabase objects redirect to
// a fresh short-lived signed URL; local outputs stream directly. Expired
// outputs (past the printed 30-day retention) answer 410 — the scenes
// and their clips remain, and a re-stitch is one click.
export async function GET(req, { params }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id } = await params;
  const project = await store.getProject(id);
  if (!project || project.userId !== session.uid || !project.outputRef) {
    return NextResponse.json({ error: 'Stitched film not found.' }, { status: 404 });
  }
  if (project.outputExpiresAt && new Date(project.outputExpiresAt).getTime() < Date.now()) {
    return NextResponse.json(
      { error: 'That stitched film has expired — stitch the project again to rebuild it.' },
      { status: 410 }
    );
  }
  const view = await projectOutputForViewing(project.outputRef);
  if (!view) return NextResponse.json({ error: 'Stitched film not found.' }, { status: 404 });
  // Redirect targets may be relative (the demo placeholder) — resolve
  // against this request; signed URLs pass through untouched.
  if (view.redirect) return NextResponse.redirect(new URL(view.redirect, req.url));
  return new NextResponse(view.bytes, {
    headers: {
      'Content-Type': view.contentType,
      'Content-Disposition': 'attachment; filename="flatreel-project.mp4"',
      'Cache-Control': 'private, max-age=300',
    },
  });
}
