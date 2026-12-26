// Stitched project outputs: storage + delivery, mirroring lib/images.js.
//
// PRIMARY ROUTE (production): Supabase Storage, private bucket "projects"
// (created by supabase/schema.sql / scenes-migration.sql), written by the
// server worker with the service-role key. The project row stores a
// reference, never the bytes:
//   output_ref = "supabase://projects/<userId>/<projectId>.mp4"
// The owner downloads through /api/projects/[id]/output, which mints a
// short-lived signed URL per request — same pattern as job images.
//
// LOCAL ROUTE (no Supabase): bytes under DATA_DIR/project-outputs and
// output_ref = "local-output://<userId>/<projectId>.mp4", streamed by the
// same owner-checked route. Used by local dev and the test suite only —
// the production worker always runs with Supabase configured.
//
// DEMO: demo-mode stitches never touch storage; lib/projects.js's stitch
// path (worker/stitch.js) marks the project done with output_ref
// "demo://placeholder" and this module is never called for it. The output
// route redirects that ref to the labeled demo clip.

import fs from 'node:fs';
import path from 'node:path';
import { supabaseConfigured } from './config.js';
import { DATA_DIR, getSupabaseClient } from './store.js';

export const PROJECTS_BUCKET = 'projects';

export function projectOutputRef(userId, projectId) {
  return supabaseConfigured()
    ? `supabase://${PROJECTS_BUCKET}/${userId}/${projectId}.mp4`
    : `local-output://${userId}/${projectId}.mp4`;
}

export function parseProjectRef(ref) {
  if (!ref) return null;
  if (ref.startsWith('supabase://')) {
    const rest = ref.slice('supabase://'.length);
    const slash = rest.indexOf('/');
    return { kind: 'supabase', bucket: rest.slice(0, slash), objectPath: rest.slice(slash + 1) };
  }
  if (ref.startsWith('local-output://')) {
    return { kind: 'local', name: ref.slice('local-output://'.length) };
  }
  if (ref.startsWith('demo://')) return { kind: 'demo' };
  return null;
}

function localOutputPath(name) {
  // basename-join every segment — a reference must never escape the dir.
  const parts = String(name).split('/').map((p) => path.basename(p));
  return path.join(DATA_DIR, 'project-outputs', ...parts);
}

export async function uploadProjectOutput(ref, buffer) {
  const parsed = parseProjectRef(ref);
  if (!parsed) throw new Error('Bad project output reference.');
  if (parsed.kind === 'supabase') {
    const client = await getSupabaseClient();
    const { error } = await client.storage
      .from(parsed.bucket)
      .upload(parsed.objectPath, buffer, { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(`Output storage failed: ${error.message}`);
    return;
  }
  if (parsed.kind === 'local') {
    const file = localOutputPath(parsed.name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buffer);
    return;
  }
  throw new Error('Demo outputs are placeholders and are never uploaded.');
}

// For the owner-checked output route: a redirect target (signed URL) or
// local bytes to stream. Mirrors imageForViewing in lib/images.js.
export async function projectOutputForViewing(ref) {
  const parsed = parseProjectRef(ref);
  if (!parsed) return null;
  if (parsed.kind === 'demo') return { redirect: '/api/demo-clip' };
  if (parsed.kind === 'supabase') {
    if (!supabaseConfigured()) return null;
    const client = await getSupabaseClient();
    const { data, error } = await client.storage
      .from(parsed.bucket)
      .createSignedUrl(parsed.objectPath, 60 * 10);
    if (error || !data?.signedUrl) return null;
    return { redirect: data.signedUrl };
  }
  try {
    const bytes = fs.readFileSync(localOutputPath(parsed.name));
    return { bytes, contentType: 'video/mp4' };
  } catch {
    return null;
  }
}

export async function deleteProjectOutput(ref) {
  const parsed = parseProjectRef(ref);
  if (!parsed || parsed.kind === 'demo') return;
  if (parsed.kind === 'supabase') {
    if (!supabaseConfigured()) return;
    const client = await getSupabaseClient();
    await client.storage.from(parsed.bucket).remove([parsed.objectPath]);
    return;
  }
  try {
    fs.unlinkSync(localOutputPath(parsed.name));
  } catch {
    // already gone — deletion is best-effort by design
  }
}
