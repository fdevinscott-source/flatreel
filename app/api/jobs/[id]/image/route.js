import { NextResponse } from 'next/server';
import * as store from '../../../../../lib/store.js';
import { readSession } from '../../../../../lib/auth.js';
import { imageForViewing } from '../../../../../lib/images.js';

// Owner-checked view of a job's first-frame image. Supabase objects redirect
// to a fresh short-lived signed URL; local demo bytes stream directly.
export async function GET(_req, { params }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id } = await params;
  const job = await store.getJob(id);
  if (!job || job.userId !== session.uid || !job.imageUrl) {
    return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
  }
  const view = await imageForViewing(job.imageUrl);
  if (!view) return NextResponse.json({ error: 'Image not found.' }, { status: 404 });
  if (view.redirect) return NextResponse.redirect(view.redirect);
  return new NextResponse(view.bytes, {
    headers: {
      'Content-Type': view.contentType,
      'Cache-Control': 'private, max-age=300',
    },
  });
}
