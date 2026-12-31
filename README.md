# FlatReel — Phase 1 MVP

**Working title.** The name lives in exactly one place: `lib/config.js`
(`PRODUCT_NAME`, overridable with `NEXT_PUBLIC_PRODUCT_NAME`). Rename = one edit.

**The product (per the research verdict, 2026-12-23):** AI video generation for
**$49/month flat. No credits.** Unlimited generations in a **Relaxed Lane** —
720p, clips up to 10 seconds, two renders at a time per user, progressive
fair-use slowdown after heavy daily volume, cheap models only (MiniMax Hailuo
2.3, Wan 2.5, Veo 3.1 Lite via fal.ai). Failed generations never count against
the user. A Fast Lane (paid speed upgrade) is a **parked, unbuilt tier** —
it does not appear in the site copy and no fast-lane checkout is built.

---

## Deployment state (updated 2026-12-24; live site still the 2026-12-23 build)

- **Built locally 2026-12-24, NOT yet pushed/deployed** (Devin's Christmas
  Day launch is pastes-only; push happens then): image-to-video upload
  end-to-end, Supabase wiring audited + fixed, fal parameter bugs fixed
  (Veo text endpoint, Wan 1080p-default, duration enum types — see
  `lib/config.js`). Local proof: `npm test` (mapping/fal/validation
  harness) + production build + signup→login→text job→image job→done in
  demo mode. **Unproven until Friday's real Supabase project exists:**
  Supabase Auth signup/login, profile/job persistence, Storage upload +
  signed URLs, and any live fal render. Nothing below claims otherwise.

- **LIVE at https://flatreel-app.vercel.app** — deployed 2026-12-23 ~19:28 CT
  from GitHub repo `fdevinscott-source/flatreel` (Vercel project
  `flatreel-app`, team "kizzy" Pro; pushes to `main` auto-deploy).
  Framework Preset must stay **Next.js** (the first deploy failed as
  "Other"/NestJS — entrypoint error).
- Live verification 2026-12-23: landing page, dashboard, queue guardrails and
  the render loop (job → DONE, persists across reload) all confirmed working
  in demo mode.
- **Known defect — accounts do not persist across visits on Vercel:** the
  local JSON store sits on serverless scratch disk, so signup works in the
  moment but a later login can fail ("Wrong email or password"). Fix is
  wired and locally audited (`supabase/schema.sql` incl. private `uploads`
  bucket; store mappers field-checked by `npm test`); it goes live Friday
  when Devin creates the free Supabase project and pastes two env vars.
  Until then the live demo is single-sitting.
- **Demo clip serving:** `public/demo-render.mp4` could not ride the GitHub
  snapshot push (no binary files), so the placeholder clip is embedded as
  base64 in `lib/demo-clip-data.js` and served by `app/api/demo-clip/route.js`;
  `lib/queue.js` returns `/api/demo-clip` for demo renders. First live test
  failed playback ("Unable to play media", 0:00); after the route fix,
  re-verified 2026-12-23 19:35 CT — player loads, 0:04 duration, plays,
  scrubber advances, first frame reads "DEMO RENDER". (The placeholder file
  itself is 4s regardless of the 5s/10s lane choice; real renders come from
  fal.ai once funded.)

## What is live right now

Verified end-to-end on a local production build (`npm run build` + `npm start`),
2026-12-23:

- **Landing page** selling the flat-rate / no-credits promise honestly —
  including *why* the lane is paced (full-speed unlimited has a 100% failure
  rate in this market; the report's receipts are paraphrased in the FAQ).
- **Signup / login / logout** with signed session cookies (scrypt-hashed
  passwords on the local store; Supabase Auth when Supabase is configured).
- **Subscriber dashboard**: generation form (prompt, optional starting
  image with preview for image-to-video, model choice, 5s/10s duration),
  live job queue with status + progress (queued → rendering → done/failed)
  and first-frame thumbnails, and a gallery of finished clips.
  Image upload: JPEG/PNG/WebP, 4 MB cap (Vercel body limit), magic-byte
  validated server-side; stored in Supabase Storage (private bucket,
  signed URLs) in production, local disk in demo. Live image jobs without
  Supabase configured are rejected plainly (503), never faked. All three
  lane models have verified fal image-to-video endpoints (2026-12-24);
  lane durations map per model — Hailuo 6/10s, Wan 5/10s, Veo Lite 6/8s
  silent — and the dashboard copy says so.
- **Guardrails actually enforced in the queue logic** (`lib/queue.js`,
  `lib/fairuse.js`, `app/api/jobs/route.js`):
  - one active render per user — extra jobs wait in queue;
  - duration hard-capped to the lane's 5s/10s options (a 30s request is
    clamped to 10s); resolution fixed at 720p;
  - progressive fair-use delay (0s → 30s → 90s → 240s between renders as the
    day's count climbs past 10 / 25 / 50) — the lane slows, it never cuts off;
  - failed jobs are excluded from the fair-use count;
  - basic prompt moderation (`lib/moderation.js`): blocklist + a
    no-real-people rule (research §5.3 floor, not the finished launch system).
- **fal.ai integration wired behind the queue** (`lib/queue.js` → fal queue
  API: submit, poll, fetch result; copies the finished file into Cloudflare R2
  when R2 is configured, because provider URLs are not a delivery strategy).
  The API key is read from the `FAL_KEY` environment variable.
- **Stripe checkout for the $49/mo subscription, test-mode wiring complete**:
  checkout session creation, a server-verified return/confirm path, and a
  webhook (`/api/stripe/webhook`) handling subscription lifecycle. When Stripe
  is configured, generation requires an active subscription; before that,
  access is open demo access and the UI says so.

## What runs in DEMO mode (and why)

No funded fal.ai account exists yet, so **demo mode is the current state**
(the app auto-detects: no `FAL_KEY` → demo). In demo mode:

- Renders are **simulated end-to-end**: jobs transition queued → rendering
  (progress steps) → done, and the gallery plays a clearly-labeled placeholder
  clip (`public/demo-render.mp4`, burned-in "DEMO RENDER" text). A banner on
  every page and DEMO badges on every demo job say exactly that.
- **Accounts/jobs use a local JSON store** (`.data/` locally; ephemeral `/tmp`
  on Vercel — data does not survive redeploys there until Supabase is wired).
- **No Stripe keys exist**, so no checkout can run and nothing can be charged.
- **$0 has been spent.** No paid tiers, no funded APIs, no domains.

To run it: `npm install && npm run build && npm start` (or `npm run dev`).

## Deployment status

**Vercel: LIVE** (see Deployment state above). The earlier Replit attempt
and Vercel-connector block are history; the GitHub route
(`fdevinscott-source/flatreel` → Vercel project `flatreel-app`) is the
deploy path, and pushes to `main` auto-deploy. The 2026-12-24 local build
(image upload + Supabase audit fixes) is deliberately **not pushed yet** —
it ships Christmas Day as part of the launch pastes.

## App route (added 2026-12-25, at Devin's direction)

Devin approved both steps on 2026-12-25: (1) FlatReel as an installable
app (PWA), and (2) prepping Google Play + Apple App Store listings under
**his own** developer accounts (fees approved: Play **$25 one-time**, Apple
**$99/year** — accounts are his, created by his hand; nothing signed up,
paid, or submitted yet).

**PWA — DEPLOYED 2026-12-25** (commit
`496ac90883a95c89c5bc38b873f1d3bc79a98a94`, pushed ~12:03 CT after the
render run finished; verified live the same day: site loads,
`/manifest.webmanifest` serves name FlatReel + standalone display,
`/icons/icon-192.png` returns a real 192×192 PNG, dashboard loads).
Pushed via the snapshot flow:
`app/layout.js`, `app/manifest.js`, `app/icons/[file]/route.js`,
`lib/icon-data.js`, `README.md`.

- `app/manifest.js` — web app manifest (standalone display, brand colors
  `#0b0e14`), auto-linked by Next at `/manifest.webmanifest`.
- Icons — the project had no logo image (the brand is a text wordmark), so
  the icon was built from the brand: a rounded play glyph in the
  `#6d5cff → #00c2a8` gradient on `#0b0e14`. Because snapshot pushes carry
  UTF-8 text only (no binaries), the PNGs (192 / 512 / maskable-512 /
  apple-touch 180) are embedded base64 in `lib/icon-data.js` and served by
  `app/icons/[file]/route.js` — the same pattern as the demo clip.
- `app/layout.js` gained `metadata.icons`, `appleWebApp`, and a `viewport`
  export with `themeColor` — additive only; every route/behavior untouched.
- Verified: `npm test` 11/11, production build green (routes
  `/manifest.webmanifest` + `/icons/[file]` present), local production
  server smoke test (manifest JSON correct, icon route returns a real
  192×192 PNG, unknown icon 404s, homepage head carries theme-color +
  manifest + apple-touch-icon links).

**Store prep — `app-store-prep/`** (local package, not deployed):
`listing-copy.md` (both stores' copy, keywords, categories, content-rating
expectations, asset spec), `devin-hand-checklist.md` (his account steps,
the in-app-billing decision, Apple Guideline 4.2 native-touch list, build
requirements), `assets/` (store icon 1024, Play icon 512, Play feature
graphic 1024×500 — all generated from the brand mark).

**Capacitor:** `@capacitor/core` + `@capacitor/cli` 9.2.1 installed as
devDependencies and `capacitor.config.json` written (`com.flatreel.app`,
loads the live site) — local prep only; `package.json`/`package-lock.json`
changes are deliberately **not** part of the PWA deploy push. Platform
folders were **not** added at prep time (no JDK/Android SDK on this VM
then). **Superseded 2026-12-26:** the Android package was built here via
the Bubblewrap TWA route — see the next section. Capacitor remains the
fallback route and the iOS route (still needs a Mac).

## Android App Bundle — BUILT 2026-12-26 (Bubblewrap TWA route)

Devin queued this build right after the Scenes build; it ran the same
day. **Route used: Bubblewrap CLI (Google's free `@bubblewrap/cli`
1.28.1) against the live PWA manifest** — route 1 of the free-first
plan; the Capacitor fallback was not needed. The app is **sign-in-only**
(Devin's decision 2026-12-26): subscriptions stay on web Stripe, **no
Google Play Billing**.

- **Artifacts** (originals in `android-twa/`, copies in
  `app-store-prep/`):
  - `app-release-bundle.aab` — **1,150,880 bytes** — the Play upload
    artifact (signed with the upload key).
  - `app-release-signed.apk` — 1,075,246 bytes — signed APK (sideload
    testing / proof; Play takes the AAB).
- **Verified 2026-12-26** with bundletool 1.17.2 + aapt2:
  `bundletool validate` passes; AAB signature verifies (jarsigner);
  base manifest reads package **`com.flatreel.app`**, **versionCode 1**,
  **versionName 1.0**, minSdk 24, **targetSdk 36**; resources read
  appName/launcherName "FlatReel", launchUrl
  `https://flatreel-app.vercel.app/`, webManifestUrl
  `https://flatreel-app.vercel.app/manifest.webmanifest`,
  assetStatements site `https://flatreel-app.vercel.app`. The signed
  APK's signer certificate SHA-256 matches the upload keystore exactly.
- **Signing:** NEW upload keystore generated for this build —
  `app-store-prep/flatreel-upload.keystore`, alias `flatreel-upload`,
  RSA 2048, valid to 2054. SHA-256 certificate fingerprint:
  `16:BD:86:82:74:70:AC:C4:DC:52:82:2B:51:96:A7:31:82:D1:DC:E0:1B:36:B8:7D:87:1C:F2:4C:ED:E0:DE:E9`.
  Passwords live ONLY in `app-store-prep/keystore-credentials.txt`
  (mode 600) — never in this README, chat, or git. Note: the keystore is
  PKCS12, so the private key is protected by the **same** password as
  the keystore (JDK keytool ignores a distinct `-keypass` for PKCS12);
  the credentials file records this. Play App Signing will hold the
  final app signing key; this is the upload key.
- **Toolchain** (all user-space under `~/workspace/tools/`, free
  official sources): Temurin OpenJDK 17.0.21.1
  (`tools/android-toolchain/jdk17`), Android SDK
  (`tools/android-toolchain/android-sdk`: platforms 34/35/36,
  build-tools 34.0.0/35.0.0/36.1.0, cmdline-tools 11076708),
  `@bubblewrap/cli` (`tools/bubblewrap-cli`), bundletool 1.17.2
  (`tools/android-toolchain/downloads/`). Bubblewrap project:
  `android-twa/` (AGP 8.9.1, Gradle 8.11.1).
- **Sandbox build workarounds** (needed only because of this VM's
  egress proxy; a normal machine needs none of them): Java TLS to
  Maven Central fails through the sandbox proxy (curl works), so all
  Gradle dependencies were pre-seeded with curl into
  `android-twa/local-repo/` (a file Maven repo listed first in
  `android-twa/build.gradle`); `gradle.properties` pins
  `-Djava.net.preferIPv4Stack=true` + daemon off (Java↔Java loopback
  is black-holed on dual-stack here); the template's dead `jcenter()`
  was replaced with `mavenCentral()`; versionName was pinned to "1.0"
  by hand-editing `twa-manifest.json` + `manifest-checksum.txt`
  (Bubblewrap's update flow auto-increments versionCode — set versions
  explicitly on future builds).
- **Next steps are Devin's hand in the Play Console** — exact list in
  `app-store-prep/devin-hand-checklist.md` §2 (create app → upload AAB
  to the closed test track → 12 testers × 14 days → production).
  **One technical follow-up after upload:** enroll in Play App Signing
  (default), take the **Play App Signing** SHA-256 fingerprint from the
  Console, and publish `/.well-known/assetlinks.json` for package
  `com.flatreel.app` on the site with it — until then the TWA shows a
  browser URL bar instead of running fullscreen (the upload-key
  fingerprint alone does not validate once Play re-signs).

## Lane boost + stuck-job sweep (DEPLOYED 2026-12-25)

Two queue changes, built and tested locally at Devin's direction on
2026-12-25 and **deployed 2026-12-25** in commit
`496ac90883a95c89c5bc38b873f1d3bc79a98a94` (~12:03 CT, after the 24-job
customer-path render run through the live app finished), together with
the PWA update above; verified live the same day. Files: `lib/config.js`,
`lib/store.js`, `lib/queue.js`, `app/api/jobs/route.js`,
`scripts/test-mapping.mjs`, `scripts/test-queue.mjs`, `README.md`.

- **Concurrency 1 → 2 per user.** `LANE.concurrencyPerUser` is now 2 and
  the queue guard counts a user's rendering jobs against it (previously a
  boolean any-render check). Nothing else about the lane changed:
  fair-use delay tiers (0/30/90/240s), 720p / ≤10s caps, models, and
  pricing are untouched.
- **Stuck-job sweep.** `sweepStuckJobs` in `lib/queue.js` runs at the top
  of every `kickQueue` (and the jobs poll route now kicks when a job is
  rendering, not only queued, so a lone stuck job still gets swept): a
  job still `rendering` more than 10 minutes after it started is marked
  `failed` with "Timed out — no progress for 10 minutes" and the lane
  advances. Found live 2026-12-25: a render sat at progress 55 for 51
  minutes after its poller died and blocked every job queued behind it.
  The jobs table has no `updated_at` column, so the sweep keys off
  `started_at` — sound because a live render is always polled to
  completion or to the render path's own 10-minute deadline; a row still
  rendering past that has no living poller. Failed jobs never count
  against the user, as before.
- Local proof: `npm test` 12/12 — the mapping harness plus queue proofs
  in `scripts/test-queue.mjs` (two concurrent renders allowed, third
  waits, cap is per-user, fair-use wait still gates, stale render swept
  at the 10-minute threshold, fresh render untouched, swept lane frees
  the next queued job).

## 55% stall — root cause and fix (DEPLOYED 2026-12-25)

The lane-boost deploy above would have shipped the sweep, but the full
23-job customer-path run on 2026-12-25 showed the sweep alone was not
enough: **10 of 23 jobs stalled at `status='rendering', progress=55,
error=NULL` and never moved again** (one sat 50+ minutes). Each recovered
only by being manually marked failed in the database; on re-submission,
5 of the 10 completed and 5 stalled at exactly 55 again.

**Root cause.** Progress 55 is written in exactly one place:
`runFal`'s poll loop in `lib/queue.js` sets it on every provider
`IN_PROGRESS` status. That loop — submit, poll every 5s, fetch the
result — runs entirely inside the single serverless invocation that
started the job (`POST /api/jobs` → `after(kickQueue)` →
`processJob` → `runFal`). Three facts combine to kill it:

- `app/api/jobs/route.js` exports `maxDuration = 300` — the platform
  kills the invocation at **300 seconds**.
- `runFal`'s own internal deadline is **10 minutes (600s)** — longer
  than the invocation can possibly live, so its timeout-and-fail path
  can *never* execute in production. There is no error, no rejection,
  no log: the process simply stops existing mid-loop, right after
  writing progress 55.
- Nothing else ever re-checks a `rendering` job. `kickQueue` only picks
  up `queued` jobs, so the orphaned row had no living writer — which is
  why a database edit by hand was the only recovery.

So any render whose provider-side time (fal queue wait + render) ran
past ~5 minutes lost its poller and froze at 55; renders that finished
inside the window completed normally. A 23-job batch congested fal
enough that ~half the renders crossed 5 minutes — and crossed it again
on re-submission. Deterministic, not flaky.

**Fix.** Job state no longer depends on any invocation staying alive.
`sweepStuckJobs` (already running at the top of every `kickQueue`, and
the dashboard polls `/api/jobs` every 3 seconds) now reconciles a
stale `rendering` job against the provider's real status before
failing it. The submit stored `provider_request_id` on the job row;
fal's status/result URLs rebuild from it (`falStatusUrl` /
`falResultUrl` in `lib/fal.js`):

- Provider **COMPLETED** → the result is fetched (same
  `deliverFalResult` path `runFal` uses, R2 copy included) and the job
  is marked **done** — the finished render is recovered, not thrown
  away. This is the case the plain sweep got wrong: fal had finished
  most of the stalled renders; only our poller was dead.
- Provider **failed** (including COMPLETED-with-error, parsed by the
  shared `falStatusFailure`) → job marked failed with the provider's
  own error text.
- Provider **still working**, or our status check itself fails → job
  left rendering and re-checked on the next kick — bounded by a hard
  cap (`RECOVERY_HARD_CAP_MS`, 30 minutes from start): past that, the
  job fails visibly with the sweep's timeout error no matter what the
  provider claims.
- No provider request to check (demo jobs, deaths before submit) →
  unchanged: failed at the 10-minute mark, as the sweep already did.

Files changed: `lib/queue.js` (recovery in `sweepStuckJobs`,
`recoverFromProvider`, `runFal` refactored onto the shared helpers),
`lib/fal.js` (`falStatusUrl`, `falResultUrl`, `extractFalVideoUrl`,
`falStatusFailure`), `scripts/test-recovery.mjs` (new), and
`scripts/test-mapping.mjs` (helper checks + recovery subprocess).
Local proof: `npm test` 16/16, including 9 recovery proofs against a
mocked fal (no network, $0): recovery-to-done with the provider's URL,
provider-error failures, IN_PROGRESS → later completion recovered,
hard-cap failure, status-check-outage tolerance, and an end-to-end
`kickQueue` that recovers a 51-minute stuck job and drains the queue
behind it. Shipped in the same deploy as the PWA update and the lane
boost + sweep above (commit
`496ac90883a95c89c5bc38b873f1d3bc79a98a94`, 2026-12-25 ~12:03 CT);
verified live the same day.

## Two-render copy fix (DEPLOYED 2026-12-25 evening)

Devin approved ("Ship the two-render copy fix now," 2026-12-25 ~20:20 CT)
aligning the public copy with the lane boost that had already deployed in
`496ac908`: the landing page and site footer still said "one render at a
time" even though the Relaxed Lane has run 2 concurrent renders per user
since that morning. Copy only — price, fair-use pacing, models, and trial
terms untouched. Files: `app/page.js` (Relaxed Lane card heading + body,
price list, "Is it really unlimited?" FAQ answer) and `app/layout.js`
(site footer). Shipped in commit
`907542bbf61d53ec3defbb72d48f9e009858623c`; `npm test` 16/16 before the
push. Verified live as a stranger the same evening: "Two renders at a
time" present, "one render" appears nowhere on the landing page. The
Play listing copy (`app-store-prep/listing-copy.md`, local only) got the
same swap. Still carrying the old line, outside this sweep's scope:
`app/dashboard/page.js` (2 spots) and `app/terms/page.js` (1 spot) —
flagged for Devin's word before any edit, the Terms line especially.

## Server worker + atomic job claim (Phase A — DEPLOYED 2026-12-26; Phase B live the same night)

The render-poller migration the Scenes spec priced as Phase 5, built
foundation-first at Devin's direction ("do it right and triple check
your work") after the Contabo VPS (vmi3875412) was proven reachable by
SSH key on 2026-12-26. Shipped in commit
`4a8ba5acbcd93cbace5c218db04c85b163ef9f27`; `npm test` **18/18**.

- **Atomic job claim (`store.claimJob`).** Until now the only
  double-processing guard was an in-process boolean in `lib/queue.js`,
  which cannot span processes — a second poller could have picked the
  same queued job and double-submitted it to fal (a double bill). The
  claim is a conditional transition `queued → rendering`: on Supabase,
  one `UPDATE ... WHERE id = ? AND status = 'queued'` (atomic in
  Postgres; no schema change — `status` + `started_at` already carry
  the claim); on the local JSON backend, an await-free check-and-set.
  Exactly one claimer gets the row; everyone else gets null.
  `kickQueue` now claims before running, and the render lifecycle
  itself was extracted unchanged into the exported `runClaimedJob`,
  shared by the Vercel drain and the worker so they cannot drift.
- **The worker (`worker/`).** A long-running Node process for the VPS:
  polls the jobs table, claims atomically, runs `runClaimedJob` (no
  300s invocation cap — the 55%-stall class retired at the root for
  jobs it owns), and runs the same stuck-job sweep on a 30s interval
  as a safety net. Config is env-only (`SUPABASE_URL` /
  `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FAL_KEY`,
  optional `R2_*` + `WORKER_*` tuning); it refuses to start with
  missing env (one clear log line, exit 1) and `--dry-config` checks
  presence without printing values. systemd unit:
  `worker/flatreel-worker.service`. Full runbook: `worker/README.md`.
- **Behavior with only the Vercel poller running is unchanged** — the
  claim writes exactly the render-start row the serial drain always
  wrote (status rendering, progress 5, started_at), and all 16
  pre-existing checks pass untouched alongside the new ones.
- **Tests:** `scripts/test-claim.mjs` (5 proofs: claim shape, second
  claim null, same-tick race → exactly one winner, done/unknown null,
  lane accounting) and `scripts/test-worker.mjs` (4 proofs: drain to
  done with one submit per job; **two racing workers, 4 jobs, exactly
  4 submits**; provider failure settles failed with its error;
  `--dry-config` exit codes + no value leakage), both wired into
  `npm test` the same way as the queue/recovery suites.
- **Box staging (Phase A):** worker code + production deps installed
  at `/opt/flatreel-worker` on the VPS, unit installed and
  `systemd-analyze verify`-clean.
- **Phase B (DONE Dec 26, 2026, parent-executed):** env placed at
  `/etc/flatreel-worker.env` (mode 600; dedicated fal key "FlatReel
  Worker"), box upgraded to Node v22, service enabled + active, proof
  render claimed in 1.4s and settled done. Retiring the Vercel
  `after(kickQueue)` kicks remains a separate decision.

## Scenes — multi-scene projects + stitching (BUILT 2026-12-26; migration pending)

Devin approved the build ("Build it now") off `scenes-spec.md`. A
**project** is an ordered set of **scenes**; each scene renders as an
ordinary job through the one creation path (`lib/create-render.js`,
extracted from the jobs route — moderation, validation, fair-use
readyAt, billing all identical), and the box worker stitches the
finished clips into one film.

- **Data:** `projects` + `project_scenes` tables and a nullable
  `jobs.project_scene_id` link, in `supabase/schema.sql` (canonical)
  and `supabase/scenes-migration.sql` (standalone migration for the
  live database — **parent applies it; until then the Projects API
  answers 503 "Projects are not available yet." and ordinary renders
  are unaffected**: `jobToRow` omits the new column while it is null).
- **Caps (server-side):** 30 scenes/project, 300s total requested
  duration; stitched output hard-capped at 330s probed.
- **Status is derived, never stored:** draft / building / rendering /
  partial / ready, with the stitch overlay (stitching / stitched /
  stitch-failed + reason).
- **Stitch (worker):** atomic claim, one ffmpeg pass — per-clip
  head-trim (500ms for image-to-video scenes — kills the input-photo
  leak; 0 for text), conform to 1280×720/24fps with full re-encode,
  audio normalized (silence synthesized for silent clips) — output to
  the private Supabase Storage bucket `projects`, **retained 30 days**
  (sweep deletes the file and clears the output fields; download route
  answers 410 after expiry). Failures settle `stitch_status='failed'`
  with the reason — never a silent hang. Runbook: `worker/README.md`.
- **UI:** dashboard Projects panel + `/dashboard/projects/[id]` builder
  (add/edit/reorder scenes with prompt, model, duration, optional
  start image; Render all / per-scene render; live per-scene status;
  stitch + download). The shared render form was extracted to
  `app/dashboard/render-form.js`; the dashboard's two stale "one render
  at a time" lines now say two (the Terms page line is unchanged —
  Devin's call).
- **Tests:** `scripts/test-scenes.mjs` (12 proofs: store CRUD, caps,
  head-trim defaults, roll-up matrix, stitch claim race, fan-out
  through the creation path incl. fair-use stagger, demo stitch
  end-to-end, stitch-arg construction, and a **real ffmpeg stitch** of
  two synthetic mixed-spec clips) + 4 new mapping checks (schema parity
  between schema.sql and the migration; project/scene/job mapper
  round-trips). `npm test` **23/23**. A demo-mode HTTP smoke test ran
  the whole flow (signup → project → scenes → render → ready → stitch
  → download redirect) against the production build.
- **Phase C (parent):** apply `supabase/scenes-migration.sql` in the
  Supabase dashboard, then run the live end-to-end stitched proof
  through the front door with the native-fps join audit.

## Inline project create/rename forms (DEPLOYED 2026-12-27)

Devin's order ("Fix it") after the "Put Your Guns Down" front-door build
hit the known snag: the dashboard "New project" button and the project
page's rename both used native `window.prompt()`, which browser
automation cannot type into and which reads as unfinished to customers.
Both are now real inline forms; the API calls are identical to the
prompt flow (POST `/api/projects` with the trimmed title, then navigate
to the new project; PATCH `/api/projects/[id]` with the trimmed title).

- **Dashboard:** "New project" swaps in place for a labeled title input
  (`maxLength` 120, matching the API's 1–120 rule) with Create project /
  Cancel; submit is disabled on an empty title, matching prompt-cancel
  behavior; success navigates to the new project exactly as before.
- **Project page:** "Rename" turns the title into a prefilled input with
  Save / Cancel; saving an empty or unchanged title just closes the
  editor (the prompt flow's no-op); a failed save leaves the editor
  open with the error shown.
- Styling reuses the app's own classes (`.field`, `.btn`, `.btn.small`,
  `.scene-actions`) — no new design language, no other UI or copy
  changes.
- **Remaining native dialogs (reported, deliberately untouched — not
  part of create/rename):** `window.confirm` for delete-scene and
  delete-project on the project page.
- Verified: `npm test` 23/23, production build green.

## Gates that need Devin's call (Christmas Day, Fri 2026-12-25)

| # | Gate | What it unlocks | Cost |
|---|------|-----------------|------|
| 1 | **Create a Supabase project** (free tier), run `supabase/schema.sql`, set `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` + `SESSION_SECRET` in Vercel | Durable accounts/jobs, Supabase Auth, image-upload storage (fixes the persistence defect) | $0 (free tier) |
| 2 | **Load $25 fal.ai balance** (`FAL_KEY` already set in Vercel) | Real generation, text + image (leaves demo mode) | $25 prepaid; wholesale ≈ $0.03–$0.10/generated second in-lane |
| 3 | **Stripe live keys**: `STRIPE_SECRET_KEY` (sk_live_…) + register webhook → `STRIPE_WEBHOOK_SECRET` | Real $49/mo charges; generation then requires an active subscription | 2.9% + $0.30 per charge |
| 4 | **Push the 2026-12-24 build** to GitHub `main` | Image upload + fixes go live on Vercel | $0 |
| 5 | **Cloudflare R2 bucket** + `R2_*` env vars (optional, later) | Finished videos from our own storage instead of fal URLs | $0 (free tier) |
| 6 | **Custom domain** (optional, later) | A real home instead of `*.vercel.app` | ≈ $12/year |
| 7 | **Final product name** | Replaces the "FlatReel" working title (one edit in `lib/config.js`) | $0 |

Vercel's $10 Pro bundle stays **unpaid per Devin's 2026-12-24 decision**
(retry Dec 26; the card needs headroom over the charge for the 50¢
verification bite). Price stays **$49 founding, locked**.

Also before any public launch (research §5.3, non-negotiable): automated
content moderation beyond the starter blocklist (uploaded images currently
rely on fal's safety checker, left ON, plus the prompt blocklist), DMCA
agent + takedown process, 18+ gating, and a human review path. fal's terms
put end-user content liability on the operator. Known queue limit: one
server invocation drains jobs serially across users (per-user one-at-a-time
is enforced; cross-user parallelism is a later build).

## Running-cost picture

- **At 0 subscribers: $0/month.** Vercel Hobby, Supabase free, R2 free tier,
  Stripe charges nothing without transactions, fal charges nothing without
  renders. (The research's ~$25/mo "lights on" figure assumed paid tiers;
  free-first, we are at zero until a gate above is deliberately opened.)
- At 100 subscribers the research models ~$50–150/mo hosting/storage and
  $1,500–3,500/mo generation COGS **with the guardrails on** — without them,
  that line goes negative. The guardrails are the business.

## Layout

```
app/            pages (landing, login, signup, dashboard) + API routes
lib/config.js   product name, price, lane guardrails, model list, env detection
lib/queue.js    render queue: one-at-a-time, fair-use readyAt, fal + demo runners, R2 copy
lib/fal.js      fal request shaping per model (verified endpoints/params, duration mapping)
lib/images.js   image upload validation + storage (Supabase Storage / local demo)
lib/public-job.js  client-safe job shape (storage refs never leak)
lib/fairuse.js  progressive slowdown tiers
lib/moderation.js  starter prompt blocklist + no-real-people rule
lib/store.js    data layer: Supabase backend or local JSON backend
lib/auth.js     signed session cookies
lib/billing.js  subscription gate + Stripe client
supabase/schema.sql  profiles + jobs tables + private uploads bucket (RLS on, service-role only)
scripts/test-mapping.mjs  local proof harness: schema↔store mapping, fal params, image validation (npm test)
.env.example    every env var, all optional in demo mode
```

**Hero background video (DEPLOYED 2026-12-26)** — at Devin's direction
("our background is too dull — add a moving picture behind it"), the landing
hero now plays an ambient background video: FlatReel's own worker proof
render (red barn at sunrise, fog rolling over the field), crossfade-looped
to 9.125s at 1280×720, no audio, 788 KB. Chosen over the soccer-ball first
render (too literal/bright) and the daytime barn i2v test (beautiful but
busy) — the fog clip is the cinematic one and its palette survives a dark
shade with text on top. Mechanics follow the house pattern for binaries:
the MP4 + poster JPG live locally at `public/hero-bg.mp4` / `public/hero-bg.jpg`
but ride the deploy as base64 in `lib/hero-media-data.js`, served by
`app/api/hero/[file]/route.js` (Range requests supported for the MP4).
IMPORTANT format note: each payload is a SINGLE one-line string literal —
a wrapped `+` concatenation of thousands of chunks segfaults the Next
build worker on small VMs (found the hard way, 2026-12-26). The hero is
full-bleed with a dark gradient shade (`.hero-shade`) so headline/pricing
copy stays readable — verified against the clip's brightest frame — and
`prefers-reduced-motion` swaps the video for the poster still. Small print
in the hero: "This background was made with FlatReel." Dashboard and all
other pages untouched. Verified: `npm test` 23/23, production build green,
local production smoke test (media routes byte-identical, Range 206,
unknown file 404), live stranger check after deploy.

## Vertical text-to-video — 9:16 first-class + default (BUILT 2026-12-29)

Devin's first creator-first build ("Fix it"): text-to-video rendered
16:9 landscape ONLY — `lib/fal.js` hardcoded `aspect_ratio: '16:9'` for
Wan and Veo, Hailuo has no aspect parameter, and the form offered no
choice — so a creator's beach ad shipped wide instead of tall. Aspect
support re-verified against the fal API schema pages 2026-12-29:
**Veo 3.1 Lite** `aspect_ratio` ∈ {16:9, 9:16}; **Wan 2.5** ∈ {16:9,
9:16, 1:1} (lane offers the two); **Hailuo 2.3 Standard** has NO aspect
(or resolution) parameter — t2v is fixed 768p landscape, no vertical
exists to map to.

- **Form** (`app/dashboard/render-form.js`): a Frame selector — "9:16 —
  Vertical (TikTok / Reels / Shorts)" (the default) and "16:9 —
  Landscape (YouTube / web)" — disabled when a starting image is
  attached (image-to-video follows the image's frame, as before). With
  Hailuo picked for a text render, the form warns in plain words that
  the clip comes out landscape whatever frame is picked, and Hailuo's
  model blurb now says "landscape only". The project scene editor hides
  the selector (`showAspect={false}`): scenes keep rendering 16:9
  because the stitch conforms to a landscape frame.
- **Plumbing**: form → `POST /api/jobs` (`aspectRatio`, multipart or
  JSON) → `lib/create-render.js` (validates against `LANE.aspects`;
  loose renders default to `LANE.defaultAspect` = '9:16', scene renders
  to '16:9', image jobs store null) → persisted on the job
  (`jobs.aspect_ratio`) → `lib/fal.js` sends the stored aspect for Wan /
  Veo text renders; an unrecognized or missing value falls back to
  9:16. The Veo speech logic (`generate_audio`), lane limits, pricing,
  moderation, and all image-to-video behavior are untouched.
- **Migration state**: `supabase/aspect-migration.sql` adds the column
  (also folded into `supabase/schema.sql`). Until it is applied in the
  Supabase SQL editor, `store.createJob` retries a rejected insert
  without `aspect_ratio` and the job renders at the 9:16 default — the
  only pre-migration loss is the record of a non-default (16:9) pick.
  Applying the migration changes no behavior; it turns the record on.
- **Tests**: `npm test` 25/25 — mapper round-trip incl. aspect, the
  omit-when-unset guard, per-model aspect mapping (default 9:16,
  explicit 16:9 honored, out-of-lane value clamped, Hailuo sends
  nothing, image jobs send nothing), speech checks unchanged.
- **Deployment + proof (2026-12-29)**: web pushed to GitHub `main`
  commit `72bd641c9d72150d8e8200412936190cb59661f0` (Vercel auto-deploy
  verified live: `/api/config` serves `aspects: ["9:16","16:9"]`,
  `defaultAspect: "9:16"`); worker lib files updated on the Contabo
  box (backups `*.bak-20261229-aspect`), `flatreel-worker` restarted
  and active. Proof render through the production creation path
  (`lib/create-render.js`, owner account, Veo 3.1 Lite, 5s lane,
  aspectRatio '9:16', plain prompt → silent lane): job
  `6f30ffad-71fa-4353-a027-e3e02898f265` settled **done**; ffprobe of
  the finished file reads **720×1280**, 24 fps, 6.0s — true vertical,
  not letterboxed landscape. Note the job row itself shows
  `aspect_ratio` was NOT recorded on it: the live column does not exist
  yet, so the createJob retry bridge carried the render and the fal
  call used the 9:16 default. **Remaining step (Devin's hand, one
  paste): run `supabase/aspect-migration.sql` in the Supabase SQL
  editor** to start recording non-default picks.

## Proof gallery — "Made with FlatReel" (BUILT 2026-12-29)

The deep dive's #1 conversion lever (a video product with no videos on its
landing page) closed with the only honest proof available: the two ads
genuinely rendered end to end on FlatReel that morning and posted publicly
by the founder the same day. A **"Made with FlatReel"** section now sits
between the hero and pricing on the landing page (`app/page.js`, `#made`):

- **Beach walk ad** — text-to-video, Veo 3.1 Lite. Caption prints the real
  prompt (coral-red two-piece, walk away down the shoreline, look back,
  "Yeah. You can do this on FlatReel.") under a "Use this prompt" label.
- **From one photo: gym flex** — image-to-video, Wan 2.5, from the
  founder's own portrait. Caption says plainly the photo was a portrait
  and the prompt supplied the gym, the physique, the flex, and the line
  ("Hell yeah... FlatReel is for real."). Vertical, kept vertical.
- No metrics, view counts, or testimonials — none exist yet, so none are
  claimed. Only: made on FlatReel, the real models, the real prompts.

**Hosting follows the hero pattern** (snapshot push carries text only):
web copies of the finals ride as base64 in `lib/gallery-media-data.js`
(single one-line string literals) and are served with Range support by
`app/api/gallery/[file]/route.js` (allowlist: `regina-beach.mp4/.jpg`,
`gym-flex.mp4/.jpg`). Local copies also sit in `public/gallery-*` for
reference. Transcodes: Regina 960×540 CRF 27, 2.1 MB (final is 1280×720,
10 MB); Gym 540×810 CRF 27, 702 KB (final is 784×1176, 5.6 MB) — the
vertical clip was scaled, never cropped. Posters are frames from the
finals (Regina's look-back at 5s; the gym flex at 5s). Players are native
`<video controls preload="none">` with posters, so nothing downloads
until a visitor presses play.

## Annual plan — actually purchasable (BUILT + DEPLOYED 2026-12-29)

The other Muse's billing audit caught a real one, and the owner confirmed
the fix ("Fix it"): the landing page advertised an annual plan as
fineprint — "Annual plan at launch: $468/year ($39/mo)" — and
`/api/config` served `annualPriceUsd: 468`, but **no purchase path
existed**. The dashboard's subscribe button sent no plan and the
checkout route hardcoded the $49 monthly inline `price_data`; annual
could not be bought through any path. Now it can:

- **`lib/billing.js`** — `CHECKOUT_PLANS` + `checkoutPlanFor()`: the two
  inline `price_data` specs (monthly 4900¢ / interval `month`; annual
  46800¢ / interval `year`), built from `PRICE_USD` / `ANNUAL_PRICE_USD`
  the same way the monthly path always worked — no pre-created Stripe
  prices. Unknown plan names resolve to null.
- **Checkout route** — accepts `{ plan }` (default `monthly`, so the old
  no-body call is unchanged), refuses an unknown plan with 400 *before*
  any Stripe customer is created, stamps `metadata.plan`, and applies
  the same `TRIAL_DAYS` (3) trial to both plans.
- **Dashboard** — the trial panel offers both buttons ("Start 3-day
  free trial — $49/month" and "Go annual — $468/year"). Arriving with
  `?plan=annual` makes the annual button primary.
- **Signup** threads `?plan=annual` through to the dashboard and names
  the annual plan on the card.
- **Landing** — the pricing card carries a real annual CTA ("Go annual
  — $468/year" → `/signup?plan=annual`); the fineprint no longer says
  "at launch" and names the same 3-day trial.
- **Tests**: `npm test` **27/27** (2 new billing checks: plan specs +
  unknown-plan refusal); production build green.
- **Live proof (2026-12-29, non-charging)**: pushed as commit
  `08230259e2fd997e8605a08669d35a02b53d6c3c`, Vercel auto-deployed; the
  landing page serves the annual CTA + corrected fineprint. Through the
  production API on the Play reviewer account: `POST
  /api/stripe/checkout {plan:'annual'}` → **200 with a live
  checkout.stripe.com session URL** (`cs_live_…`); `{plan:'monthly'}`
  and the no-body default → 200 as before; `{plan:'weekly'}` → **400
  "Unknown plan."** Creating a session charges nobody — no payment was
  completed. Stated plainly: the hosted page's rendered amounts could
  not be machine-read (Stripe Checkout is a JS app and the text fetch
  returned nothing readable), and reading the session back from
  Stripe's API would take the live secret key, which was not pulled —
  the $468/year + 3-day-trial parameters rest on the deployed code path
  and the unit tests, both verified above.

## Terms reconciliation (DEPLOYED 2026-12-29)

The Terms page (`app/terms/page.js`) had drifted from the product in
four places; all four now match the live record, and the effective date
moved to December 29, 2026 per the page's own change rule. Copy only —
no behavior changed.

- **Renders at a time.** Was "one render at a time per account"; the
  lane has run `LANE.concurrencyPerUser = 2` since 2026-12-25. Now:
  "up to two renders at a time per account (further renders wait in
  queue)," with the existing fair-use pacing sentence untouched
  (`lib/fairuse.js`: waits grow past 10 / 25 / 50 renders in a day;
  failed renders are excluded from the count).
- **Both plans.** The billing section named only $49/month. It now
  names both plans ($49/month, $468/year) under the same 3-day free
  trial the checkout route applies to each (`TRIAL_DAYS`, stamped per
  plan since the annual fix above), and the service paragraph no
  longer says "one flat monthly price."
- **Cancel path — the honest one.** The Terms promised "Cancel in one
  click from your dashboard." No such control exists: there is no
  billing-portal route and no cancel control anywhere in the codebase
  (the dashboard shows subscription status only). The Terms now say
  what is actually true: cancel at any time by emailing
  fdevin@kizzyinvestments.com; cancelling stops future charges and
  access runs through the paid period. **Still overpromising, flagged
  for Devin's call, not edited here:** the landing pricing list
  ("Cancel in one click — no chatbot gauntlet"), the landing FAQ
  ("one click, no retention maze"), and the dashboard trial hint
  ("cancel before then in one click") all claim a one-click cancel
  that is not built. Either build an in-account cancel (Stripe billing
  portal) or align that copy — the Terms no longer cover for it.
- **Commercial use — strong clause, on evidence.** The Terms were
  silent; they now state commercial use is included with every plan
  (monetized social media, advertising, client work), subject to law
  and the content rules. Checked 2026-12-29 before shipping: fal —
  the actual access channel — designates all three served endpoints
  **Commercial use** on their model pages (fal-ai/veo3.1/lite,
  fal-ai/wan-25-preview, fal-ai/minimax/hailuo-2.3/standard), and
  fal's FAQ defines that badge as the model's commercial license.
  Maker terms point the same way: Google (Gemini API terms) claims no
  ownership of generated content and restricts no commercial use of
  outputs on paid access; Alibaba Cloud Model Studio terms
  (§4.48.1(e)) claim no ownership of Output (the evaluation-only
  carve-out is for trial use, not this paid route); MiniMax's Open
  Platform terms keep output ownership with the customer and set no
  non-commercial limit on API use. Caveats, stated plainly: Google's
  position is a non-claim rather than an express grant, and MiniMax's
  API terms attach an AI-content marking duty for services built on
  the API — neither restricts commercial use of the outputs. The
  landing page makes no commercial-use claim (the draft's premise
  that it did was wrong), so no landing alignment was needed.
- **Support contact unchanged:** fdevin@kizzyinvestments.com, the
  address the Terms, Privacy Policy, and store listing already
  publish. No support@flatreel.app was invented — that domain was
  registered 2026-12-29 but its email setup is not verified.

## Billing portal — self-serve manage / cancel (BUILT 2026-12-29, **DEPLOYED 2026-12-30**)

Built at the owner's direction after the Terms reconciliation flagged
that the promised one-click cancel did not exist. It was graded PASS
by Tasha and she gave the ship word on 2026-12-29 — but it did **not**
ship then: a later status wrongly called it deployed, and the
2026-12-30 parser deploy proved by remote blob SHAs that this change
set was still local-only. **The actual ship is the 2026-12-30 deploy
recorded at the end of this section.** Until that deploy, the live
landing page promised "Cancel in one click" while the live Terms said
cancel by email; this deploy closes that contradiction.

- **Route** `app/api/stripe/portal/route.js` — thin adapter: session →
  user → `resolveBillingPortal` (`lib/billing.js`), which creates a
  Stripe Billing Portal session for the user's stored
  `stripeCustomerId` with `return_url` = the dashboard. Every refusal is
  a clean JSON error, never a crash: signed-out 401, billing unwired
  400, no Stripe customer yet 400 ("No billing account yet — once you
  start a subscription you can manage it here."), Stripe refusal 502
  with no raw Stripe text leaked.
- **Dashboard** — a "Subscription & billing" panel (shown when billing
  is wired and the user has a Stripe customer) with the subscription
  status and a **Manage billing / Cancel** button that POSTs the route
  and follows the returned portal URL. Styling reuses the app's own
  panel/button classes.
- **Cancellation is end-of-period, never immediate** — set by the
  portal configuration (`subscription_cancel.mode: 'at_period_end'`);
  the customer keeps access through the period they paid for.
- **Portal configuration on the live account.** The spec lives in one
  place (`portalConfigurationSpec` in `lib/billing.js`: cancel at
  period end with reasons, payment-method update on, invoice history
  on, customer update on, subscription update OFF — plan switching
  stays in our checkout, quantity off) and
  `scripts/setup-billing-portal.mjs` applies it idempotently via the
  Stripe API (reports and leaves untouched an existing default). The
  setup script has **not** been run from this sandbox — no
  `STRIPE_SECRET_KEY` is available there and the Stripe connector read
  `not_connected` at deploy time (2026-12-30) — the live key was not
  pulled, per house rule. **The configuration record is Tasha's:**
  she verified in the Stripe Dashboard on 2026-12-29 that the default
  configuration exists and matches the spec (cancel `at_period_end`
  on, payment-method update on, invoice history on, customer update
  on, subscription update off, quantity off). The 2026-12-30 live
  proof below functionally confirms an active configuration exists —
  Stripe refuses portal session creation without one — but the
  individual feature toggles rest on her Dashboard verification, not
  on a re-read from here.
- **Terms wording rides with this change** (`app/terms/page.js`): the
  cancel bullet now reads as portal-based cancel with end-of-period
  access, and the page's effective date was bumped to the actual ship
  date, **December 30, 2026**, at deploy time.
- **Landing/dashboard "one click" copy intentionally untouched** — it
  became true with this deploy (verified live below).
- **Tests at build (2026-12-29)**: `npm test` **28/28** — new
  `scripts/test-billing-portal.mjs` (7 proofs, mock Stripe, wired into
  the harness): signed-out → 401 with Stripe untouched, unwired →
  400, user-row-missing → 401, no-customer → clean 400 with no session
  created, with-customer → portal URL bound to the right customer +
  dashboard return, Stripe refusal → clean 502, and the configuration
  spec (cancel enabled at period end, card update + invoice history
  on). Production build green (`/api/stripe/portal` in the route
  table); local production smoke test: signed-out POST → 401
  `{"error":"Not logged in."}`.

**Deployment (2026-12-30, this deploy):**

- **Commit** `4e4a0b124a635fde5f54151c962703a09bb7e2c7` on GitHub
  `fdevinscott-source/flatreel` `main` (parent head `be8cc811…`,
  verified unchanged immediately before the push). Files — the portal
  change set only, nothing else riding along:
  `app/api/stripe/portal/route.js` (new), `lib/billing.js`,
  `app/dashboard/page.js`, `app/terms/page.js` (portal wording +
  effective date December 30, 2026), `scripts/setup-billing-portal.mjs`
  (new), `scripts/test-billing-portal.mjs` (new),
  `scripts/test-mapping.mjs` (portal subprocess block). Pre-push
  inventory diffed every tracked file against remote head: each local
  diff was portal-only, and the three new files were confirmed absent
  remotely. **Read-back verified: all 7 files' remote blob SHAs at
  the new commit match the local files byte-for-byte.**
- **Tests**: `npm test` **29/29** in the real tree before shipping
  (28 baseline + the parser block, portal proofs included); production
  build green, `/api/stripe/portal` in the route table.
- **Worker: no change needed.** The Contabo worker's import graph
  (`worker/index.js` → `lib/store.js`, `lib/queue.js`,
  `worker/stitch.js`) never loads `lib/billing.js`; the portal is
  app-side only. No box files touched, no restart.
- **Live verification (2026-12-30, after Vercel auto-deploy):**
  landing **HTTP 200**; signed-out `POST /api/stripe/portal` →
  **401** `{"error":"Not logged in."}` (the route exists and refuses
  correctly — before this deploy it 404'd); live `/terms` serves the
  portal cancel wording and "Effective December 30, 2026"; the
  landing page still says "Cancel in one click" — **now true**.
  **Gold proof:** signed in on the Play reviewer account
  (`fdevinscott+playreview@gmail.com` — the project's own test
  account, which carries a real Stripe customer ID, read read-only
  from the profiles table), `POST /api/stripe/portal` → **200 with a
  live `https://billing.stripe.com/p/session/…` URL**. Creating a
  portal session charges nothing, cancels nothing, and modifies no
  subscription; nothing inside the portal was opened or acted on.
  `/api/auth/me` for that session returns `billingWired: true` and
  the stored customer ID — the exact conditions under which the
  dashboard renders the "Subscription & billing" panel.
- **Honest limits:** (1) the dashboard panel's rendering in a real
  browser is **not proven** by these checks — the dashboard is a
  client component, so the panel's presence rests on the
  byte-identical shipped code, the green build, and the verified
  `/api/auth/me` conditions above. (2) The portal session's
  dashboard return was not click-followed; the `return_url` binding
  rests on the shipped code and the mock-Stripe unit proof. (3) The
  portal configuration's feature toggles were not re-read from
  Stripe here (connector `not_connected`, key not pulled) — Tasha's
  2026-12-29 Dashboard verification stands as the record, with the
  live session creation as functional corroboration.

## fal 422 plain-English errors (DEPLOYED 2026-12-30)

Tasha's first scenes on project "Tasha Facebook Introduction"
(`fb6af800-6cf0-496e-831c-76492ca8611a`) failed three of four: the Veo
3.1 Lite image-to-video jobs for scenes 1–3 (`5a1acde5`, `c017f98c`,
`36198ff2`, created 2026-12-30 11:29 UTC) settled failed while scene 4
passed. Diagnosis (investigated same day, **graded PASS by Tasha, ship
word given for the parser fix only**; full write-up in the fix
proposal `DIAGNOSIS.md`):

- **The refusal is output-side.** fal's status endpoint reports these
  requests COMPLETED with real inference time (35–42s) and no error
  fields; the result endpoint answers HTTP 422
  `content_policy_violation`, `categories: ["model_moderated"]` — the
  model's own checker withheld the finished render. fal names no
  finer reason. Same shape as the Dec 29 gym-ad Veo refusal; Tasha's
  manual re-queue of scenes 1–3 on Wan 2.5 (11:33 UTC) completed —
  Wan accepts what Veo moderates.
- **Our wording misframed it** as "Could not fetch the finished
  render," and two slices (200 chars in `deliverFalResult`, 300 in
  `friendlyError`) truncated fal's body mid-URL, dropping the
  `categories` field — the most diagnostic part. Storing more raw
  body was never an option: fal echoes the request `input` back,
  including the signed image URL, and the dashboard prints stored
  errors verbatim.

**Fix (this deploy):**

- **`lib/fal.js`** — new `falResultFailure()` / `falErrorBodyFailure()`:
  parse fal's `detail[]` and compose plain English per failure class —
  model-moderated → names the checker and points at Wan 2.5;
  input-flagged → names prompt and/or starting image plus the
  category; `no_media_generated` → plain retry guidance; unknown
  types keep fal's own `msg`. The echoed `input` is never carried
  into a stored error.
- **`lib/queue.js`** — the submit path and `deliverFalResult` try the
  parser first; only an unparseable body keeps the old wording. No
  change to successful renders, the stuck-job sweep, or billing
  (failed renders already cost the user nothing).
- **Scope limit, stated plainly:** stored errors are written at
  failure time and never re-parsed on read (`publicJob` passes
  `error` through; the dashboard prints it as stored). The three
  incident jobs keep their old truncated text — the parser improves
  every failure from this deploy onward, it does not rewrite history.
- **Auto-fallback deliberately NOT built.** Silently re-queuing a
  moderated Veo render on Wan would create a new billable render
  without the user choosing it. Tasha approved the direction —
  visible one-retry fallback (Veo moderated → retry once on Wan,
  user told, capped at one, cost/model change surfaced) — as a
  follow-up on top of this parser, not part of this deploy.

**Tests:** `npm test` **29/29** in the local tree, including one new
check block in `scripts/test-mapping.mjs` built from the three real
fal body shapes measured that morning, with an assertion that echoed
input (prompt text / signed URL) never reaches the stored message;
production build green. (The repo copy of the harness carries the
same new block; the local tree additionally carries the undeployed
billing-portal block — see that section.)

**Deployment:** web — snapshot push to GitHub `main` (Vercel
auto-deploy) with `lib/fal.js`, `lib/queue.js`,
`scripts/test-mapping.mjs`, `README.md`. Worker — `lib/fal.js` +
`lib/queue.js` copied to `/opt/flatreel-worker/lib/` on the Contabo
box (backups `*.bak-20261230-fal422`; box copies verified
byte-identical to the local post-fix files by sha256), service
restarted 2026-12-30 12:43:37 CET (MainPID 10782) and confirmed
active, clean startup in the journal.

## Content policy — Devin's line in the Terms + visible one-retry Wan fallback (DEPLOYED 2026-12-30)

Direction, Devin's own words in the main chat: 2026-12-30 05:46 CST
— "No nudity, no porn, everything else flies"; 05:52 CST — "We allow
swimsuits and bikinis." Tasha relayed the direction first; it was
held until Devin confirmed it directly, then built, **graded PASS by
Tasha, ship word given**; her sequence condition (billing-portal
deploy proof first) was met by the portal ship above. Full package:
`~/workspace/flatreel-fix-proposals/2026-12-30-content-policy/`.

- **Audit first (what our layers block beyond the providers):**
  exactly two things — the 9-term hard-protection blocklist and the
  10-name real-people list in `checkPrompt()` (`lib/moderation.js`),
  the only automated gate. No nudity/porn/swimwear/profanity
  filtering exists anywhere in our code; uploads are type/size only;
  no output scanning, no human review queue. **No moderation code
  changed** — the lists already sat exactly at the hard set, and per
  the direction no nudity/porn term blocklist was added: that line is
  carried by the Terms and the providers' own checkers. (Audit:
  `audit-report.md` in the package folder; it does not ship.)
- **Terms** (`app/terms/page.js`): the Prohibited content section now
  opens — "FlatReel does not allow nudity or pornography. Everything
  else is permitted, subject to the hard lines below: nothing
  illegal, no sexual content involving minors, no non-consensual
  content, and no deepfakes or faked likenesses of real people.
  Swimsuits and bikinis are allowed." — followed by a plain paragraph
  saying the providers run their own checkers and may refuse a render
  these terms allow, and the prohibited list gains "Nudity or
  pornography." as its first item. **Rebased onto the portal deploy's
  Terms, not the pre-portal draft:** the package's terms diff was
  generated before the portal ship, so only the Prohibited-content
  change was applied onto the current file — the portal cancel
  wording and the **December 30, 2026** effective date (today, the
  ship date) are preserved, and the final file was verified to carry
  both before shipping.
- **Visible one-retry fallback** (`lib/fal.js` + `lib/queue.js`),
  built on the parser above: `falResultFailure` is refactored onto an
  internal `analyzeFalResult()` (user-facing strings byte-identical;
  the parser tests pass unchanged) adding exported classifiers
  `falFailureKind()` / `falErrorBodyKind()` —
  `model_moderated` | `input_flagged` | `no_media_generated` |
  `provider_error` | null. Both fal throw sites (submit in `runFal`,
  result fetch in `deliverFalResult`) attach `err.falKind`.
  `wanFallbackEligible(job, err)` fires only on a `model_moderated`
  failure of a Veo 3.1 Lite job; `failureErrorWithFallback()` then
  creates ONE retry through the one creation path
  (`createRenderForUser`) with the original prompt, stored image
  reference, and duration, on Wan 2.5 — so moderation, fair-use
  pacing, and the per-day count treat it as the new billable render
  it is; billing logic untouched. For scene renders,
  `scene.currentJobId` moves to the retry, so the project view and
  the stitcher follow the Wan attempt. The failed Veo job settles
  with the parser's plain-English reason plus: "Retried once on Wan
  2.5 — a new, separately billed render on a different model. Look
  for the newest job in your list." **The cap is structural:** the
  retry is a Wan job, and Wan jobs are never eligible — a fallback
  can never fall back. Input-flagged and `no_media_generated`
  failures never trigger it. The stuck-job sweep is covered too:
  `recoverFromProvider` previously re-tried a moderated result fetch
  until the 30-minute hard cap failed the job as a "timeout"; it now
  settles moderated refusals immediately with the real reason and the
  same one-retry fallback.
- **Tests:** `npm test` **35/35** in the real tree before shipping
  (29 baseline + 6 new in `scripts/test-mapping.mjs`: every
  hard-protection term blocks; every real-people name blocks;
  bikini/thong/shirtless prompts pass — pinning that no nudity
  blocklist was added; the failure kinds classify the three real fal
  body shapes plus null/non-JSON; the fallback gate fires only on
  moderated Veo, never on other classes or non-Veo models; the Terms
  source carries the new policy line, swimwear sentence included).
  Production build green, `/terms` in the route table.

**Deployment (2026-12-30, this deploy):**

- **Web:** snapshot push to GitHub `main` (Vercel auto-deploy) with
  `lib/fal.js`, `lib/queue.js`, `scripts/test-mapping.mjs`,
  `app/terms/page.js`, `README.md` — this change set only. Pre-push
  inventory: all five files' remote blob SHAs at head `6fc8089…`
  matched the local pre-change files byte-for-byte (clean base);
  the push landed as commit `7059217e3a7a600966c4e64e6c37dfa2109c2d5e`
  and all five files' remote blob SHAs at that commit read back
  byte-for-byte identical to the local files.
- **Worker:** pre-check proved the box's `lib/fal.js` / `lib/queue.js`
  were byte-identical (sha256) to the parser deploy's post-fix files;
  backups `*.bak-20261230-policy` made; new files copied and verified
  byte-identical to the local post-fix files by sha256
  (`6f513683…` fal.js, `933b880c…` queue.js); `flatreel-worker`
  restarted 2026-12-30 12:58:51 CET — new **MainPID 10973**,
  `is-active` = **active**, journal shows a clean start ("started
  (poll 2000ms, up to 4 in flight, sweep every 30000ms)") and no
  errors since. **Stated plainly:** the old process (PID 10782) did
  not finish draining inside systemd's 90-second stop timeout and
  was SIGKILLed at 12:58:51, unlike the parser deploy's clean drain.
  Any job it held is recovered by the new process's sweep (every
  30s), which is the mechanism built for exactly that.
- **Live verification (2026-12-30, after the web push above):**
  landing page loads normally, and live `/terms` (fresh crawl
  12:40 UTC) serves the new Prohibited content opening verbatim —
  "**FlatReel does not allow nudity or pornography. Everything else
  is permitted**, subject to the hard lines below: nothing illegal,
  no sexual content involving minors, no non-consensual content, and
  no deepfakes or faked likenesses of real people. Swimsuits and
  bikinis are allowed." — followed by the provider-checker paragraph
  and "Nudity or pornography." as the prohibited list's first item;
  the portal cancel wording and "Effective December 30, 2026" are
  served on the same page. (The Vercel deployment list itself was
  not watched — the connector's team-scope authorization limit from
  the parser deploy applies here too; the evidence is the confirmed
  `main` push with byte-for-byte read-back plus the live page.)
- **Honest limit:** the fallback itself is **not proven live** — it
  fires only on a real `model_moderated` Veo failure, and no
  synthetic failure was purchased to force one. It rests on the test
  suite: the classifiers are pinned against the three real fal body
  shapes measured in the parser diagnosis, and the one-retry gate is
  pinned shut for every other failure class and every non-Veo model.

## Ad Studio page — /studio (BUILT + DEPLOYED 2026-12-31)

The done-for-you offer (Steps 1–5, graded pass by Tasha; Devin
approved): FlatReel Ad Studio makes 12 vertical video ads a month for
local businesses — $499 setup + $299/month, cancel anytime — plus
realtor listing videos at $99 per listing. Copy source of truth:
`~/workspace/flatreel-ad-studio/step5-studio-page-draft.md`, carried
onto the page verbatim (hero, proof, how it works, what you get, the
honest part, realtors, FAQ, bottom CTA). No testimonials, client
counts, or results numbers — none exist yet.

- **`app/studio/page.js`** — the page, built on the site's existing
  classes (hero, proof-grid/cards, cards, price-card, faq). Free-sample
  CTAs (hero + bottom) are `mailto:support@flatreel.app` — the live
  support alias is the intake door until a form exists.
- **Proof** — the three verified FlatReel-made pieces, playable:
  Regina beach ad and Devin gym ad reuse the existing
  `/api/gallery/...` assets; the Enodare puzzle-tee ad (Wan 2.5
  image-to-video from one product photo, rendered 2026-12-31) is
  served by the new **`app/api/studio-media/[file]/route.js`** from
  **`lib/studio-media-data.js`** — its own route/module so each media
  payload compiles separately, payloads as SINGLE string literals on
  one line (the wrapped-concatenation segfault documented in
  gallery-media-data.js applies here too — it bit during this build).
  Web copy transcoded like the other gallery copies: 588×882, H.264
  CRF 28 (709 KB) from the 784×1176 raw render; poster = frame at 1.0s.
- **Buy buttons** read their URLs from **`lib/studio-links.js`**
  (`STUDIO_PAYMENT_LINKS`) — the single place the three Stripe Payment
  Links go when created. **Stated plainly: the links do NOT exist
  yet.** The Stripe connector read `not_connected` from this sandbox
  and no Stripe secret key is available here or on the worker box
  (house rule: the live key is never pulled), so no Payment Links
  could be created in the FlatReel account. While a link is null its
  button falls back to a pre-addressed email to
  support@flatreel.app, and the page says so in a fineprint line under
  the buttons — the note disappears automatically once all three
  links are pasted in. No URL or price ID was invented.
- **`app/layout.js`** — one nav link added: "Ad Studio" → `/studio`.
  Nothing else changed; `app/api/gallery/[file]/route.js` was verified
  byte-identical to its remote blob (untouched by this deploy).
- **Tests/build:** `npm test` **35/35**; production build green —
  `/studio` prerendered static, `/api/studio-media/[file]` in the
  route table. Local production-server smoke test: `/studio` 200,
  poster 200 (14,075 B), video Range request 206, unknown file 404.
- **Deployment (2026-12-31):** snapshot push to GitHub `main` landed
  as commit `5f481e76bb25a1da7423c263d7c78f5b4cc3b1d3` (app/studio/
  page.js, app/api/studio-media/[file]/route.js, lib/studio-media-
  data.js, lib/studio-links.js, app/layout.js, README.md); all six
  remote blob SHAs read back byte-for-byte identical to local.
  **Live verification:** `flatreel-app.vercel.app/studio` serves 200
  with the hero line, the "$499 setup + $299/month · 12 ads a month ·
  Cancel anytime" line, the $99 realtor section, and the free-sample
  mailto CTAs; the Enodare poster serves 200 and its video answers
  Range requests with 206, as does the existing gallery media.
  The buy buttons currently resolve to pre-addressed support@ emails
  with the "checkout is being connected" fineprint — the Stripe
  Payment Links remain uncreated (blocker in the section above).
