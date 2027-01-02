-- FlatReel — Supabase schema (idempotent: safe to re-run)
-- Run this in the Supabase SQL editor for the project, then set
-- NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in the app env.
-- Auth is handled by Supabase Auth (profiles.id = auth.users.id).
-- RLS is enabled with NO public policies: only the server-side service-role
-- key (which bypasses RLS) can read or write these tables.
-- Storage: private bucket "uploads" holds image-to-video first frames;
-- the app uploads/reads it server-side with the service-role key and hands
-- fal + the owner short-lived signed URLs. No storage policies needed.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text unique not null,
  stripe_customer_id text,
  subscription_status text not null default 'none',
  plan_tier text not null default 'pro', -- 'starter' | 'creator' | 'pro'; existing/founding rows stay pro
  marketing_opt_in boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  prompt text not null,
  model_id text not null,
  duration_sec int not null,
  status text not null default 'queued',
  progress int not null default 0,
  result_url text,
  image_url text,
  error text,
  provider_request_id text,
  demo boolean not null default false,
  ready_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

-- Columns added after first release (no-ops on a fresh install):
alter table public.jobs add column if not exists image_url text;
-- Text-to-video frame the user picked ('9:16' | '16:9'); null on image
-- jobs (they follow the image) and on rows from before the column
-- existed. Same statement lives in supabase/aspect-migration.sql.
alter table public.jobs add column if not exists aspect_ratio text;
-- (jobs.project_scene_id is added in the Scenes section below — its foreign
-- key needs public.project_scenes to exist first.)
-- Enodare Wear marketing opt-in. The live value is stored in Supabase Auth
-- user_metadata (marketingOptIn) at signup — no migration was run against the
-- live database; this column records the intended schema for a future backfill.
alter table public.profiles add column if not exists marketing_opt_in boolean not null default false;

create index if not exists jobs_user_created_idx on public.jobs (user_id, created_at desc);
create index if not exists jobs_status_created_idx on public.jobs (status, created_at);
-- One Stripe customer maps to at most one profile (webhook lookup uses it):
create unique index if not exists profiles_stripe_customer_idx
  on public.profiles (stripe_customer_id)
  where stripe_customer_id is not null;

alter table public.profiles enable row level security;
alter table public.jobs enable row level security;

-- Table privileges for the server-side service-role key. Without these,
-- Postgres returns 42501 "permission denied for table profiles" on the
-- signup profile insert (hit live 2026-12-24). RLS still governs access;
-- service_role bypasses RLS by design, anon/authenticated stay locked out.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Private bucket for image-to-video uploads (4 MB cap enforced by the app;
-- bucket limit set to match, image types only as a second line of defense).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'uploads',
  'uploads',
  false,
  4194304,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 4194304,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- ─── Scenes: multi-clip projects (added 2026-12-26) ─────────────────────────
-- A project is an ordered list of scenes; each scene OWNS its render spec
-- and spawns ordinary jobs rows as attempts (project_scenes.current_job_id
-- points at the live attempt; jobs.project_scene_id points back). Render
-- state is DERIVED from those jobs on read — the only state stored on the
-- project itself is the stitch lifecycle, because stitch work is not a job
-- (every jobs consumer assumes fal provider semantics). Same statements
-- live in supabase/scenes-migration.sql for existing databases.
-- RLS posture matches jobs: enabled, no public policies, service-role only.

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  stitch_status text not null default 'none',
  stitch_error text,
  output_ref text,
  output_duration_sec numeric,
  output_bytes bigint,
  created_at timestamptz not null default now(),
  stitch_requested_at timestamptz,
  stitched_at timestamptz,
  output_expires_at timestamptz
);

create table if not exists public.project_scenes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  position int not null,
  prompt text not null,
  model_id text not null,
  duration_sec int not null,
  image_url text,
  head_trim_ms int not null default 0,
  current_job_id uuid references public.jobs (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (project_id, position)
);

alter table public.jobs add column if not exists project_scene_id uuid references public.project_scenes (id) on delete set null;

create index if not exists projects_user_created_idx on public.projects (user_id, created_at desc);
create index if not exists projects_stitch_status_idx on public.projects (stitch_status, stitch_requested_at);
create index if not exists project_scenes_project_idx on public.project_scenes (project_id, position);
create index if not exists jobs_project_scene_idx on public.jobs (project_scene_id);

alter table public.projects enable row level security;
alter table public.project_scenes enable row level security;

grant all on public.projects to service_role;
grant all on public.project_scenes to service_role;

-- Private bucket for stitched project outputs. Max-size output is ~85 MB
-- (300s at the manual final's ~2.3 Mbps); the bucket limit sits above that.
-- Outputs are retained 30 days (projects.output_expires_at), then the
-- worker deletes the object; downloads go through the owner-checked
-- /api/projects/[id]/output route minting short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'projects',
  'projects',
  false,
  157286400,
  array['video/mp4']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 157286400,
      allowed_mime_types = array['video/mp4'];
