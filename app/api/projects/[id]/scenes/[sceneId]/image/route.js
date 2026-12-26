import { NextResponse } from 'next/server';
import * as store from '../../../../../../../lib/store.js';
import { readSession } from '../../../../../../../lib/auth.js';
import { imageForViewing } from '../../../../../../../lib/images.js';

// Owner-checked view of a scene's starting image — mirrors the job image
// route: signed-URL redirect for Supabase objects, streamed bytes local.
export async function GET(_req, { params }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id, sceneId } = await params;
  const project = await store.getProject(id);
  if (!project || project.userId !== session.uid) {
    return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
  }
  const scene = await store.getScene(sceneId);
  if (!scene || scene.projectId !== id || !scene.imageUrl) {
    return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
  }
  const view = await imageForViewing(scene.imageUrl);
  if (!view) return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
  if (view.redirect) return NextResponse.redirect(view.redirect);
  return new NextResponse(view.bytes, {
    headers: {
      'Content-Type': view.contentType,
      'Cache-Control': 'private, max-age=300',
    },
  });
}
