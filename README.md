# FlatReel — Phase 1 MVP

**Working title.** The name lives in exactly one place: `lib/config.js`
(`PRODUCT_NAME`, overridable with `NEXT_PUBLIC_PRODUCT_NAME`). Rename = one edit.

**The product (per the research verdict, 2026-12-23):** AI video generation for
**$49/month flat. No credits.** Unlimited generations in a **Relaxed Lane** —
720p, clips up to 10 seconds, one render at a time per user, progressive
fair-use slowdown after heavy daily volume, cheap models only (MiniMax Hailuo
2.3, Wan 2.5, Veo 3.1 Lite via fal.ai). Failed generations never count against
the user. A Fast Lane (paid speed upgrade) exists in the copy as a
clearly-marked **placeholder only** — no fast-lane checkout is built.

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
