import { NextResponse } from 'next/server';
import * as store from '../../../../lib/store.js';
import { readSession } from '../../../../lib/auth.js';
import { publicJob } from '../../../../lib/public-job.js';

export async function GET(_req, { params }) {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: 'Not logged in.' }, { status: 401 });
  const { id } = await params;
  const job = await store.getJob(id);
  if (!job || job.userId !== session.uid) {
    return NextResponse.json({ error: 'Job not found.' }, { status: 404 });
  }
  return NextResponse.json({ job: publicJob(job) });
}
