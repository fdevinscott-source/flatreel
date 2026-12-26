// Local proof harness (no Supabase project, no network, $0):
//  1. store.js Supabase row mappers vs supabase/schema.sql columns, field by field
//  2. fal request shaping per model (text + image, 5s + 10s) vs verified params
//  3. image validation (magic bytes, size cap, type mismatch)
//  4. publicJob never leaks storage references
// Run: node scripts/test-mapping.mjs   (exit 1 on any failure)
import fs from 'node:fs';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { profileToUser, rowToJob, jobToRow } from '../lib/store.js';
import { MODELS, getModel, IMAGE_UPLOAD } from '../lib/config.js';
import {
  buildFalInput,
  falEndpointFor,
  falStatusUrl,
  falResultUrl,
  extractFalVideoUrl,
  falStatusFailure,
} from '../lib/fal.js';
import { validateImage, sniffImageType } from '../lib/images.js';
import { publicJob } from '../lib/public-job.js';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ok ${name}`); };

console.log('— schema.sql vs store.js mappers —');
const schema = fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
function tableColumns(table) {
  const m = schema.match(new RegExp(`create table if not exists public\\.${table} \\(([\\s\\S]*?)\\n\\);`));
  assert(m, `${table} table found`);
  const cols = [...m[1].matchAll(/^\s{2}([a-z_]+)\s/gm)].map((x) => x[1]);
  // idempotent add-column statements count too
  for (const a of schema.matchAll(new RegExp(`alter table public\\.${table} add column if not exists ([a-z_]+)`, 'g'))) {
    if (!cols.includes(a[1])) cols.push(a[1]);
  }
  return cols;
}
const profileCols = tableColumns('profiles');
const jobCols = tableColumns('jobs');
console.log('  profiles:', profileCols.join(', '));
console.log('  jobs:    ', jobCols.join(', '));

ok('profileToUser reads only real profiles columns', () => {
  const row = Object.fromEntries(profileCols.map((c) => [c, `v:${c}`]));
  const u = profileToUser(row);
  assert.equal(u.id, 'v:id'); assert.equal(u.email, 'v:email');
  assert.equal(u.stripeCustomerId, 'v:stripe_customer_id');
  assert.equal(u.subscriptionStatus, 'v:subscription_status');
  assert.equal(u.createdAt, 'v:created_at');
});
ok('rowToJob/jobToRow round-trip every jobs column the app writes', () => {
  const job = {
    userId: 'u1', prompt: 'p', modelId: 'wan-25', durationSec: 10,
    status: 'queued', progress: 0, resultUrl: null,
    imageUrl: 'supabase://uploads/u1/x.png', error: null,
    providerRequestId: null, demo: false,
    readyAt: '2026-12-25T00:00:00Z', startedAt: null, finishedAt: null,
  };
  const row = jobToRow(job);
  for (const col of Object.keys(row)) assert(jobCols.includes(col), `jobToRow emits unknown column ${col}`);
  assert.equal(row.image_url, 'supabase://uploads/u1/x.png');
  const back = rowToJob({ id: 'j1', created_at: '2026-12-25T00:00:00Z', ...row });
  for (const [k, v] of Object.entries(job)) assert.deepEqual(back[k], v, `round-trip ${k}`);
});
ok('schema has private uploads bucket + image_url + stripe unique index', () => {
  assert(schema.includes("'uploads'") && schema.includes('false'));
  assert(jobCols.includes('image_url'));
  assert(schema.includes('profiles_stripe_customer_idx'));
  assert(schema.includes('enable row level security'));
});

console.log('— fal request shaping (verified 2026-12-24) —');
const img = 'https://example.supabase.co/storage/v1/object/sign/uploads/u/x.png?token=t';
ok('endpoints: all three models have text + image routes', () => {
  for (const m of MODELS) {
    assert(m.falEndpoint && m.falImageEndpoint && m.supportsImage, m.id);
    assert.equal(falEndpointFor(m, {}), m.falEndpoint);
    assert.equal(falEndpointFor(m, { imageUrl: 'supabase://uploads/u/x.png' }), m.falImageEndpoint);
  }
  assert.equal(getModel('veo-31-lite').falEndpoint, 'fal-ai/veo3.1/lite'); // no /text-to-video suffix
});
ok('Hailuo: duration string enum 6/10, no aspect/resolution', () => {
  const m = getModel('minimax-hailuo-23');
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5 }),
    { prompt: 'p', duration: '6' });
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 10, imageUrl: 'x' }, img),
    { prompt: 'p', duration: '10', image_url: img });
});
ok('Wan: duration 5/10 + resolution 720p always (fal default is 1080p)', () => {
  const m = getModel('wan-25');
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5 }),
    { prompt: 'p', duration: '5', resolution: '720p', aspect_ratio: '16:9' });
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 10, imageUrl: 'x' }, img),
    { prompt: 'p', duration: '10', resolution: '720p', image_url: img });
});
ok('Veo Lite: duration 6s/8s, 720p, silent lane', () => {
  const m = getModel('veo-31-lite');
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5 }),
    { prompt: 'p', duration: '6s', resolution: '720p', generate_audio: false, aspect_ratio: '16:9' });
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 10, imageUrl: 'x' }, img),
    { prompt: 'p', duration: '8s', resolution: '720p', generate_audio: false, image_url: img });
});
ok('image job without a fetchable URL throws, never fakes it', () => {
  assert.throws(() => buildFalInput(getModel('wan-25'), { prompt: 'p', durationSec: 5, imageUrl: 'x' }, null));
});
ok('queue URLs rebuild from endpoint + stored request_id (stuck-job recovery)', () => {
  const ep = getModel('minimax-hailuo-23').falEndpoint;
  assert.equal(
    falStatusUrl(ep, 'req-123'),
    'https://queue.fal.run/fal-ai/minimax/hailuo-2.3/standard/text-to-video/requests/req-123/status'
  );
  assert.equal(
    falResultUrl(ep, 'req-123'),
    'https://queue.fal.run/fal-ai/minimax/hailuo-2.3/standard/text-to-video/requests/req-123'
  );
});
ok('result video URL extracted from every known fal body shape', () => {
  assert.equal(extractFalVideoUrl({ video: { url: 'a' } }), 'a');
  assert.equal(extractFalVideoUrl({ video_url: 'b' }), 'b');
  assert.equal(extractFalVideoUrl({ output: { video: { url: 'c' } } }), 'c');
  assert.equal(extractFalVideoUrl({}), null);
  assert.equal(extractFalVideoUrl(null), null);
});
ok('status failure parsing: COMPLETED can still mean failed', () => {
  assert.equal(falStatusFailure({ status: 'IN_PROGRESS' }), null);
  assert.equal(falStatusFailure({ status: 'COMPLETED' }), null);
  assert.match(
    falStatusFailure({ status: 'COMPLETED', error: 'bad prompt', error_type: 'validation_error' }),
    /validation_error.*bad prompt/
  );
  assert.match(falStatusFailure({ status: 'ERROR' }), /failed render/);
  assert.match(falStatusFailure({ status: 'FAILED' }), /failed render/);
});

console.log('— image validation —');
const png = Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), Buffer.alloc(64)]);
const jpg = Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0]), Buffer.alloc(64)]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(32)]);
const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(64)]);
ok('sniffs jpeg/png/webp, rejects gif + text', () => {
  assert.equal(sniffImageType(png), 'image/png');
  assert.equal(sniffImageType(jpg), 'image/jpeg');
  assert.equal(sniffImageType(webp), 'image/webp');
  assert.equal(sniffImageType(gif), null);
  assert.equal(validateImage(gif, 'image/gif').ok, false);
  assert.equal(validateImage(Buffer.from('not an image at all........'), 'image/png').ok, false);
});
ok('declared-type mismatch and oversize rejected; good png passes', () => {
  assert.equal(validateImage(png, 'image/jpeg').ok, false);
  const big = Buffer.concat([png, Buffer.alloc(IMAGE_UPLOAD.maxBytes)]);
  assert.equal(validateImage(big, 'image/png').ok, false);
  assert.deepEqual(validateImage(png, 'image/png'), { ok: true, contentType: 'image/png' });
  assert.equal(validateImage(Buffer.alloc(0), 'image/png').ok, false);
});

console.log('— publicJob privacy —');
ok('storage reference never reaches the client', () => {
  const pub = publicJob({ id: 'j9', imageUrl: 'supabase://uploads/u/secret.png', prompt: 'p' });
  assert.equal(pub.imageUrl, '/api/jobs/j9/image');
  assert.equal(pub.hasImage, true);
  assert(!JSON.stringify(pub).includes('secret'));
  assert.equal(publicJob({ id: 'j9', imageUrl: null }).hasImage, false);
});

console.log('— queue behavior (subprocess: local store, demo mode) —');
ok('queue proofs pass: concurrency cap 2 + stuck-job sweep', () => {
  const res = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./test-queue.mjs', import.meta.url))],
    { encoding: 'utf8' }
  );
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.status !== 0 && res.stderr) process.stderr.write(res.stderr);
  assert.equal(res.status, 0, 'scripts/test-queue.mjs failed');
});

console.log('— stuck-job recovery (subprocess: local store, mocked fal) —');
ok('recovery proofs pass: provider status settles dead-poller jobs', () => {
  const res = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./test-recovery.mjs', import.meta.url))],
    { encoding: 'utf8' }
  );
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.status !== 0 && res.stderr) process.stderr.write(res.stderr);
  assert.equal(res.status, 0, 'scripts/test-recovery.mjs failed');
});

console.log('— atomic job claim (subprocess: local store) —');
ok('claim proofs pass: exactly one owner per job', () => {
  const res = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./test-claim.mjs', import.meta.url))],
    { encoding: 'utf8' }
  );
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.status !== 0 && res.stderr) process.stderr.write(res.stderr);
  assert.equal(res.status, 0, 'scripts/test-claim.mjs failed');
});

console.log('— server worker (subprocess: local store, mocked fal) —');
ok('worker proofs pass: claim → run → complete, no double-submit', () => {
  const res = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./test-worker.mjs', import.meta.url))],
    { encoding: 'utf8' }
  );
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.status !== 0 && res.stderr) process.stderr.write(res.stderr);
  assert.equal(res.status, 0, 'scripts/test-worker.mjs failed');
});

console.log(`\nALL ${n} CHECKS PASSED`);
