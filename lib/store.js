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
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return { users: [], jobs: [] };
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
  createdAt: p.created_at,
});

export const rowToJob = (r) => ({
  id: r.id,
  userId: r.user_id,
  prompt: r.prompt,
  modelId: r.model_id,
  durationSec: r.duration_sec,
  status: r.status,
  progress: r.progress,
  resultUrl: r.result_url || null,
  imageUrl: r.image_url || null,
  error: r.error || null,
  providerRequestId: r.provider_request_id || null,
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
  ...(j.status !== undefined && { status: j.status }),
  ...(j.progress !== undefined && { progress: j.progress }),
  ...(j.resultUrl !== undefined && { result_url: j.resultUrl }),
  ...(j.imageUrl !== undefined && { image_url: j.imageUrl }),
  ...(j.error !== undefined && { error: j.error }),
  ...(j.providerRequestId !== undefined && { provider_request_id: j.providerRequestId }),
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
    const { data, error } = await client
      .from('jobs')
      .insert({ id: full.id, created_at: full.createdAt, ...jobToRow(full) })
      .select()
      .single();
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
