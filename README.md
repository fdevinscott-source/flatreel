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

## What is live right now

Verified end-to-end on a local production build (`npm run build` + `npm start`),
2026-12-23:

- **Landing page** selling the flat-rate / no-credits promise honestly —
  including *why* the lane is paced (full-speed unlimited has a 100% failure
  rate in this market; the report's receipts are paraphrased in the FAQ).
- **Signup / login / logout** with signed session cookies (scrypt-hashed
  passwords on the local store; Supabase Auth when Supabase is configured).
- **Subscriber dashboard**: generation form (prompt, model choice, 5s/10s
  duration), live job queue with status + progress (queued → rendering →
  done/failed), and a gallery of finished clips.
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

**Replit attempt (2026-12-23): blocked before creation.** Devin approved
Replit (granted the `apps.create` scope) after Vercel publishing proved
blocked, but `create_app_from_prompt` failed with
`requires_active_subscription` — the Replit account has **no active Replit
plan**, and Replit Agent app creation requires one. No app was created
(verified: no FlatReel app exists in the account) and **$0 was spent** —
subscribing to a Replit plan is a paid step only Devin can take
(https://replit.com/pricing). The full Replit build spec is written and
ready to re-run the moment a plan exists.

**Vercel: not yet deployed — one Devin-only step blocks it.** The Vercel account is
connected (Hobby plan, team `kizzy11`), but the connector session is authorized
for identity reads only. Every team-scoped write (create project, upload file,
create deployment) returns:

> 403 — "Not authorized: Trying to access resource under scope 'kizzy11'.
> You must re-authenticate to this scope."

Vercel's recovery path is an **authorize-team-access approval that only Devin
can complete** for the Muse Vercel connector. The moment that approval lands,
deployment is mechanical: create project `flatreel` (Next.js), upload this
folder's files, create a production deployment — no code changes needed.

## Gates that need Devin's call (nothing here is done yet)

| # | Gate | What it unlocks | Cost |
|---|------|-----------------|------|
| 1 | **Approve Vercel team access** for the Muse connector (team `kizzy11`) | The public deployment URL | $0 |
| 2 | **Fund a fal.ai account** + set `FAL_KEY` | Real generation (leaves demo mode). Pay-as-you-go, no minimum, no subscription | $0 to open; then wholesale ≈ **$0.05–$0.10 per generated second** (720p cheap models) — a heavy user's month is the real exposure; the lane guardrails are the control |
| 3 | **Create a Supabase project** (free tier), run `supabase/schema.sql`, set `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | Durable accounts/jobs + Supabase Auth (the local store is ephemeral on Vercel) | $0 (free tier) |
| 4 | **Create a Cloudflare R2 bucket** + set `R2_*` env vars | Finished videos delivered from our own storage instead of provider URLs | $0 (free tier: 10 GB storage, no egress fees) |
| 5 | **Stripe: keep test mode for now**; live mode later | Test checkout works with an `sk_test_` key ($0). **Live mode** = real $49 charges | Test: $0. Live: no monthly fee; **2.9% + $0.30 per charge** — and live mode should only flip after the moderation/DMCA basics in research §5.3 are finished |
| 6 | **Custom domain** | A real home instead of a `*.vercel.app` URL | ≈ **$12/year** |
| 7 | **Final product name** | Replaces the "FlatReel" working title (one edit in `lib/config.js`) | $0 |

Also before any public launch (research §5.3, non-negotiable): automated
content moderation beyond the starter blocklist, DMCA agent + takedown
process, 18+ gating, and a human review path. fal's terms put end-user content
liability on the operator.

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
lib/fairuse.js  progressive slowdown tiers
lib/moderation.js  starter prompt blocklist + no-real-people rule
lib/store.js    data layer: Supabase backend or local JSON backend
lib/auth.js     signed session cookies
lib/billing.js  subscription gate + Stripe client
supabase/schema.sql  profiles + jobs tables (RLS on, service-role only)
.env.example    every env var, all optional in demo mode
```
