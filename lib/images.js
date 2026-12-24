// Image-to-video uploads: validation + storage.
//
// PRIMARY ROUTE (production): Supabase Storage, private bucket "uploads"
// (created by supabase/schema.sql), uploaded server-side with the
// service-role key. The job row stores a reference, never the bytes:
//   image_url = "supabase://uploads/<userId>/<uuid>.<ext>"
// fal fetches the image via a short-lived signed URL minted at render time
// (resolveImageUrlForFal); the dashboard views it via the owner-checked
// /api/jobs/[id]/image route, which mints a fresh signed URL per view.
// Why not data-URIs to fal: only Wan's fal docs explicitly accept a base64
// data URI for image_url (Hailuo/Veo document a URL), and multi-MB data
// URIs in the jobs row would bloat every queue poll. Why not public bucket:
// user uploads stay private; signed URLs expire.
//
// LOCAL/DEMO ROUTE (no Supabase): bytes go to DATA_DIR/uploads on disk and
// image_url = "local://<uuid>.<ext>", served by the same owner-checked
// route. On Vercel that disk is ephemeral, so live (FAL_KEY set) image jobs
// without Supabase are rejected plainly at creation instead of failing
// mysteriously at render time — see app/api/jobs/route.js.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { IMAGE_UPLOAD, supabaseConfigured } from './config.js';
import { DATA_DIR, getSupabaseClient } from './store.js';

export const UPLOADS_BUCKET = 'uploads';

const EXT_BY_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const TYPE_BY_EXT = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// Magic-byte sniffing — the declared Content-Type is never trusted alone.
export function sniffImageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) return 'image/png';
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) return 'image/webp';
  return null;
}

// Returns { ok:true, contentType } or { ok:false, error }.
export function validateImage(buffer, declaredType) {
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: 'That image file is empty.' };
  }
  if (buffer.length > IMAGE_UPLOAD.maxBytes) {
    return {
      ok: false,
      error: `Image is too large — the limit is ${Math.floor(IMAGE_UPLOAD.maxBytes / 1024 / 1024)} MB.`,
    };
  }
  const sniffed = sniffImageType(buffer);
  if (!sniffed || !IMAGE_UPLOAD.types.includes(sniffed)) {
    return { ok: false, error: 'Use a JPEG, PNG, or WebP image.' };
  }
  if (declaredType && declaredType !== sniffed) {
    return { ok: false, error: 'That file is not the image type it claims to be.' };
  }
  return { ok: true, contentType: sniffed };
}

// Stores validated bytes; returns the image_url reference for the job row.
export async function storeImage(userId, buffer, contentType) {
  const ext = EXT_BY_TYPE[contentType];
  const name = `${crypto.randomUUID()}.${ext}`;
  if (supabaseConfigured()) {
    const client = await getSupabaseClient();
    const objectPath = `${userId}/${name}`;
    const { error } = await client.storage
      .from(UPLOADS_BUCKET)
      .upload(objectPath, buffer, { contentType, upsert: false });
    if (error) throw new Error(`Image storage failed: ${error.message}`);
    return `supabase://${UPLOADS_BUCKET}/${objectPath}`;
  }
  const dir = path.join(DATA_DIR, 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), buffer);
  return `local://${name}`;
}

function parseRef(imageUrl) {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('supabase://')) {
    const rest = imageUrl.slice('supabase://'.length);
    const slash = rest.indexOf('/');
    return { kind: 'supabase', bucket: rest.slice(0, slash), objectPath: rest.slice(slash + 1) };
  }
  if (imageUrl.startsWith('local://')) {
    return { kind: 'local', name: imageUrl.slice('local://'.length) };
  }
  return { kind: 'url', url: imageUrl };
}

// A URL fal can fetch right now. Throws plainly when it cannot produce one.
export async function resolveImageUrlForFal(imageUrl) {
  const ref = parseRef(imageUrl);
  if (!ref) throw new Error('Image job has no image reference.');
  if (ref.kind === 'url') return ref.url;
  if (ref.kind === 'supabase') {
    if (!supabaseConfigured()) throw new Error('Image storage is not configured.');
    const client = await getSupabaseClient();
    const { data, error } = await client.storage
      .from(ref.bucket)
      .createSignedUrl(ref.objectPath, 60 * 60); // 1 hour — render window
    if (error || !data?.signedUrl) {
      throw new Error(`Could not sign image URL: ${error?.message || 'unknown error'}`);
    }
    return data.signedUrl;
  }
  // local:// bytes live on this server's disk; fal cannot reach them.
  throw new Error(
    'This image was stored locally (demo storage) and cannot be sent to the ' +
      'generation provider. Configure Supabase Storage for live image renders.'
  );
}

// For the owner-checked view route: either a redirect target (signed URL)
// or local bytes to stream.
export async function imageForViewing(imageUrl) {
  const ref = parseRef(imageUrl);
  if (!ref) return null;
  if (ref.kind === 'url') return { redirect: ref.url };
  if (ref.kind === 'supabase') {
    if (!supabaseConfigured()) return null;
    const client = await getSupabaseClient();
    const { data, error } = await client.storage
      .from(ref.bucket)
      .createSignedUrl(ref.objectPath, 60 * 10);
    if (error || !data?.signedUrl) return null;
    return { redirect: data.signedUrl };
  }
  // local: basename only — never let a reference escape the uploads dir.
  const name = path.basename(ref.name);
  const file = path.join(DATA_DIR, 'uploads', name);
  try {
    const bytes = fs.readFileSync(file);
    const ext = name.split('.').pop();
    return { bytes, contentType: TYPE_BY_EXT[ext] || 'application/octet-stream' };
  } catch {
    return null;
  }
}
