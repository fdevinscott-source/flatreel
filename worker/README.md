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

## Phase B (go-live, deliberately NOT done in Phase A)

1. Write `/etc/flatreel-worker.env` on the box with the live
   Supabase + fal values (the same values Vercel holds).
2. `node worker/index.js --dry-config` on the box → OK.
3. `systemctl enable --now flatreel-worker`, watch
   `journalctl -u flatreel-worker -f`.
4. Proof render through the live site's front door; confirm the
   worker claimed it and the clip lands done.
5. Only after the worker is proven: consider retiring the Vercel
   `after(kickQueue)` kicks (separate change, separate go).
