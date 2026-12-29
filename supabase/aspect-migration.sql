-- FlatReel — aspect-ratio migration (vertical text-to-video), 2026-12-29.
-- Apply ONCE to the existing production database (Supabase SQL editor).
-- Idempotent: safe to re-run. The same statement is folded into
-- supabase/schema.sql for fresh installs.
--
-- jobs.aspect_ratio records the frame picked for a TEXT-to-video render
-- ('9:16' | '16:9'; 9:16 is the lane default since 2026-12-29). It is
-- null on image-to-video jobs (they follow the starting image's frame)
-- and on rows created before this migration. Until this runs, the app
-- tolerates the missing column: store.createJob retries the insert
-- without aspect_ratio, and lib/fal.js defaults a job with no stored
-- aspect to 9:16 — so applying this only turns on the record of
-- non-default picks, it changes no render behavior.

alter table public.jobs add column if not exists aspect_ratio text;
