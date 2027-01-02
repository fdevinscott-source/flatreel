// Data layer with two backends:
//  • Supabase (when NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set)
//    — auth handled by Supabase Auth; profiles/jobs tables (see supabase/schema.sql)
//  • Local JSON file (zero-config default for demo/dev)
//    — passwords hashed with scrypt; storage is ephemeral on serverless hosts
//      (uses /tmp on Vercel), which is exactly why Supabase is a launch gate.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { supabaseConfigured } from './config.js';

// ─── Local JSON backend ─────────────────────────────────────────────────────

export const DATA_DIR =
  process.env.DATA_DIR ||
  (process.env.VERCEL ? '/tmp/flatreel-data' : path.join(process.cwd(), '.data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');

function loadDb() {
  try {
    const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    // Older db.json files predate projects/scenes — default the arrays or
    // the first project read crashes on a missing key.
    if (!Array.isArray(db.users)) db.users = [];
    if (!Array.isArray(db.jobs)) db.jobs = [];
    if (!Array.isArray(db.projects)) db.projects = [];
    if (!Array.isArray(db.scenes)) db.scenes = [];
    return db;
  } catch {
    return { users: [], jobs: [], projects: [], scenes: [] };
  }
}

function saveDb(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

// ─── Supabase backend ───────────────────────────────────────────────────────

let _sb = null;
// Shared service-role client (bypasses RLS). NEVER call auth.signInWithPassword
// on this client: it would attach the user's session token and later queries
// would run as that user under RLS (no policies = denied). verifyUser uses a
// throwaway client for sign-in; everything else uses this one.
export async function getSupabaseClient() { return sb(); }
async function sb() {
  if (!_sb) {
    const { createClient } = await import('@supabase/supabase-js');
    _sb = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } }
    );
  }
  return _sb;
}

export const profileToUser = (p) => ({
  id: p.id,
  email: p.email,
  stripeCustomerId: p.stripe_customer_id || null,
  subscriptionStatus: p.subscription_status || 'none',
  planTier: p.plan_tier || 'pro',
  createdAt: p.created_at,
});

export const rowToJob = (r) => ({
  id: r.id,
  userId: r.user_id,
  prompt: r.prompt,
  modelId: r.model_id,
  durationSec: r.duration_sec,
  aspectRatio: r.aspect_ratio || null,
  status: r.status,
  progress: r.progress,
  resultUrl: r.result_url || null,
  imageUrl: r.image_url || null,
  error: r.error || null,
  providerRequestId: r.provider_request_id || null,
  projectSceneId: r.project_scene_id || null,
  demo: !!r.demo,
  readyAt: r.ready_at,
  createdAt: r.created_at,
  startedAt: r.started_at || null,
  finishedAt: r.finished_at || null,
});

export const jobToRow = (j) => ({
  ...(j.userId !== undefined && { user_id: j.userId }),
  ...(j.prompt !== undefined && { prompt: j.prompt }),
  ...(j.modelId !== undefined && { model_id: j.modelId }),
  ...(j.durationSec !== undefined && { duration_sec: j.durationSec }),
  // Emitted only when set, same pattern as project_scene_id below: until
  // supabase/aspect-migration.sql adds the column to the live jobs table,
  // an insert naming it would be rejected — and createJob additionally
  // retries without it (see there), so a job is never lost to the gap.
  ...(j.aspectRatio ? { aspect_ratio: j.aspectRatio } : {}),
  ...(j.status !== undefined && { status: j.status }),
  ...(j.progress !== undefined && { progress: j.progress }),
  ...(j.resultUrl !== undefined && { result_url: j.resultUrl }),
  ...(j.imageUrl !== undefined && { image_url: j.imageUrl }),
  ...(j.error !== undefined && { error: j.error }),
  ...(j.providerRequestId !== undefined && { provider_request_id: j.providerRequestId }),
  // Emitted only when set: until the Scenes migration adds the column to
  // the live jobs table, an insert naming it would be rejected — a null
  // here must never break ordinary job creation (existing render path).
  ...(j.projectSceneId ? { project_scene_id: j.projectSceneId } : {}),
  ...(j.demo !== undefined && { demo: j.demo }),
  ...(j.readyAt !== undefined && { ready_at: j.readyAt }),
  ...(j.startedAt !== undefined && { started_at: j.startedAt }),
  ...(j.finishedAt !== undefined && { finished_at: j.finishedAt }),
});

// ─── Users ──────────────────────────────────────────────────────────────────

export async function createUser(email, password, marketingOptIn = false) {
  email = String(email).toLowerCase().trim();
  if (supabaseConfigured()) {
    const client = await sb();
    const { data, error } = await client.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      // Enodare Wear marketing opt-in lives in Auth user_metadata so it needs
      // no live DB migration; profiles.marketing_opt_in (schema.sql) is the
      // long-term home if it is ever backfilled.
      user_metadata: { marketingOptIn: !!marketingOptIn },
    });
    if (error) {
      if (/already/i.test(error.message)) throw Object.assign(new Error('exists'), { code: 'exists' });
      throw error;
    }
    const { data: profile, error: pErr } = await client
      .from('profiles')
      .insert({ id: data.user.id, email })
      .select()
      .single();
    if (pErr) {
      // Roll back the auth user — an orphan with no profile can never log in
      // (verifyUser needs the profile) and blocks re-signup as "exists".
      await client.auth.admin.deleteUser(data.user.id).catch(() => {});
      throw pErr;
    }
    return profileToUser(profile);
  }
  const db = loadDb();
  if (db.users.some((u) => u.email === email)) {
    throw Object.assign(new Error('exists'), { code: 'exists' });
  }
  const user = {
    id: crypto.randomUUID(),
    email,
    passwordHash: hashPassword(password),
    stripeCustomerId: null,
    subscriptionStatus: 'none',
    planTier: 'pro',
    marketingOptIn: !!marketingOptIn,
    createdAt: new Date().toISOString(),
  };
  db.users.push(user);
  saveDb(db);
  const { passwordHash, ...pub } = user;
  return pub;
}

export async function verifyUser(email, password) {
  email = String(email).toLowerCase().trim();
  if (supabaseConfigured()) {
    // Throwaway client for sign-in so the shared service-role client never
    // carries a user session (see getSupabaseClient note above).
    const { createClient } = await import('@supabase/supabase-js');
    const authClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false } }
    );
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });
    if (error || !data.user) return null;
    const client = await sb();
    let { data: profile } = await client
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single();
    if (!profile) {
      // Self-heal: auth user exists but profile row is missing (interrupted
      // signup before the rollback existed). Create it rather than locking
      // the account out forever.
      const healed = await client
        .from('profiles')
        .insert({ id: data.user.id, email })
        .select()
        .single();
      profile = healed.data;
      if (!profile) return null;
    }
    return profileToUser(profile);
  }
  const db = loadDb();
  const user = db.users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordHash)) return null;
  const { passwordHash, ...pub } = user;
  return pub;
}

// ─── Password reset ─────────────────────────────────────────────────────────
// There is no browser-side Supabase client in this app (sessions are the
// fr_session cookie), so recovery runs server-side in three steps:
//   1. requestPasswordReset — Supabase emails the recovery link. The client
//      is created with flowType 'implicit' on purpose: a PKCE code's
//      verifier would have to live in the browser that requested the reset,
//      and no such browser client exists here. With implicit flow the
//      verified link returns the recovery session in the URL fragment
//      (#access_token=…&type=recovery) instead of a ?code=.
//   2. verifyRecoveryToken — the /reset-password page hands the arrived
//      token back to /api/auth/recovery, which validates it here and
//      returns the user id; lib/auth.js then carries that proof in the
//      signed fr_reset cookie (the Supabase token itself is never stored).
//      A ?code= is also attempted, in case GoTrue is ever switched to the
//      PKCE flow — the exchange only succeeds when no stored verifier is
//      required, so the fragment path above stays the primary one.
//   3. updateUserPassword — admin update by id; no user session needed.
// Local backend: there is no mailer in dev, so a one-time token is stored
// (sha256-hashed, 1-hour expiry) on the user record and the link is logged
// to the server console.

export async function requestPasswordReset(email, redirectTo) {
  email = String(email || '').toLowerCase().trim();
  if (supabaseConfigured()) {
    try {
      const { createClient } = await import('@supabase/supabase-js');
      const client = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        { auth: { persistSession: false, flowType: 'implicit' } }
      );
      // Any error (including "user not found") is swallowed here and by the
      // caller: the response must never reveal whether the account exists.
      await client.auth.resetPasswordForEmail(email, { redirectTo });
    } catch {
      /* see above */
    }
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.email === email);
  if (!user) return;
  const token = crypto.randomBytes(32).toString('base64url');
  user.resetTokenHash = crypto.createHash('sha256').update(token).digest('hex');
  user.resetTokenExp = Date.now() + 60 * 60 * 1000;
  saveDb(db);
  console.log(`[password-reset] dev-only reset link for ${email}: ${redirectTo}?token=${token}`);
}

export async function verifyRecoveryToken({ accessToken, code, token } = {}) {
  if (supabaseConfigured()) {
    if (accessToken) {
      const client = await sb();
      const { data, error } = await client.auth.getUser(accessToken);
      if (!error && data?.user) return data.user.id;
      return null;
    }
    if (code) {
      try {
        const { createClient } = await import('@supabase/supabase-js');
        const client = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY,
          { auth: { persistSession: false } }
        );
        const { data, error } = await client.auth.exchangeCodeForSession(code);
        if (!error && data?.user) return data.user.id;
      } catch {
        /* fall through to null */
      }
      return null;
    }
    return null;
  }
  if (token) {
    const db = loadDb();
    const hash = crypto.createHash('sha256').update(String(token)).digest('hex');
    const user = db.users.find(
      (u) => u.resetTokenHash === hash && u.resetTokenExp > Date.now()
    );
    return user ? user.id : null;
  }
  return null;
}

export async function updateUserPassword(userId, newPassword) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { error } = await client.auth.admin.updateUserById(userId, {
      password: newPassword,
    });
    if (error) throw error;
    return getUserById(userId);
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  user.passwordHash = hashPassword(newPassword);
  delete user.resetTokenHash;
  delete user.resetTokenExp;
  saveDb(db);
  const { passwordHash, ...pub } = user;
  return pub;
}

export async function getUserById(id) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client.from('profiles').select('*').eq('id', id).single();
    return data ? profileToUser(data) : null;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === id);
  if (!user) return null;
  const { passwordHash, ...pub } = user;
  return pub;
}

export async function getUserByStripeCustomer(customerId) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('profiles')
      .select('*')
      .eq('stripe_customer_id', customerId)
      .single();
    return data ? profileToUser(data) : null;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.stripeCustomerId === customerId);
  if (!user) return null;
  const { passwordHash, ...pub } = user;
  return pub;
}

export async function updateUser(id, patch) {
  if (supabaseConfigured()) {
    const client = await sb();
    const row = {};
    if (patch.stripeCustomerId !== undefined) row.stripe_customer_id = patch.stripeCustomerId;
    if (patch.subscriptionStatus !== undefined) row.subscription_status = patch.subscriptionStatus;
    if (patch.planTier !== undefined) row.plan_tier = patch.planTier;
    if (Object.keys(row).length === 0) return getUserById(id);
    const { data } = await client.from('profiles').update(row).eq('id', id).select().single();
    return data ? profileToUser(data) : null;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === id);
  if (!user) return null;
  Object.assign(user, patch);
  saveDb(db);
  const { passwordHash, ...pub } = user;
  return pub;
}

// ─── Jobs ───────────────────────────────────────────────────────────────────

export async function createJob(job) {
  const full = {
    id: crypto.randomUUID(),
    progress: 0,
    resultUrl: null,
    imageUrl: null,
    error: null,
    providerRequestId: null,
    startedAt: null,
    finishedAt: null,
    createdAt: new Date().toISOString(),
    ...job,
  };
  if (supabaseConfigured()) {
    const client = await sb();
    const row = { id: full.id, created_at: full.createdAt, ...jobToRow(full) };
    let { data, error } = await client.from('jobs').insert(row).select().single();
    if (error && row.aspect_ratio && /aspect_ratio/.test(error.message || '')) {
      // The live jobs table does not have aspect_ratio yet
      // (supabase/aspect-migration.sql not applied). Retry without it —
      // the render still runs, and lib/fal.js defaults a job with no
      // stored aspect to the lane default (9:16), so the only thing lost
      // pre-migration is the record of a non-default pick. Once the
      // migration lands, this branch simply never fires.
      const { aspect_ratio, ...rest } = row;
      ({ data, error } = await client.from('jobs').insert(rest).select().single());
    }
    if (error) throw error;
    return rowToJob(data);
  }
  const db = loadDb();
  db.jobs.push(full);
  saveDb(db);
  return full;
}

export async function getJob(id) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client.from('jobs').select('*').eq('id', id).single();
    return data ? rowToJob(data) : null;
  }
  const db = loadDb();
  return db.jobs.find((j) => j.id === id) || null;
}

export async function listJobsByUser(userId) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('jobs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);
    return (data || []).map(rowToJob);
  }
  const db = loadDb();
  return db.jobs
    .filter((j) => j.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100);
}

export async function updateJob(id, patch) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('jobs')
      .update(jobToRow(patch))
      .eq('id', id)
      .select()
      .single();
    return data ? rowToJob(data) : null;
  }
  const db = loadDb();
  const job = db.jobs.find((j) => j.id === id);
  if (!job) return null;
  Object.assign(job, patch);
  saveDb(db);
  return job;
}

// ─── Atomic job claim ───────────────────────────────────────────────────────
// Exactly one runner may own a job. The claim is a conditional transition
// queued → rendering, executed as ONE statement against the store:
//  • Supabase: a single UPDATE ... WHERE id = ? AND status = 'queued'.
//    Postgres applies it atomically — of any number of competing claimers
//    (two Vercel invocations, the server worker, both at once), only the
//    one whose UPDATE still finds the row 'queued' gets a row back;
//    everyone else's UPDATE matches nothing and they get null. No schema
//    change is needed: status + started_at already carry the claim.
//  • Local JSON: the check-and-set below runs with no awaits between the
//    read and the write, which is atomic inside the single-threaded
//    process this backend serves (dev/demo only — it was never safe for
//    two processes, and the claim does not pretend otherwise).
// The claim writes exactly what a render start always wrote (status,
// progress 5, started_at), so a claimed row is indistinguishable from a
// row the old serial drain started — the sweep's started_at staleness
// math is unaffected. Returns the claimed job, or null when the job was
// already claimed, already finished, or does not exist.
export async function claimJob(id) {
  const patch = {
    status: 'rendering',
    progress: 5,
    startedAt: new Date().toISOString(),
  };
  if (supabaseConfigured()) {
    const client = await sb();
    const { data, error } = await client
      .from('jobs')
      .update(jobToRow(patch))
      .eq('id', id)
      .eq('status', 'queued')
      .select();
    if (error) throw error;
    return data && data.length > 0 ? rowToJob(data[0]) : null;
  }
  const db = loadDb();
  const job = db.jobs.find((j) => j.id === id);
  if (!job || job.status !== 'queued') return null;
  Object.assign(job, patch);
  saveDb(db);
  return job;
}

export async function listQueuedJobs() {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('jobs')
      .select('*')
      .eq('status', 'queued')
      .order('created_at', { ascending: true })
      .limit(50);
    return (data || []).map(rowToJob);
  }
  const db = loadDb();
  return db.jobs
    .filter((j) => j.status === 'queued')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function countRenderingJobs(userId) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { count } = await client
      .from('jobs')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'rendering');
    return count || 0;
  }
  const db = loadDb();
  return db.jobs.filter((j) => j.userId === userId && j.status === 'rendering').length;
}

export async function hasRenderingJob(userId) {
  return (await countRenderingJobs(userId)) > 0;
}

export async function listRenderingJobs() {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('jobs')
      .select('*')
      .eq('status', 'rendering')
      .order('created_at', { ascending: true })
      .limit(50);
    return (data || []).map(rowToJob);
  }
  const db = loadDb();
  return db.jobs
    .filter((j) => j.status === 'rendering')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

// Jobs created today (UTC) that did not fail — the fair-use counter.
// Failed generations never count against the user.
export async function countUserJobsToday(userId) {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const iso = start.toISOString();
  if (supabaseConfigured()) {
    const client = await sb();
    const { count } = await client
      .from('jobs')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .neq('status', 'failed')
      .gte('created_at', iso);
    return count || 0;
  }
  const db = loadDb();
  return db.jobs.filter(
    (j) => j.userId === userId && j.status !== 'failed' && j.createdAt >= iso
  ).length;
}

// ─── Projects + scenes (Scenes — multi-clip builder) ────────────────────────
// A project holds an ordered list of scenes. Each scene OWNS its render
// spec and spawns ordinary jobs as attempts (scene.currentJobId points at
// the live attempt; job.projectSceneId points back). Render state is
// DERIVED from those jobs on read (lib/projects.js) — the only state
// stored on the project row is the stitch lifecycle, because stitch work
// is not a jobs row: every jobs consumer assumes fal provider semantics,
// and a stitch row would be swept as a dead render.

export const rowToProject = (r) => ({
  id: r.id,
  userId: r.user_id,
  title: r.title,
  stitchStatus: r.stitch_status || 'none',
  stitchError: r.stitch_error || null,
  outputRef: r.output_ref || null,
  outputDurationSec: r.output_duration_sec != null ? Number(r.output_duration_sec) : null,
  outputBytes: r.output_bytes != null ? Number(r.output_bytes) : null,
  createdAt: r.created_at,
  stitchRequestedAt: r.stitch_requested_at || null,
  stitchedAt: r.stitched_at || null,
  outputExpiresAt: r.output_expires_at || null,
});

export const projectToRow = (p) => ({
  ...(p.userId !== undefined && { user_id: p.userId }),
  ...(p.title !== undefined && { title: p.title }),
  ...(p.stitchStatus !== undefined && { stitch_status: p.stitchStatus }),
  ...(p.stitchError !== undefined && { stitch_error: p.stitchError }),
  ...(p.outputRef !== undefined && { output_ref: p.outputRef }),
  ...(p.outputDurationSec !== undefined && { output_duration_sec: p.outputDurationSec }),
  ...(p.outputBytes !== undefined && { output_bytes: p.outputBytes }),
  ...(p.stitchRequestedAt !== undefined && { stitch_requested_at: p.stitchRequestedAt }),
  ...(p.stitchedAt !== undefined && { stitched_at: p.stitchedAt }),
  ...(p.outputExpiresAt !== undefined && { output_expires_at: p.outputExpiresAt }),
});

export const rowToScene = (r) => ({
  id: r.id,
  projectId: r.project_id,
  position: r.position,
  prompt: r.prompt,
  modelId: r.model_id,
  durationSec: r.duration_sec,
  imageUrl: r.image_url || null,
  headTrimMs: r.head_trim_ms ?? 0,
  currentJobId: r.current_job_id || null,
  createdAt: r.created_at,
});

export const sceneToRow = (s) => ({
  ...(s.projectId !== undefined && { project_id: s.projectId }),
  ...(s.position !== undefined && { position: s.position }),
  ...(s.prompt !== undefined && { prompt: s.prompt }),
  ...(s.modelId !== undefined && { model_id: s.modelId }),
  ...(s.durationSec !== undefined && { duration_sec: s.durationSec }),
  ...(s.imageUrl !== undefined && { image_url: s.imageUrl }),
  ...(s.headTrimMs !== undefined && { head_trim_ms: s.headTrimMs }),
  ...(s.currentJobId !== undefined && { current_job_id: s.currentJobId }),
});

export async function createProject(project) {
  const full = {
    id: crypto.randomUUID(),
    stitchStatus: 'none',
    stitchError: null,
    outputRef: null,
    outputDurationSec: null,
    outputBytes: null,
    stitchRequestedAt: null,
    stitchedAt: null,
    outputExpiresAt: null,
    createdAt: new Date().toISOString(),
    ...project,
  };
  if (supabaseConfigured()) {
    const client = await sb();
    const { data, error } = await client
      .from('projects')
      .insert({ id: full.id, created_at: full.createdAt, ...projectToRow(full) })
      .select()
      .single();
    if (error) throw error;
    return rowToProject(data);
  }
  const db = loadDb();
  db.projects.push(full);
  saveDb(db);
  return full;
}

export async function getProject(id) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client.from('projects').select('*').eq('id', id).single();
    return data ? rowToProject(data) : null;
  }
  const db = loadDb();
  return db.projects.find((p) => p.id === id) || null;
}

export async function listProjectsByUser(userId) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('projects')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100);
    return (data || []).map(rowToProject);
  }
  const db = loadDb();
  return db.projects
    .filter((p) => p.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100);
}

export async function updateProject(id, patch) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('projects')
      .update(projectToRow(patch))
      .eq('id', id)
      .select()
      .single();
    return data ? rowToProject(data) : null;
  }
  const db = loadDb();
  const project = db.projects.find((p) => p.id === id);
  if (!project) return null;
  Object.assign(project, patch);
  saveDb(db);
  return project;
}

export async function deleteProject(id) {
  if (supabaseConfigured()) {
    const client = await sb();
    await client.from('projects').delete().eq('id', id);
    return;
  }
  const db = loadDb();
  db.projects = db.projects.filter((p) => p.id !== id);
  db.scenes = db.scenes.filter((s) => s.projectId !== id); // SQL cascades; local mirrors it
  saveDb(db);
}

// Projects whose stitch was requested and not yet claimed, oldest first —
// the stitch worker's queue. Ordered by request time so one user's epic
// cannot jump ahead of another user's short film.
export async function listQueuedStitchProjects() {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('projects')
      .select('*')
      .eq('stitch_status', 'queued')
      .order('stitch_requested_at', { ascending: true })
      .limit(50);
    return (data || []).map(rowToProject);
  }
  const db = loadDb();
  return db.projects
    .filter((p) => p.stitchStatus === 'queued')
    .sort((a, b) => String(a.stitchRequestedAt).localeCompare(String(b.stitchRequestedAt)));
}

// Stitched outputs past their 30-day retention — the worker deletes the
// stored file and clears the output fields; project + scenes remain.
export async function listExpiredOutputProjects(nowIso) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('projects')
      .select('*')
      .eq('stitch_status', 'done')
      .not('output_ref', 'is', null)
      .lt('output_expires_at', nowIso)
      .limit(50);
    return (data || []).map(rowToProject);
  }
  const db = loadDb();
  return db.projects.filter(
    (p) =>
      p.stitchStatus === 'done' &&
      p.outputRef &&
      p.outputExpiresAt &&
      p.outputExpiresAt < nowIso
  );
}

// Atomic stitch claim — the same conditional-transition pattern as
// claimJob: exactly one stitcher may own a project. queued → stitching
// as ONE statement; losers get null. Returns the claimed project or null.
export async function claimStitch(id) {
  const patch = { stitchStatus: 'stitching', stitchError: null };
  if (supabaseConfigured()) {
    const client = await sb();
    const { data, error } = await client
      .from('projects')
      .update(projectToRow(patch))
      .eq('id', id)
      .eq('stitch_status', 'queued')
      .select();
    if (error) throw error;
    return data && data.length > 0 ? rowToProject(data[0]) : null;
  }
  const db = loadDb();
  const project = db.projects.find((p) => p.id === id);
  if (!project || project.stitchStatus !== 'queued') return null;
  Object.assign(project, patch);
  saveDb(db);
  return project;
}

export async function createScene(scene) {
  const full = {
    id: crypto.randomUUID(),
    imageUrl: null,
    headTrimMs: 0,
    currentJobId: null,
    createdAt: new Date().toISOString(),
    ...scene,
  };
  if (supabaseConfigured()) {
    const client = await sb();
    const { data, error } = await client
      .from('project_scenes')
      .insert({ id: full.id, created_at: full.createdAt, ...sceneToRow(full) })
      .select()
      .single();
    if (error) throw error;
    return rowToScene(data);
  }
  const db = loadDb();
  db.scenes.push(full);
  saveDb(db);
  return full;
}

export async function getScene(id) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client.from('project_scenes').select('*').eq('id', id).single();
    return data ? rowToScene(data) : null;
  }
  const db = loadDb();
  return db.scenes.find((s) => s.id === id) || null;
}

export async function listScenesByProject(projectId) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('project_scenes')
      .select('*')
      .eq('project_id', projectId)
      .order('position', { ascending: true });
    return (data || []).map(rowToScene);
  }
  const db = loadDb();
  return db.scenes
    .filter((s) => s.projectId === projectId)
    .sort((a, b) => a.position - b.position);
}

export async function updateScene(id, patch) {
  if (supabaseConfigured()) {
    const client = await sb();
    const { data } = await client
      .from('project_scenes')
      .update(sceneToRow(patch))
      .eq('id', id)
      .select()
      .single();
    return data ? rowToScene(data) : null;
  }
  const db = loadDb();
  const scene = db.scenes.find((s) => s.id === id);
  if (!scene) return null;
  Object.assign(scene, patch);
  saveDb(db);
  return scene;
}

export async function deleteScene(id) {
  if (supabaseConfigured()) {
    const client = await sb();
    await client.from('project_scenes').delete().eq('id', id);
    return;
  }
  const db = loadDb();
  db.scenes = db.scenes.filter((s) => s.id !== id);
  saveDb(db);
}
