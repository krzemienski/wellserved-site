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
| 4 | Fix loop (≤3 rounds per criterion) | pending |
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
| **G9** Lighthouse mobile LCP ≤ 2.5 s, CLS ≤ 0.1 on S1, S4 | VERIFIED | `E1/g9-20261221T203228Z/summary.txt`: 10/10 runs LCP 1546–1576 ms, CLS 0. Round 1 had S4 CLS 0.46 in 1 of 3 runs (web-font swap reflowed the header) → fonts `display=optional`. S7 is measured in step 2. |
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
