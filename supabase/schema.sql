-- FlatReel — Supabase schema
-- Run this in the Supabase SQL editor for the project, then set
-- NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in the app env.
-- Auth is handled by Supabase Auth (profiles.id = auth.users.id).
-- RLS is enabled with NO public policies: only the server-side service-role
-- key (which bypasses RLS) can read or write these tables.

create table if not exists public.profiles (
  id uuid primary key,
  email text unique not null,
  stripe_customer_id text,
  subscription_status text not null default 'none',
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
  error text,
  provider_request_id text,
  demo boolean not null default false,
  ready_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create index if not exists jobs_user_created_idx on public.jobs (user_id, created_at desc);
create index if not exists jobs_status_created_idx on public.jobs (status, created_at);

alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
