-- FlatReel — Scenes migration (multi-clip projects), 2026-12-26.
-- Apply ONCE to the existing production database (Supabase SQL editor).
-- Idempotent: safe to re-run. These are the same statements folded into
-- supabase/schema.sql, extracted so an existing database does not need the
-- whole schema re-applied. RLS posture matches the jobs table: RLS enabled,
-- NO public policies — only the server-side service-role key reads/writes.
--
-- A project is an ordered list of scenes. Each scene owns its render spec
-- and spawns ordinary jobs rows as attempts (project_scenes.current_job_id
-- → the live attempt; jobs.project_scene_id → back-reference for
-- traceability/fair-use auditing — the queue never filters on it). Render
-- state is derived from jobs on read; the only state stored on the project
-- is the stitch lifecycle, because stitch work is NOT a jobs row (every
-- jobs consumer assumes fal provider semantics).

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  -- stitch lifecycle only: none|queued|stitching|done|failed
  stitch_status text not null default 'none',
  stitch_error text,
  output_ref text,          -- supabase://projects/<userId>/<projectId>.mp4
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
  image_url text,           -- same supabase://uploads/... reference form as jobs
  head_trim_ms int not null default 0,  -- 500 for image-to-video scenes, 0 for text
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

-- Service-role table privileges (same lesson as the 2026-12-24 profiles
-- grant: without these, Postgres returns 42501 to the service role).
grant all on public.projects to service_role;
grant all on public.project_scenes to service_role;

-- Private bucket for stitched outputs (owner-checked signed-URL downloads
-- only). Max-size output ≈ 85 MB; bucket limit sits above that. Outputs
-- are retained 30 days (projects.output_expires_at), then deleted by the
-- worker; the project and its scene clips remain.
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
