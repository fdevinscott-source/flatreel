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
