# PROGRESS — functional Well Served site (branch `build/functional-site`)

Session: d29ad1e0-38b5-4527-958a-c6576cc373d0 · Started 2026-12-21 · Spec: `PRD.md` · Deviations: `DEVIATIONS.md`
Evidence root: `.claude/evidence/d29ad1e0-38b5-4527-958a-c6576cc373d0/build-step-<n>/`
Staging target: Worker `wellserved-staging` (wrangler `--env staging`), D1 `wellserved-staging`, R2 `wellserved-staging-files`. Production Worker `wellserved` is never deployed from this branch.

Owner note (2026-12-21): "don't worry about any auth" — the build does not stop on credentials; anything that needs a credential the agent cannot obtain without logging in is listed under NEEDS-YOU and the dependent criteria are UNVERIFIED.

| # | Task step | Status |
|---|---|---|
| 1 | PROGRESS.md, branch, wrangler `staging` env (Worker, D1, R2) | done except R2 bucket (NEEDS-YOU: R2 not enabled) |
| 2 | Secrets and bindings check (§4.10) per delivery step | step 1 done (see NEEDS-YOU) |
| 3 | Delivery step 1 — Foundation | gate PASS (G8, G9); sign-in live check NEEDS-YOU |
| 4 | Fix loop (≤3 rounds per criterion) | in use (no criterion reached 3 failed rounds) |
| 5 | Commit, update PROGRESS, push per gate | pending |
| 6 | Delivery steps 2–7 | pending |
| 7 | Clerk test sign-in; Resend status read-back | pending |

## NEEDS-YOU

Secrets/bindings check run 2026-12-21 for staging (`npx wrangler secret list --env staging`, names only). Values were never printed.

| Item | Status | Needed by | Exact action |
|---|---|---|---|
| `CLERK_SECRET_KEY` | unset | S11 sign-in and every signed-in screen (steps 1–7) | Clerk dashboard → your app → **Development** instance → API keys → copy Secret key, then `npx wrangler secret put CLERK_SECRET_KEY --env staging` |
| `CLERK_PUBLISHABLE_KEY` | unset | same | same page → Publishable key → `npx wrangler secret put CLERK_PUBLISHABLE_KEY --env staging` |
| `CLERK_JWT_KEY` | unset | same (networkless verification) | same page → "JWT public key" (PEM) → `npx wrangler secret put CLERK_JWT_KEY --env staging`. In Clerk → Domains/Allowed origins, add `https://wellserved-staging.krzemienski.workers.dev`. The development instance is required for the `+clerk_test` / `424242` test sign-ins. |
| `BOOTSTRAP_ADMIN_CLERK_ID` | unset | first admin (§3.5) | Create a user `admin+clerk_test@example.com` in the Clerk dev instance (dashboard → Users → Create), copy its `user_…` id → `npx wrangler secret put BOOTSTRAP_ADMIN_CLERK_ID --env staging` |
| `RESEND_API_KEY` | unset | every email (§3.6) | resend.com → API Keys → create (sending access) → `npx wrangler secret put RESEND_API_KEY --env staging`. Resend only sends from a verified domain: verify `wellservednyc.com` in Resend → Domains (DNS records at the domain host), or tell me to use `onboarding@resend.dev` as `EMAIL_FROM` on staging. |
| R2 bucket `wellserved-staging-files` (binding `FILES`) | **R2 not enabled on the account** (Cloudflare API code 10042) | document upload/streaming, partner logos, resumes, exports (steps 2, 3, 5) | Cloudflare dashboard → R2 → "Enable R2" (free tier; Cloudflare may ask for a payment method on file, which is your call), then `npx wrangler r2 bucket create wellserved-staging-files` and uncomment the `r2_buckets` line in `wrangler.jsonc` `env.staging`. |
| Real Turnstile widget | using Cloudflare's documented test keys (DEVIATIONS #4) | production-grade bot check | Cloudflare dashboard → Turnstile → Add widget (hostname `wellserved-staging.krzemienski.workers.dev`, mode Managed) → put the site key in `wrangler.jsonc` `env.staging.vars.TURNSTILE_SITE_KEY` and `npx wrangler secret put TURNSTILE_SECRET_KEY --env staging` |
| `CARD_TOKEN_SECRET`, `LINK_SIGNING_SECRET` | **set** (32 random bytes each, generated locally, kept in gitignored `.dev.vars.staging`) | — | none |
| `TURNSTILE_SECRET_KEY` | **set** (documented test secret) | — | see "Real Turnstile widget" |
| `DB` (D1 `wellserved-staging`, id `1bb1b329-8e0e-4558-9fcc-280b252af670`) | **set**, migration 0001 applied (25 tables) | — | none |
| `ASSETS`, cron triggers | **set** (deploy output lists the 3 schedules) | — | none |

## Delivery steps

Evidence is kept on local disk (not committed: ~60 MB, and raw `wrangler tail` output contains client IPs). `E1` = `.claude/evidence/d29ad1e0-38b5-4527-958a-c6576cc373d0/build-step-1/`.

### Step 1 — Foundation · gate PASS · commit: see git log (`feat: delivery step 1`)

Deployed: https://wellserved-staging.krzemienski.workers.dev (version `7df123dc-42ec-4277-89b2-10add6e9c5bd`). Driver: `node e2e/step1.mjs` (Playwright 1.66.1, system Chrome, 390×844 + 1440×900) → `E1/run-2026-12-21T20-34-53-421Z/` (46/46 assertions PASS, `results.json`, `drive-log.md`). Assertions fixed before driving: `E1/assertions.md`. Inventory: `E1/evidence-inventory.txt`.

| Item | Status | Evidence |
|---|---|---|
| **G8** axe-core 0 serious/critical on S1–S6, S9, S11, /privacy/ (both viewports) | VERIFIED | `E1/run-…20-34-53-421Z/a11y-axe.json` (all arrays empty). Round 1 found colour-contrast (text in `--ink-3`, 3.5:1) → text moved to `--ink-2`. |
| **G8** every visible interactive target ≥ 24×24 | VERIFIED | `…/target-sizes.json` (all empty). Round 1 found inline links 20–22 px tall → `min-height: 24px`. |
| **G9** Lighthouse mobile LCP ≤ 2.5 s, CLS ≤ 0.1 on S1, S4 | VERIFIED (re-measured in step 2) | Final: `.claude/evidence/d29ad1e0-38b5-4527-958a-c6576cc373d0/build-step-2/g9-20261221T211942Z/summary.txt` — S1 LCP 1.60–1.91 s, S4 1.58–1.69 s, CLS 0 (5/5 each). **Correction:** the step-1 measurement (`E1/g9-20261221T203228Z`) ran while `stage-site.sh` corrupted the Google Fonts URL (Perl interpolated `@0`), so no web font loaded, and its stated root cause (font swap) was wrong. Real causes, found in step 2 with recorded `layout-shift` entries: S4 skeleton was injected after first paint (fixed: placeholders in static HTML); S7 LCP waited on a 104 KB badge mask (fixed: 20 KB alpha-only mask + preload). |
| S1 Home: default, events loading (3 skeletons), no events, events failed (hidden), partner strip public-only / none / failed (hidden), phone menu sheet | VERIFIED | `s1-default-{390,1440}.png`, `s1-events-loading-*.png`, `s1-no-events-*.png`, `s1-events-failed-*.png`, `s1-partners-failed-*.png`, `s1-menu-390.png` |
| S1 "Signed-in member" nav swap → "Member home" | UNVERIFIED | needs a Clerk session (NEEDS-YOU Clerk keys); code path `site/js/common.ts` `swapNavForSession` |
| S2 Protocol (7 articles, Apply → S7) | VERIFIED | `s2-protocol-*.png` |
| S3 Membership (6 benefits, card A. Levi WS-0001 2026, "Wallet pass coming soon") | VERIFIED | `s3-membership-*.png` |
| S4 Events: list, expand + "Members: sign in to RSVP", filter refetch with `category`, filtered empty + Show all, empty, loading, error + Refresh | VERIFIED | `s4-default-*.png`, `s4-expanded-390.png`, `s4-filtered-empty-390.png`, `s4-empty-*.png`, `s4-loading-*.png`, `s4-error-*.png` |
| S5 Partners: type card preselect, list, list loading, none, list failed (form still works), validation, submitting, success, rate limited | VERIFIED | `s5-*.png`; D1 rows in `drive-log.md`/`results.json` |
| S5/S9 "Turnstile failed" state | VERIFIED (server) / UNVERIFIED (UI) | server: R6 missing token → 400 `turnstile_failed`, no row. UI text is wired (`wireForm`) but forcing a widget failure needs the always-fail key pair; not driven. |
| S6 FAQ: 6 questions, nonprofit hidden while `faq.structureAnswer` empty and shown when set, one open at a time on phone | VERIFIED | `s6-faq-*.png`, `s6-one-open-390.png`, `s6-structure-set-*.png` |
| S9 Contact: 988 notice above form, validation, submitting, success, network error keeps values, rate limited | VERIFIED | `s9-*.png` (bug fixed in round 1: blur-validation removed the error line on mousedown, shifting the button so the tap missed) |
| S11 Sign in: layout, passkey button, "New here? Apply", Clerk-unset state | VERIFIED | `s11-signin-*.png`, `s11-after-auth-config-390.png` |
| S11 email code, wrong/expired code, lockout, role redirect | NEEDS-YOU | Clerk dev keys unset. Flow uses `signIn.create` → `prepareFirstFactor(email_code)` → `attemptFirstFactor` → `setActive` (`shared/clerk.ts`); test with `name+clerk_test@example.com` / `424242`. |
| Routes R1–R13 (session, public-config shape + cache, public events/partners filtering, contact/inquiry/waitlist writes + D1 rows, Turnstile required, validation 400, 429 + Retry-After, 401 without session, 503 misconfigured with a token, repo files 404, security headers + CSP) | VERIFIED | `E1/run-…20-34-53-421Z/routes.json`, `results.json` |
| R14 email side effects (`staff_new_contact` etc.) | NEEDS-YOU (RESEND_API_KEY) | `E1/r14-20261221T203358Z/email-log-lines.txt`: `{"template":"staff_new_contact","status":"skipped","reason":"RESEND_API_KEY unset"}` |
| Roles + bootstrap admin + audit_log `bootstrap_admin` | UNVERIFIED | needs Clerk + `BOOTSTRAP_ADMIN_CLERK_ID` (NEEDS-YOU) |

### Steps 2–4 — commit: see git log (`feat: delivery steps 2–4`); deployed version recorded in the run logs

`E2` = `.claude/evidence/d29ad1e0-38b5-4527-958a-c6576cc373d0/build-step-2/`, `E3` = `…/build-step-3/`. Assertions fixed before driving: `E2/assertions.md`.
Secrets for these steps: `CARD_TOKEN_SECRET` set; Clerk keys, `BOOTSTRAP_ADMIN_CLERK_ID`, `RESEND_API_KEY` unset; R2 not enabled (NEEDS-YOU table above). Everything behind sign-in is built and deployed but can only be shown in its signed-out state until Clerk keys are set.

**Commit note:** steps 2, 3 and 4 share files (`worker/src/routes/members.ts`, `worker/src/index.ts`, `app/src/routes/index.tsx`), so they are committed together once step 2's gate items passed and steps 3–4 were deployed and driven; splitting them would have produced intermediate commits that don't build.

#### Step 2 — Apply, verify and card

| Item | Status | Evidence |
|---|---|---|
| **G3** card verifies correctly: 100 generated tokens (40 valid, 20 suspended, 20 reissued/old version, 20 tampered), 0 mismatches; valid responses carry first name + last initial, since year, WS number only | VERIFIED | `E2/run-2026-12-21T20-55-15-172Z/g3-results.json` (100/100, byGroup 40/40, 20/20, 20/20, 20/20). Cohort = 100 real D1 member rows; tokens minted with the deployed `CARD_TOKEN_SECRET`. |
| **G4** 200 sequential `GET /api/v1/verify/:token`, p95 ≤ 300 ms, New York client | VERIFIED | `E2/run-2026-12-21T21-00-21-559Z/g4-latency.json`: 200/200 HTTP 200, p50 57.5 ms, **p95 123.7 ms**, p99 194.1, max 274.2; client entered Cloudflare at **EWR** (NY metro). Paced at ~29/min to stay under the PRD's own 30/min verify limit (DEVIATIONS #12). |
| **G6** daily retention leaves 0 R2 objects for applications decided > 30 days ago, checked in the job's log line | D1 part VERIFIED · R2 part NEEDS-YOU | `E2/cron-20261221T210048Z/`: `before.json`/`after.json` + `cron-log-line.json` `{"job":"g6Check","staleD1Rows":0,"pass":true,"r2Checked":false}`. Run: this Worker's `scheduled()` via `wrangler dev --env staging` against the real remote staging D1 (`/cdn-cgi/handler/scheduled?cron=0+8+*+*+*`); the deployed trigger fires at 08:00 UTC. R2 object count needs the bucket. |
| Retention rules (approved 40 d → docs deleted_at; declined 10 d untouched; needs_info 35 d → expired + docs; needs_info 5 d untouched; draft idle 100 d deleted; draft idle 10 d kept; audit rows) | VERIFIED (D1) | `E2/cron-20261221T210048Z/before.json`, `after.json`, `audit-rows.jsonl` |
| **G1** median account → submit ≤ 10 min over a test cohort | NEEDS-YOU | needs Clerk dev keys (S7 step 1 is the Clerk sign-up). Measure: `SELECT submitted_at, created_at FROM applications WHERE submitted_at IS NOT NULL` after a cohort runs S7. |
| S10 states: valid, suspended, replaced, tampered/unknown, rate limited (31st check → "Too many checks. Wait a minute." + 429 Retry-After), network error, camera denied (native BarcodeDetector), card_checks counts only | VERIFIED | `E2/run-2026-12-21T20-55-15-172Z/s10-*.png`, `results.json` (16/16) |
| S7 Apply step 1 (static), S8 Status, S13 (/app/card), S20 (/admin/applications) signed-out states; applicant, member and staff APIs return 401 without a session | VERIFIED | `E2/run-…20-55-15-172Z/s7-account-*.png`, `s8-status-*.png`, `spa-s13-*.png`, `spa-s20-*.png`, `results.json` P1.* |
| S7 steps 2–5, waitlist branches, uploads (progress/reject/retry/remove), draft save toast, submit + confirmation, server-error state; S8 per-status states + reply + restart + welcome-dinner picker; S13 card/QR/offline copy/reissue; S20 queue/detail/doc viewer/decisions/concurrent-decision; decision emails | NEEDS-YOU | Clerk keys (sign-in) and R2 (uploads). Code: `site/js/apply.ts`, `site/js/status.ts`, `app/src/routes/s13-card.tsx`, `app/src/routes/s20-applications.tsx`, `worker/src/routes/applications.ts`, `worker/src/routes/admin/applications.ts`. |
| **G8** axe + targets on S7, S8, S10 | VERIFIED (signed-out states) | `E2/run-…20-55-15-172Z/a11y-axe.json`, `target-sizes.json` (empty) |
| **G9** S7 Lighthouse mobile | VERIFIED | `E2/g9-20261221T211942Z/summary.txt`: S7 LCP 1.68–2.22 s, CLS ≤ 0.01 (5/5). Earlier runs failed (LCP 2.3–2.8 s, S4 CLS 0.46): `E2/g9-20261221T210740Z`, `E2/g9-20261221T211640Z`. |

#### Step 3 — Member home and account

| Item | Status | Evidence |
|---|---|---|
| Scheduled deletion removes the member's rows and R2 objects on its date (checked by query) | D1 part VERIFIED · R2 part NEEDS-YOU | `E3/cron-20261221T212030Z/before.json` → `after.json`: users, members, card_events, card_checks, applications, replies, documents, rsvps, mentorship_requests, care_requests, exports all 1 → 0; audit row kept with actor nulled; control account (deletion in 5 days) kept; `cron-log-lines.jsonl` `runDeletions deleted:1 clerkChecked:false` |
| Export produces a download within one `*/15` cycle | NEEDS-YOU (R2) | `E3/cron-20261221T212030Z/cron-log-lines.jsonl`: `buildExports … waiting:1, skipped:"FILES binding missing"` |
| **G8** on S12, S19, S21 | NEEDS-YOU | screens need a member/admin session (Clerk keys). Code: `app/src/routes/s12-home.tsx`, `s19-profile.tsx`, `s21-members.tsx`, `more.tsx`. |
| S21 Settings validation ("<key> must be a number between <min> and <max>"), roles editor, announcements (emails members with news on), suspend/reinstate/reissue | NEEDS-YOU | admin session needed; server rules in `worker/src/lib/settings.ts`, `worker/src/routes/admin/members.ts` |

#### Step 4 — Events

| Item | Status | Evidence |
|---|---|---|
| Reminders cron: confirmed RSVPs starting within 24 h with reminders on get `event_reminder`; every checked RSVP gets `reminded_at` once; waitlisted and later events untouched | VERIFIED (D1) · email NEEDS-YOU | `E3/cron-20261221T212030Z/after.json` (`reminded_R1:1, reminded_R2_optout:1, reminded_KEEP_waitlisted:0, reminded_R1_later_event:0`), log `sendReminders checked:2 eligible:1 skipped:1` |
| **G5** 50 concurrent RSVPs to a 12-seat event → exactly 12 confirmed, 38 waitlisted | NEEDS-YOU | needs 50 member sessions (Clerk). Rule implemented as one conditional INSERT inside a D1 batch (`worker/src/routes/events.ts`). |
| S4 live data | VERIFIED | step 1 drive (above) |
| S14 (list, detail, RSVP/waitlist/seat-taken/cancel/guests/closed/cancelled/promoted, ICS), S22 (editor, publish/cancel/duplicate, attendees, CSV, check-in camera/manual/offline queue), S8 welcome-dinner picker | NEEDS-YOU | member/events-staff sessions (Clerk). Code: `app/src/routes/s14-events.tsx`, `s22-events.tsx`, `worker/src/routes/events.ts`, `worker/src/routes/admin/events.ts`, `worker/src/lib/ics.ts`. |
