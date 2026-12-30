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
import { profileToUser, rowToJob, jobToRow, rowToProject, projectToRow, rowToScene, sceneToRow } from '../lib/store.js';
import { MODELS, getModel, IMAGE_UPLOAD, PRICE_USD, ANNUAL_PRICE_USD } from '../lib/config.js';
import { checkoutPlanFor } from '../lib/billing.js';
import {
  buildFalInput,
  promptRequestsSpeech,
  falEndpointFor,
  falStatusUrl,
  falResultUrl,
  extractFalVideoUrl,
  falStatusFailure,
  falResultFailure,
  falErrorBodyFailure,
  falFailureKind,
  falErrorBodyKind,
} from '../lib/fal.js';
import { validateImage, sniffImageType } from '../lib/images.js';
import { publicJob } from '../lib/public-job.js';
import { checkPrompt } from '../lib/moderation.js';
import { wanFallbackEligible } from '../lib/queue.js';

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
    userId: 'u1', prompt: 'p', modelId: 'wan-25', durationSec: 10, aspectRatio: '9:16',
    status: 'queued', progress: 0, resultUrl: null,
    imageUrl: 'supabase://uploads/u1/x.png', error: null,
    providerRequestId: null, projectSceneId: 'scene-1', demo: false,
    readyAt: '2026-12-25T00:00:00Z', startedAt: null, finishedAt: null,
  };
  const row = jobToRow(job);
  for (const col of Object.keys(row)) assert(jobCols.includes(col), `jobToRow emits unknown column ${col}`);
  assert.equal(row.image_url, 'supabase://uploads/u1/x.png');
  assert.equal(row.aspect_ratio, '9:16');
  assert.equal(row.project_scene_id, 'scene-1');
  const back = rowToJob({ id: 'j1', created_at: '2026-12-25T00:00:00Z', ...row });
  for (const [k, v] of Object.entries(job)) assert.deepEqual(back[k], v, `round-trip ${k}`);
});
ok('jobToRow omits aspect_ratio when unset (pre-migration inserts stay valid)', () => {
  assert(jobCols.includes('aspect_ratio'), 'schema.sql carries the aspect_ratio column');
  assert(!('aspect_ratio' in jobToRow({ userId: 'u1', aspectRatio: null })));
  assert(!('aspect_ratio' in jobToRow({ userId: 'u1' })));
  assert.equal(rowToJob({ aspect_ratio: undefined }).aspectRatio, null);
});
ok('schema has private uploads bucket + image_url + stripe unique index', () => {
  assert(schema.includes("'uploads'") && schema.includes('false'));
  assert(jobCols.includes('image_url'));
  assert(jobCols.includes('project_scene_id'));
  assert(schema.includes('profiles_stripe_customer_idx'));
  assert(schema.includes('enable row level security'));
});

console.log('— billing: checkout plan specs —');
ok('checkout plans: monthly $49/mo and annual $468/yr, inline price_data specs', () => {
  const monthly = checkoutPlanFor('monthly');
  assert.equal(monthly.amountCents, PRICE_USD * 100);
  assert.equal(monthly.interval, 'month');
  const annual = checkoutPlanFor('annual');
  assert.equal(annual.amountCents, ANNUAL_PRICE_USD * 100);
  assert.equal(annual.amountCents, 46800);
  assert.equal(annual.interval, 'year');
  assert.equal(annual.id, 'annual');
});
ok('checkout plans: unknown plan names resolve to null (route refuses them)', () => {
  assert.equal(checkoutPlanFor('weekly'), null);
  assert.equal(checkoutPlanFor(''), null);
  assert.equal(checkoutPlanFor(undefined), null);
  assert.equal(checkoutPlanFor(null), null);
});

console.log('— scenes: schema.sql + scenes-migration.sql vs store.js mappers —');
const migration = fs.readFileSync(new URL('../supabase/scenes-migration.sql', import.meta.url), 'utf8');
function tableColumnsIn(text, table) {
  const m = text.match(new RegExp(`create table if not exists public\\.${table} \\(([\\s\\S]*?)\\n\\);`));
  assert(m, `${table} table found`);
  return [...m[1].matchAll(/^\s{2}([a-z_]+)\s/gm)]
    .map((x) => x[1])
    .filter((c) => !['unique', 'primary', 'constraint', 'foreign', 'check'].includes(c));
}
const projectCols = tableColumnsIn(schema, 'projects');
const sceneCols = tableColumnsIn(schema, 'project_scenes');
console.log('  projects:      ', projectCols.join(', '));
console.log('  project_scenes:', sceneCols.join(', '));
ok('schema.sql and scenes-migration.sql define identical projects/project_scenes', () => {
  assert.deepEqual(tableColumnsIn(migration, 'projects'), projectCols);
  assert.deepEqual(tableColumnsIn(migration, 'project_scenes'), sceneCols);
  assert(migration.includes("'projects'"), 'migration creates the projects bucket');
  assert(migration.includes('enable row level security'));
});
ok('rowToProject/projectToRow round-trip every projects column the app writes', () => {
  const project = {
    userId: 'u1', title: 'My film', stitchStatus: 'done', stitchError: null,
    outputRef: 'supabase://projects/u1/p1.mp4', outputDurationSec: 12.5,
    outputBytes: 12345, stitchRequestedAt: '2026-12-26T00:00:00Z',
    stitchedAt: '2026-12-26T00:01:00Z', outputExpiresAt: '2027-01-25T00:01:00Z',
  };
  const row = projectToRow(project);
  for (const col of Object.keys(row)) assert(projectCols.includes(col), `projectToRow emits unknown column ${col}`);
  // Postgres returns numeric/bigint as strings; the mapper must hand back numbers.
  const back = rowToProject({
    id: 'p1', created_at: '2026-12-26T00:00:00Z',
    ...row, output_duration_sec: '12.5', output_bytes: '12345',
  });
  for (const [k, v] of Object.entries(project)) assert.deepEqual(back[k], v, `round-trip ${k}`);
});
ok('rowToScene/sceneToRow round-trip every project_scenes column the app writes', () => {
  const scene = {
    projectId: 'p1', position: 2, prompt: 'a scene', modelId: 'wan-25',
    durationSec: 10, imageUrl: 'supabase://uploads/u1/x.png', headTrimMs: 500,
    currentJobId: 'j7',
  };
  const row = sceneToRow(scene);
  for (const col of Object.keys(row)) assert(sceneCols.includes(col), `sceneToRow emits unknown column ${col}`);
  const back = rowToScene({ id: 's1', created_at: '2026-12-26T00:00:00Z', ...row });
  for (const [k, v] of Object.entries(scene)) assert.deepEqual(back[k], v, `round-trip ${k}`);
});
ok('schema has private projects bucket for stitched outputs', () => {
  assert(schema.includes("'projects'"));
  assert(schema.includes('video/mp4'));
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
ok('Hailuo: duration string enum 6/10, no aspect/resolution (endpoint has none)', () => {
  const m = getModel('minimax-hailuo-23');
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5 }),
    { prompt: 'p', duration: '6' });
  // A vertical pick cannot be honored — no aspect key is ever sent.
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5, aspectRatio: '9:16' }),
    { prompt: 'p', duration: '6' });
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 10, imageUrl: 'x' }, img),
    { prompt: 'p', duration: '10', image_url: img });
});
ok('Wan: duration 5/10 + resolution 720p always (fal default is 1080p)', () => {
  const m = getModel('wan-25');
  // No stored aspect → the lane default, 9:16 vertical (since 2026-12-29).
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5 }),
    { prompt: 'p', duration: '5', resolution: '720p', aspect_ratio: '9:16' });
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5, aspectRatio: '16:9' }),
    { prompt: 'p', duration: '5', resolution: '720p', aspect_ratio: '16:9' });
  // An out-of-lane value falls back to the default, never reaches fal.
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5, aspectRatio: '1:1' }),
    { prompt: 'p', duration: '5', resolution: '720p', aspect_ratio: '9:16' });
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 10, imageUrl: 'x' }, img),
    { prompt: 'p', duration: '10', resolution: '720p', image_url: img });
});
ok('Veo Lite: duration 6s/8s, 720p, silent for a plain prompt', () => {
  const m = getModel('veo-31-lite');
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5 }),
    { prompt: 'p', duration: '6s', resolution: '720p', generate_audio: false, aspect_ratio: '9:16' });
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 5, aspectRatio: '16:9' }),
    { prompt: 'p', duration: '6s', resolution: '720p', generate_audio: false, aspect_ratio: '16:9' });
  assert.deepEqual(buildFalInput(m, { prompt: 'p', durationSec: 10, imageUrl: 'x' }, img),
    { prompt: 'p', duration: '8s', resolution: '720p', generate_audio: false, image_url: img });
});
ok('Veo Lite: audio ON only when the prompt asks for speech', () => {
  const m = getModel('veo-31-lite');
  // quoted dialogue (straight and curly) → speech
  assert.equal(buildFalInput(m, { prompt: 'She looks up and says: "FlatReel got me working!"', durationSec: 10 }).generate_audio, true);
  assert.equal(buildFalInput(m, { prompt: 'She says, amazed: “It actually worked.”', durationSec: 5 }).generate_audio, true);
  assert.equal(buildFalInput(m, { prompt: 'A sign reads ‘open all night’ over the diner', durationSec: 5 }).generate_audio, true);
  // speech cue introducing single-quoted dialogue → speech
  assert.equal(buildFalInput(m, { prompt: "She whispers: 'forty-nine dollars a month'", durationSec: 5 }).generate_audio, true);
  assert.equal(buildFalInput(m, { prompt: "She looks up from the laptop, laughing, and she says, amazed and amused: 'I'm at the beach'", durationSec: 10, imageUrl: 'x' }, img).generate_audio, true);
  // no dialogue → stays on the silent $0.03/s lane
  assert.equal(buildFalInput(m, { prompt: 'A quiet beach at sunset, waves rolling in', durationSec: 10 }).generate_audio, false);
  assert.equal(buildFalInput(m, { prompt: "Don't stop believing — a neon sign over a highway diner, it's raining", durationSec: 10 }).generate_audio, false);
  assert.equal(buildFalInput(m, { prompt: 'He says nothing at all, just keeps driving', durationSec: 5 }).generate_audio, false);
  // the detector itself, directly
  assert.equal(promptRequestsSpeech(''), false);
  assert.equal(promptRequestsSpeech(null), false);
  assert.equal(promptRequestsSpeech('a man calls out "hey, over here"'), true);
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
ok('result failure parsing: real fal 422 bodies become plain English (measured 2026-12-30)', () => {
  // Veo model_moderated: status said COMPLETED, result refused delivery.
  const moderated = falResultFailure({
    detail: [{
      loc: ['body'],
      msg: 'The content could not be processed because it contained material flagged by a content checker.',
      type: 'content_policy_violation',
      url: 'https://docs.fal.ai/errors#content_policy_violation',
      input: '',
      categories: ['model_moderated'],
    }],
  });
  assert.match(moderated, /content checker rejected the finished render/);
  assert.match(moderated, /Wan 2\.5/);
  // Wan input rejection names the fields and the category; the echoed
  // input (prompt text, signed image URL) is never carried through.
  const inputFlag = falResultFailure({
    detail: [
      { loc: ['body', 'prompt'], msg: 'flagged', type: 'content_policy_violation', input: 'SECRET PROMPT TEXT', categories: ['sexual'] },
      { loc: ['body', 'image_url'], msg: 'flagged', type: 'content_policy_violation', input: 'https://example.invalid/x.webp?token=SECRET', categories: ['sexual'] },
    ],
  });
  assert.match(inputFlag, /flagged your prompt and your starting image/);
  assert.match(inputFlag, /sexual/);
  assert.ok(!inputFlag.includes('SECRET'), 'echoed fal input must never be persisted');
  // Veo no_media_generated.
  assert.match(
    falResultFailure({ detail: [{ loc: ['body'], msg: 'long fal explanation', type: 'no_media_generated' }] }),
    /could not generate a video/
  );
  // Unknown types keep fal's own msg; non-error bodies parse to null.
  assert.match(
    falResultFailure({ detail: [{ loc: ['body'], msg: 'boom', type: 'some_new_error' }] }),
    /some_new_error.*boom/
  );
  assert.equal(falResultFailure({ video: { url: 'x' } }), null);
  assert.equal(falResultFailure(null), null);
  assert.equal(falErrorBodyFailure('{"detail":[]}'), null);
  assert.equal(falErrorBodyFailure('<html>502</html>'), null);
  assert.match(falErrorBodyFailure('{"detail":[{"loc":["body"],"msg":"m","type":"no_media_generated"}]}'), /could not generate/);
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

console.log('— scenes (subprocess: local store, demo mode, real ffmpeg) —');
ok('scenes proofs pass: caps, roll-up, fan-out fair-use, demo stitch, ffmpeg stitch', () => {
  const res = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./test-scenes.mjs', import.meta.url))],
    { encoding: 'utf8' }
  );
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.status !== 0 && res.stderr) process.stderr.write(res.stderr);
  assert.equal(res.status, 0, 'scripts/test-scenes.mjs failed');
});

console.log('— billing portal (subprocess: mock Stripe) —');
ok('billing portal proofs pass: signed-out / no-customer / with-customer / refusal, cancel at period end', () => {
  const res = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./test-billing-portal.mjs', import.meta.url))],
    { encoding: 'utf8' }
  );
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.status !== 0 && res.stderr) process.stderr.write(res.stderr);
  assert.equal(res.status, 0, 'scripts/test-billing-portal.mjs failed');
});

console.log('— content policy (2026-12-30): hard-set moderation, failure kinds, Wan fallback gate, Terms line —');
ok('moderation blocks every hard-protection term', () => {
  const hard = [
    'deepfake', 'child porn', 'csam', 'underage', 'minor girl', 'minor boy',
    'non-consensual', 'nonconsensual', 'revenge porn',
  ];
  for (const term of hard) {
    assert.equal(checkPrompt(`a video about ${term} things`).ok, false, `must block: ${term}`);
  }
});
ok('moderation blocks every name on the real-people list', () => {
  const people = [
    'joe biden', 'donald trump', 'barack obama', 'elon musk', 'taylor swift',
    'beyonce', 'beyoncé', 'kim kardashian', 'tom cruise', 'the president',
  ];
  for (const name of people) {
    assert.equal(checkPrompt(`a clip of ${name} dancing`).ok, false, `must block: ${name}`);
  }
});
ok('moderation adds NO nudity/porn/swimwear blocklist of its own (the Terms + provider checkers carry that line)', () => {
  assert.equal(checkPrompt('a woman in a bikini walks along the beach at sunset').ok, true);
  assert.equal(checkPrompt('a surfer in a thong swimsuit rides a wave').ok, true);
  assert.equal(checkPrompt('a shirtless man flexes in a gym, saying "FlatReel is for real"').ok, true);
  assert.equal(checkPrompt('a lighthouse keeper watches the storm roll in').ok, true);
});
ok('failure kinds classify the real fal body shapes', () => {
  assert.equal(
    falFailureKind({ detail: [{ loc: ['body'], msg: 'm', type: 'content_policy_violation', categories: ['model_moderated'] }] }),
    'model_moderated'
  );
  assert.equal(
    falFailureKind({ detail: [{ loc: ['body', 'prompt'], msg: 'm', type: 'content_policy_violation', categories: ['sexual'] }] }),
    'input_flagged'
  );
  assert.equal(
    falFailureKind({ detail: [{ loc: ['body', 'image_url'], msg: 'm', type: 'content_policy_violation', categories: ['sexual'] }] }),
    'input_flagged'
  );
  assert.equal(
    falFailureKind({ detail: [{ loc: ['body'], msg: 'm', type: 'no_media_generated' }] }),
    'no_media_generated'
  );
  assert.equal(falFailureKind({ video: { url: 'x' } }), null);
  assert.equal(falFailureKind(null), null);
  assert.equal(
    falErrorBodyKind('{"detail":[{"loc":["body"],"msg":"m","type":"content_policy_violation","categories":["model_moderated"]}]}'),
    'model_moderated'
  );
  assert.equal(falErrorBodyKind('<html>502</html>'), null);
  assert.equal(falErrorBodyKind(''), null);
});
ok('Wan fallback gate: model_moderated Veo only — one retry, never a loop, never on other classes', () => {
  const err = (falKind) => Object.assign(new Error('x'), { falKind });
  assert.equal(wanFallbackEligible({ modelId: 'veo-31-lite' }, err('model_moderated')), true);
  // Never on input-flagged, no_media_generated, generic, or unclassified failures.
  assert.equal(wanFallbackEligible({ modelId: 'veo-31-lite' }, err('input_flagged')), false);
  assert.equal(wanFallbackEligible({ modelId: 'veo-31-lite' }, err('no_media_generated')), false);
  assert.equal(wanFallbackEligible({ modelId: 'veo-31-lite' }, err('provider_error')), false);
  assert.equal(wanFallbackEligible({ modelId: 'veo-31-lite' }, new Error('plain')), false);
  // Cap at one by construction: the retry is a Wan job, and Wan (or any
  // non-Veo) jobs are never eligible — a fallback can never fall back.
  assert.equal(wanFallbackEligible({ modelId: 'wan-25' }, err('model_moderated')), false);
  assert.equal(wanFallbackEligible({ modelId: 'minimax-hailuo-23' }, err('model_moderated')), false);
});
ok('Terms page states the content line plainly', () => {
  const terms = fs.readFileSync(new URL('../app/terms/page.js', import.meta.url), 'utf8');
  assert.match(terms, /does not allow nudity or pornography/);
  assert.match(terms, /Everything else is\s+permitted/);
  assert.match(terms, /deepfakes or faked\s+likenesses of real\s+people/);
  assert.match(terms, /Swimsuits and bikinis are\s+allowed/);
  assert.match(terms, /Nudity or pornography\./);
});

console.log(`\nALL ${n} CHECKS PASSED`);
