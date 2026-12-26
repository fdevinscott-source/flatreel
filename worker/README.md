# FlatReel server worker

A long-running Node process that does the render queue's heavy lifting
off Vercel: it polls the Supabase `jobs` table, **claims** jobs
atomically (`store.claimJob` — a conditional `queued → rendering`
update, so exactly one runner can ever own a job), and runs the same
render lifecycle the app uses (`lib/queue.js` `runClaimedJob`: submit
to fal, poll to completion with no 300s invocation cap, deliver the
result, settle done/failed with the provider's error). It also runs
the stuck-job sweep on an interval, as a safety net for any poller
that dies — including itself.

Why: the 2026-12-25 "55% stall" happened because Vercel kills the
invocation that is polling a render at 300s while renders can run
longer. A process that lives for days has no such mismatch. The
Vercel-side `kickQueue` keeps working unchanged alongside the worker —
the atomic claim is what makes the two safe to run at the same time.
Generation still happens on fal.ai; this replaces the *function
runtime*, never the GPU bill, and changes no lane rule (per-user
concurrency 2 and fair-use pacing are enforced in the shared queue
code, across all runners).

## Files

- `index.js` — the worker (entry point; also importable for tests)
- `flatreel-worker.service` — systemd unit (installed at
  `/etc/systemd/system/flatreel-worker.service` on the box)

## Config (environment only)

| Var | Required | Meaning |
|---|---|---|
| `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`) | yes | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | service-role key |
| `FAL_KEY` | yes | fal.ai API key (required so the worker can never write demo-mode results into the production table) |
| `R2_*` | no | same as the app; copies finished renders to R2 when set |
| `WORKER_POLL_MS` | no | poll interval, default 2000 |
| `WORKER_MAX_CONCURRENT` | no | jobs in flight on this box, default 4 |
| `WORKER_SWEEP_MS` | no | stuck-job sweep interval, default 30000 |

On the box these live in `/etc/flatreel-worker.env` (mode 600),
referenced by the unit's `EnvironmentFile`. **Never commit that file.**

Check a box's config without starting anything:

```sh
node worker/index.js --dry-config   # names missing vars, never prints values
```

## Run modes

```sh
node worker/index.js           # forever (systemd runs this)
node worker/index.js --once    # drain startable jobs once, then exit
```

SIGTERM/SIGINT stop new claims and let in-flight renders settle
before exit.

## Phase B (go-live) — DONE Dec 26, 2026 (parent-executed)

1. `/etc/flatreel-worker.env` written on the box (mode 600) with the live
   Supabase values and a dedicated fal key ("FlatReel Worker").
2. Box upgraded to Node v22 (supabase-js needs its native WebSocket).
3. `systemctl enable --now flatreel-worker` — active; proof render
   inserted directly into the queue was claimed in 1.4s and settled done.
4. Both pollers (Vercel kicks + this worker) coexist under the atomic
   claim. Retiring the Vercel kicks remains a separate decision.

## Scenes stitcher (added Dec 26, 2026)

`worker/stitch.js` runs inside the same worker process and service:

- **Claim:** when a user requests a stitch (`POST /api/projects/:id/stitch`
  sets `stitch_status = 'queued'`), the worker claims it atomically
  (`claimStitch`: queued → stitching) — caps: 1 active stitch per user,
  2 per box. Stitching is project state, never a jobs row.
- **Gate:** every scene's current job must be `done`; otherwise the stitch
  settles `failed` with the reason — never a silent hang. ffmpeg errors
  settle the same way (reason truncated to 300 chars).
- **Build:** scene clips are downloaded to a temp dir (fal result URL,
  with recovery from the stored provider request id if the URL expired),
  probed, and joined in ONE ffmpeg pass: per-clip head-trim
  (`head_trim_ms` — 500ms for image-to-video scenes, which kills the
  input-photo leak; 0 for text scenes), conform to **1280×720 / 24fps**
  (scale + pad), audio normalized to 48kHz stereo AAC (silence
  synthesized for clips with no audio track), full re-encode
  (libx264 CRF 20). A probed total over 330s is refused.
- **Output:** the stitched MP4 goes to the private Supabase Storage bucket
  `projects` at `<userId>/<projectId>.mp4` (local fallback: bytes under
  `DATA_DIR/project-outputs/`), and the project row records the ref,
  probed duration/bytes, and `output_expires_at = stitched_at + 30 days`.
  Downloads are owner-checked and served via short-lived signed URLs.
- **Retention (30 days, enforced):** the stitch tick also sweeps expired
  outputs — the stored file is deleted and the project's output fields
  are cleared, so an expired film must be re-stitched (the scenes and
  their clips are untouched). The download route answers 410 after
  expiry.
- **Demo mode:** settles `done` with the labeled `demo://placeholder`
  ref — the app shows it as the demo clip, never as a real stitched film.

The Scenes schema lives in `supabase/schema.sql` (canonical) and
`supabase/scenes-migration.sql` (the standalone migration for the live
database). Until that migration is applied, the stitcher's project
queries return empty and the worker idles exactly as before — renders
are unaffected.
