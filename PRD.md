# Well Served — Product Requirements Document (functional site, v1)

Status: draft for founder and engineering review · Date: 2026-12-20 · Prototype: https://krzemienski.github.io/wellserved-site/ and https://wellserved.krzemienski.workers.dev/ · Repository: `krzemienski/wellserved-site`

## 1. Overview and goals

Well Served is a private members club in New York City for released IDF lone soldiers ("The Lone Soldier Club", est. 2026, tagline "Life after service.") [D9]. This PRD turns the static three-direction prototype into a working site. A person experiences it in this order:

1. **Discover.** They land on the public site (S1–S6, S9) from Instagram @wellservednyc or a referral, read the mission and the seven-article Mission Protocol, and see what membership includes.
2. **Apply.** They create an account with an emailed code, answer five short steps, upload their release certificate and lone soldier certificate, agree to the Protocol, and submit (S7).
3. **Verify.** A club verifier reviews the answers and documents and approves, asks for more information, declines, or waitlists (S20). The applicant follows progress on S8. Documents are deleted 30 days after the decision.
4. **Welcome.** On approval the member gets a member number (WS-0001 onward) and an active digital card on S13 immediately, then picks a welcome-dinner date where the founders present the printed card in person (printing is outside this product).
5. **Use.** The member shows the card's QR code at partner venues and events; the venue or door scans it and sees "Valid member" or "Not valid" (S10, S13, S15).
6. **Belong.** The member RSVPs to dinners and gatherings (S14), requests a mentor (S16), asks for introductions to employers (S17), and, when they want, asks the care coordinator to connect them with an independent clinician (S18).
7. **Run the club.** Staff manage applications, members, events and check-in, partners and perks, mentors, jobs, care requests and the audit log (S20–S27).

**Decisions made to fill gaps in the brief** (each is a configuration value in §4 so the founders can change it):
- **Design direction:** the site ships all three prototype themes as token sets; `theme.name` defaults to `ember` (Option A) until the founders choose (§4.2 #1).
- **Eligibility:** the founding cohort is released IDF lone soldiers who served honorably, matching the brief and the badge. The live site's wording ("former IDF soldiers") is supported by switching `eligibility.mode` to `all_idf_veterans` (§4.2 #2). The lone soldier definition used in copy: a soldier with no immediate family support in Israel, whose first-degree relatives do not live in Israel [D1].
- **Region:** New York City metro by ZIP prefix; applicants elsewhere join a waitlist (§4.2 #3, #4).
- **Dues:** membership is free and underwritten by patrons and partners; a Stripe subscription path exists behind `dues.enabled = false` (§4.9).
- **Care:** the club coordinates referrals to independent clinicians and partner programs; it stores no clinical information and is not a health care provider (§3.9 rule 6) [D10].
- **Stack:** Cloudflare Workers serving static assets plus a Hono API, D1 for data, R2 for files, Turnstile on public forms, Clerk for sign-in, Resend for email, all on the Cloudflare account already hosting the prototype (§3).
- **Contact address:** `club@wellservednyc.com` is the default sender and reply address; the founders confirm or replace it before launch (§4.3 #1). Open decision.
- **Legal structure** (nonprofit or club entity) is outside this product; the FAQ answer stays hidden until `faq.structureAnswer` is set (§4.2 #7). Open decision.

**Reference application.** No single reference was named. The behavior is drawn from three comparables listed in the prototype research: the Soho House member app (digital card, event booking), American Corporate Partners (mentor request then staff match), and Veterans Advantage (card shown for partner discounts).

| Step | Reference behavior | Well Served behavior |
|---|---|---|
| Entry | Apply with an account and a short form | S7: email-code account, 5 steps, documents, Protocol consent |
| During review | Applicant sees status, staff review in a queue | S8 status timeline; S20 queue with document viewer and decision |
| Acceptance | Welcome event, digital card issued | Member number issued on approval; welcome-dinner RSVP; card on S13 |
| Daily use | Show card at partners; book events | S13 QR scanned to S10; S14 RSVP with capacity and waitlist |
| Matching | Request mentor; staff pair | S16 request; S24 staff match with capacity; intro email |
| Library | Member home with upcoming items | S12 home: card, next event, quick actions, announcements |

**Goals**

| # | Goal | How we measure it |
|---|---|---|
| G1 | Applying is quick | Median time from account creation to submit ≤ 10 min, computed from `applications.created_at` and `submitted_at` over the first 50 applications |
| G2 | Applications are decided promptly | ≥ 90% of submitted applications reach a decision within 7 days (`decided_at − submitted_at`), reported on S20 |
| G3 | The card verifies correctly | Automated check: valid token → "Valid member"; suspended, reissued and tampered tokens → "Not valid"; 0 mismatches across 100 generated tokens |
| G4 | Verification is fast at the door | Release-gate script sends 200 sequential `GET /api/v1/verify/:token` requests from a New York client; p95 total response time ≤ 300 ms |
| G5 | Events never overbook | Load test: 50 concurrent RSVPs to a 12-seat event yield exactly 12 `confirmed` and 38 `waitlisted` rows |
| G6 | Sensitive files do not linger | Daily retention job leaves 0 R2 objects under `applications/` whose application was decided more than 30 days ago; checked by a query in the job's log line |
| G7 | Care requests are acknowledged | ≥ 90% of care requests move to `contacted` within 1 business day (America/New_York) |
| G8 | Accessible to everyone | axe-core reports 0 serious or critical violations on S1–S27; every interactive target ≥ 24 × 24 CSS px [S11] |
| G9 | Public pages load fast on phones | Lighthouse mobile LCP ≤ 2.5 s and CLS ≤ 0.1 on S1, S4, S7 |

**Non-goals for v1:** in-app chat or a social feed; a public or member-visible member directory; clinical records, telehealth, or scheduling with clinicians; native iOS or Android apps (wallet passes cover the phone use case); payments unless `dues.enabled` is switched on; cities other than New York; partner logins (partners verify cards through S10 without accounts).

**Users**
- **Applicants and members:** released lone soldiers aged roughly 21–35 in the New York area, phone-first, English and often Hebrew speakers; they hold an IDF release certificate ("Teudat Shichrur") and a lone soldier certificate, both reissuable through the IDF personnel certificates site [D2][D3].
- **Partners:** venues, employers, clinicians, patrons and mentors who contact the club through S5; venues verify cards on S10 with any phone camera.
- **Staff:** founders and volunteers with roles (§3.5): admin, verifier, events, partners, mentorship, jobs, care_coordinator.
- **Public:** friends, families and supporters reading the mission.

## 2. Screens

**Conventions.** Breakpoints are phone 390 × 844 CSS px (design reference), tablet 768 px, desktop 1440 px; layouts are single-column below 860 px. Every page sits on the flat-black background token `--bg` with one accent token `--accent`; "flat" means no gradients on surfaces, no drop shadows except the member-card glow, and no photography behind text. Theme tokens are listed in §4.1 and are switched as a set by `theme.name` (§4.2 #1). Side gutters are 16 px on phone and 28 px from 860 px up; content max width is `--max`. Interactive targets are at least 44 × 44 CSS px (stricter than the WCAG 2.2 AA 24 × 24 px minimum [S11]). Every page has a skip link, visible `:focus-visible` outline 2 px `--accent`, and honors `prefers-reduced-motion`. The badge logo is rendered from `assets/badge-mask.png` as a CSS mask tinted with `currentColor` (as in the prototype); the alt text is "Well Served, The Lone Soldier Club, est. 2026". Copy for mission, tagline and pillars is taken verbatim from wellservednyc.com [D9]. Public pages (S1–S11) are static HTML; member pages (S12–S19) live under `/app/*` and staff pages (S20–S27) under `/admin/*`, both rendered by one single-page application (§3.2). Every form posts JSON to `/api/v1/*` (§3.4) and shows a loading state on its submit button (label changes to "Sending…", button disabled) until the response arrives. Network failure on any form shows the inline error "Couldn't reach the club. Check your connection and try again." and keeps every entered value. A request that exceeds 10 s shows the same error. Every member and staff screen (S12–S27) has two standard states besides those listed: **load error** ("Couldn't load this page." with a "Retry" button that repeats the failed requests) and **forbidden** (HTTP 403: "You don't have access to this page" with a link to the user's home screen). Static public pages read admin-editable values (eligibility wording, dues wording, FAQ structure answer, wallet availability, Turnstile site key) from `GET /api/v1/public-config`; if that request fails they show the defaults in §4.

### 2.1 S1 — Home

**Purpose:** Introduce the club to a released lone soldier and route them to apply.

**Layout (phone):** sticky nav 64 px (badge 48 px tall left, "Apply" button right, menu button opening a full-screen sheet with Mission, Protocol, Membership, Events, Partners, FAQ, Sign in); hero (eyebrow "The Lone Soldier Club · Est. 2026 · New York City", H1 from the chosen theme, lede beginning "Life after service.", primary button "Apply for an invitation", secondary "Read the Protocol"); mission block (club's own copy, pull quote); four-pillar summary linking to S3; next 3 public events from S4; partner strip (logos of active partners, max 12); FAQ teaser (3 questions linking to S6); footer (badge 120 px, Instagram, wellservednyc.com, contact link, legal links).

**Layout (web/desktop):** nav links inline at ≥ 860 px; mission block two columns (heading 1fr, copy 1.25fr); events in a 3-column grid.

**States:**
- Default: all blocks rendered from static HTML plus the events strip.
- Events loading: three skeleton cards 160 px tall in `--bg-2`.
- No upcoming public events: events strip replaced by "New dates are posted first to members. Follow @wellservednyc for announcements."
- Events request failed: strip hidden entirely; no error shown on the marketing page.
- Signed-in member: nav "Apply" button becomes "Member home" (→ S12).
- Partner strip loading: strip hidden until the request returns. No public partners or request failed: strip hidden.

**Controls:**
- "Apply for an invitation" / nav "Apply" → S7.
- "Read the Protocol" → S2.
- Pillar cards → S3 anchor for that pillar.
- Event card → S4 with the event expanded.
- Partner logo → S5.
- "Sign in" → S11.

**APIs called:** internal: `GET /api/v1/events?scope=public&limit=3`, `GET /api/v1/partners?scope=public`, `GET /api/v1/session` (returns `{signedIn, role}` to swap the nav button). External: Clerk Frontend API session check via `@clerk/clerk-js` [S6].

### 2.2 S2 — Mission Protocol

**Purpose:** Publish the seven articles every member agrees to.

**Layout (phone):** page header ("The Mission Protocol", "Seven articles. One table."); ordered list of articles I–VII, each with roman numeral in `--accent`, title, one-paragraph text; closing block "Every member signs the Protocol as part of the application" with "Apply" button.

**Layout (web/desktop):** articles in a 3-column grid (numeral 120 px column, title, text).

**States:**
- Default only; the page is static. The article text is the prototype text verbatim (No rank at the table; What's said here, stays here; Strength includes asking; Show up; Lift the next one; Carry the name well; No one eats alone).

**Controls:**
- "Apply" → S7.

**APIs called:** none (static page). External: none.

### 2.3 S3 — Membership and the card

**Purpose:** Explain the six benefits and how the member card works.

**Layout (phone):** header "What the card carries."; six benefit cards (I The Table, II Mind, III Mentors, IV Work, V The City, VI Recognition) each with label, title, 2-line description; card section with an illustrated card (badge in `--accent`, member name "A. Levi", number "WS-0001", "Since 2026"), and four facts (Recognized at partner venues, Priority access to limited events, Direct line to the care coordinator, Wallet pass on Apple and Google Wallet); "How membership works" four steps (Apply; Verify; Receive your card: the digital card is active the day you're approved; Sit down: the founders hand you the printed card at your welcome dinner).

**Layout (web/desktop):** benefits in a 3 × 2 grid; card illustration and facts side by side.

**States:**
- Default only (static).
- When `wallet.enabled` is false (§4.6 #3), the wallet fact reads "Wallet pass coming soon".

**Controls:**
- "Apply for an invitation" → S7.
- "See partner privileges" → S5.

**APIs called:** internal: `GET /api/v1/public-config` (reads `walletEnabled`). External: none.

### 2.4 S4 — Events (public)

**Purpose:** Show upcoming events whose visibility is `public` so prospective members see what the club does.

**Layout (phone):** header "On the calendar."; filter chips (All, Dinners, Career, Remembrance, Community); list of event cards (date block 56 px, title, one-line description, neighborhood not exact address, tag chip such as "Members +1" or "12 seats"); footer note "Members RSVP from their member home."

**Layout (web/desktop):** event cards in a 2-column grid.

**States:**
- Loading: four skeleton cards.
- Empty: "No public events right now. Members see the full calendar."
- Error: "The calendar didn't load. Refresh to try again." with "Refresh" button.
- Filtered empty: "Nothing in this category yet." with "Show all".

**Controls:**
- Filter chip → refetches with `category`.
- Event card → expands in place to show full description and "Members: sign in to RSVP" (→ S11, returning to S14 with that event open).

**APIs called:** internal: `GET /api/v1/events?scope=public&category=<slug>`. External: none.

### 2.5 S5 — Partners and patrons

**Purpose:** Show current partners and collect inquiries from new venues, employers, clinicians, patrons and mentors.

**Layout (phone):** header "Open a door."; five type cards (Venues, Employers, Clinicians, Patrons, Mentors) each with one sentence; active partner list (logo or name, category, neighborhood; perk text is hidden from the public); inquiry form: organization name, contact name, email, phone (optional), type (select of the five), message (max 1,000 characters), Turnstile widget, "Send" button.

**Layout (web/desktop):** type cards in a 5-column row; form in a 2-column grid.

**States:**
- Default.
- Partner list loading: four skeleton rows 56 px tall. No public partners: "Our first partners are signing on now." Partner list failed: list hidden; the inquiry form still works.
- Validation error: inline message under each invalid field ("Enter an email address we can reply to.").
- Submitting: button "Sending…", disabled.
- Success: form replaced by "Thank you. The partnerships team replies within 3 business days." (the reply target comes from §4.3 #4).
- Turnstile failed: "We couldn't confirm you're human. Refresh the page and try again."
- Rate limited (HTTP 429): "Too many messages from this connection. Try again in an hour."

**Controls:**
- Type card → scrolls to the form with that type preselected.
- "Send" → `POST /api/v1/partner-inquiries`.

**APIs called:** internal: `GET /api/v1/public-config` (Turnstile site key), `GET /api/v1/partners?scope=public`, `POST /api/v1/partner-inquiries`. External: Cloudflare Turnstile widget script `https://challenges.cloudflare.com/turnstile/v0/api.js`, server-side `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` [S3]; Resend `POST https://api.resend.com/emails` to notify the partnerships inbox [S7].

### 2.6 S6 — FAQ

**Purpose:** Answer eligibility, privacy and cost questions before someone applies.

**Layout (phone):** header "Before you ask."; accordion of questions; contact prompt linking to S9.

**States:**
- Default only (static). Required questions and answers: Who qualifies (text matches `eligibility.mode`, §4.2 #2); I live outside New York (waitlist); Is the mental health support private (the club coordinates access and never stores clinical details); What documents do you need (release certificate "Teudat Shichrur" and lone soldier certificate, reissuable from the IDF personnel certificates site [D2][D3]); What happens to my documents (deleted 30 days after the decision, §4.4 #6); Does it cost anything (text follows `dues.enabled`, §4.9 #1); Is this a nonprofit (answer set by the founders at launch; the question is hidden until `faq.structureAnswer` is non-empty, §4.2 #7).

**Controls:**
- Question row → toggles its answer; only one open at a time on phone.
- "Still have a question?" → S9.

**APIs called:** internal: `GET /api/v1/public-config` (reads `eligibilityMode`, `duesEnabled`, `faqStructureAnswer`). External: none.

### 2.7 S7 — Apply

**Purpose:** Let an eligible person request membership in under 10 minutes, with documents, consent to the Protocol, and a verified email.

**Layout (phone):** progress bar (5 steps); one step per screen; "Back" text button top-left; "Continue" primary button pinned 16 px above the bottom safe area. Steps:
1. **Account.** Email-code sign-up or sign-in through Clerk (passkey offered after first sign-in). Returning applicants resume where they stopped.
2. **About you.** Full name (required), preferred name, phone (optional, E.164), city and ZIP (required; ZIP outside `region.zipPrefixes` shows the waitlist branch), Instagram handle (optional).
3. **Service.** Year of release (select: current year back to 1990), branch or unit (optional, free text 80 characters), lone soldier during service (yes / no; "no" shows the `eligibility.mode` rule and, if ineligible, the waitlist branch), honorable release (yes / no).
4. **Documents.** Upload slot "Release certificate (Teudat Shichrur)" (required) and "Lone soldier certificate" (required when `eligibility.mode` is `lone_soldier_only`); each accepts PDF, JPEG, PNG, HEIC up to 10 MB (§4.4 #3, #4); help text links to the IDF certificates site [D2]; each slot shows file name, size and a "Remove" link after upload.
5. **What would help and consent.** "What would help most right now?" multi-select (Community, A mentor, Work, Someone to talk to); dietary needs (optional, 120 characters); checkbox "I have read and agree to the Mission Protocol" (link opens S2 in a sheet); checkbox "I consent to Well Served storing my documents for verification and deleting them 30 days after a decision"; Turnstile widget; "Submit application".

**Layout (web/desktop):** steps in a 640 px centered column; progress shown as a left rail with step names.

**States:**
- Step valid / invalid: "Continue" disabled until required fields pass; invalid fields show inline messages on blur.
- Draft saved: every "Continue" saves the draft; a toast "Saved" appears for 2 s.
- Upload in progress: per-slot progress bar with percentage; "Continue" disabled.
- Upload rejected: "That file is over 10 MB" or "Upload a PDF, JPEG, PNG or HEIC file".
- Upload failed (network): slot shows "Upload failed. Try again." with "Retry".
- Outside region: step 2 ends with "We're launching in New York first. Join the list and we'll reach out when we open near you.", a Turnstile widget and a "Join the waitlist" button; no documents are requested.
- Ineligible by `eligibility.mode`: step 3 ends with the same waitlist branch (including its Turnstile widget) and the text "The founding cohort is open to released lone soldiers."
- Already submitted: opening S7 redirects to S8.
- Already a member: opening S7 redirects to S12.
- Submitted: confirmation screen "Application received. We review every application within <applications.reviewSlaDays> days and email you at <email>." with "View status" (→ S8).
- Server error on submit: "Your application is saved but didn't send. Try again." and "Try again" button; nothing is lost.

**Controls:**
- "Continue" → saves the step and advances.
- "Back" → previous step without losing values.
- Upload slot → native file picker (camera allowed on phone).
- "Remove" on a file → deletes the uploaded object.
- "Join the waitlist" → `POST /api/v1/waitlist` then shows "You're on the list."
- "Submit application" → `POST /api/v1/applications/me/submit`, then the confirmation screen.

**APIs called:** internal: `GET /api/v1/public-config`, `GET /api/v1/applications/me`, `PUT /api/v1/applications/me` (save draft fields), `POST /api/v1/applications/me/documents` (multipart, one file), `DELETE /api/v1/applications/me/documents/:docId`, `POST /api/v1/applications/me/submit`, `POST /api/v1/waitlist`. External: Clerk Frontend API (sign-up with email code, sign-in, passkey registration) [S6]; Turnstile `api.js` and `siteverify` [S3]; Resend `POST https://api.resend.com/emails` for the "application received" email [S7].

### 2.8 S8 — Application status

**Purpose:** Tell an applicant where their application stands and what to do next.

**Layout (phone):** status timeline with four nodes (Submitted, Verifying, Approved and card issued, Welcome dinner) and the current node in `--accent`; message panel; action button when one applies.

**States:**
- Draft: "You haven't submitted yet." with "Continue application" (→ S7 at the saved step).
- Submitted: "We received your application on <date>."
- Needs information: panel shows the reviewer's message verbatim (max 500 characters) and an upload slot or text reply; "Send" button.
- Approved: "Welcome. Your card is ready." with "Open my card" (→ S13). When events are live (delivery step 4) it also lists upcoming events tagged `welcome` and selecting one RSVPs; before that it says "We'll email you a welcome-dinner date."
- Declined: "We're not able to offer membership right now." plus the reviewer's optional note and the contact link; documents are deleted per §4.4 #6.
- Waitlisted: "You're on the list for <city>."
- Expired: "Your application expired because we didn't hear back within <applications.infoRequestExpiryDays> days." with "Start again" (reopens the same application row as `draft` at step 1 with the earlier answers kept and `submitted_at`, `decided_at` and notes cleared; documents must be uploaded again because expired documents were deleted).
- Reply sent: after "Send" the status returns to Submitted and the reply appears under the reviewer's message.
- Load error: "We couldn't load your status. Refresh to try again."

**Controls:**
- "Continue application" → S7.
- "Send" (needs information) → `POST /api/v1/applications/me/replies`, which stores the reply and moves the application from `needs_info` back to `submitted`.
- "Start again" (expired) → `POST /api/v1/applications/me/restart`.
- Welcome-dinner date → `POST /api/v1/events/:id/rsvp`.
- "Contact us" → S9.

**APIs called:** internal: `GET /api/v1/applications/me`, `POST /api/v1/applications/me/replies`, `POST /api/v1/applications/me/restart`, `POST /api/v1/applications/me/documents`, `GET /api/v1/events?tag=welcome`, `POST /api/v1/events/:id/rsvp`. External: Clerk session [S6].

### 2.9 S9 — Contact

**Purpose:** Let anyone reach the club without an account.

**Layout (phone):** header; form (name, email, topic select: General, Press, Membership, Partnerships, Other; message up to 2,000 characters; Turnstile; "Send"); crisis notice above the form: "If you're in crisis, call or text 988 now. This form is not monitored around the clock." [D7].

**States:**
- Default; validation error per field; submitting; success "Thanks. We reply within 3 business days."; Turnstile failed; rate limited (same texts as S5).

**Controls:**
- "Send" → `POST /api/v1/contact`.
- "988" link → `tel:988`.

**APIs called:** internal: `GET /api/v1/public-config` (Turnstile site key), `POST /api/v1/contact`. External: Turnstile `api.js` and `siteverify` [S3]; Resend `POST https://api.resend.com/emails` [S7].

### 2.10 S10 — Card verification

**Purpose:** Let a partner venue or event door confirm a member card by scanning its QR code, without revealing private data.

**Layout (phone):** full-screen result panel: badge 96 px; result word in 40 px type ("Valid member" on `--accent`, "Not valid" on `--ink`); display name as first name plus last initial; "Member since <year>"; member number; timestamp "Checked <time>"; footer "Well Served member verification".

**States:**
- Valid: card status `active` and token version current.
- Suspended: "Not valid" with "This card is suspended. Ask the member to contact the club."
- Revoked or replaced: "Not valid" with "This card has been replaced."
- Unknown or tampered token: "Not valid" with no other text.
- Rate limited (more than 30 checks per minute from one IP): "Too many checks. Wait a minute." (§4.8 #3).
- Network error: "Couldn't check right now. Ask to see the member's photo ID."
- Camera permission denied (on "Check another card"): "Camera access is off. Open your phone's camera app and point it at the card's QR code."

**Controls:**
- None besides "Check another card", which reopens the device camera via the page's QR reader (BarcodeDetector API where available, otherwise the device camera app).

**APIs called:** internal: `GET /api/v1/verify/:token` (no auth; returns `{result, displayName, memberSince, memberNo}`; increments `card_checks`). External: none.

### 2.11 S11 — Sign in

**Purpose:** Sign in members, applicants and staff.

**Layout (phone):** badge 80 px; email field; "Send code"; 6-digit code entry; "Use a passkey" button; link "New here? Apply" (→ S7).

**States:**
- Email entry; code sent ("We sent a 6-digit code to <email>"); wrong code ("That code doesn't match. Try again."); code expired ("That code expired. Send a new one."); too many attempts (Clerk lockout message); passkey not available on this device (button hidden); signed in → redirect by role: staff roles → the first staff screen the user's roles allow, in rail order S20, S21, S22, S23, S24, S25, S26, S27; otherwise member → S12 (S13 until delivery step 3 ships S12); applicant → S8.

**Controls:**
- "Send code" → Clerk email-code sign-in.
- "Use a passkey" → Clerk passkey sign-in.
- "Apply" → S7.

**APIs called:** internal: `GET /api/v1/session` after sign-in to read role. External: Clerk Frontend API via `@clerk/clerk-js` (email code, passkey) [S6].

### 2.12 S12 — Member home

**Purpose:** Give a member one place to see their next event, card, and open requests.

**Layout (phone):** header with greeting "Shalom, <preferred name>"; card tile (mini card, tap → S13); "Next up" (the member's next confirmed RSVP or the next open event); quick actions grid 2 × 2 (Events, Perks, Mentorship, Jobs); "Someone to talk to" tile (→ S18) styled the same as other tiles; announcements list (max 3, newest first); tab bar 64 px (Home, Events, Card, Perks, More).

**Layout (web/desktop):** left rail navigation 240 px replaces the tab bar; content 2 columns.

**States:**
- Loading: skeletons for card tile and next-up.
- No RSVPs: next-up shows the next open event with "RSVP".
- No announcements: section hidden.
- Card suspended: banner "Your card is suspended. Contact the club." on `--bg-2` with a 2 px `--accent` left border.
- Error: "Something went wrong loading your home. Pull to refresh."

**Controls:**
- Card tile → S13; next-up → S14 detail; quick actions → S14, S15, S16, S17; "Someone to talk to" → S18; tab bar items.

**APIs called:** internal: `GET /api/v1/me`, `GET /api/v1/me/card`, `GET /api/v1/me/rsvps?upcoming=1&limit=1`, `GET /api/v1/events?scope=member&limit=1`, `GET /api/v1/announcements?limit=3`. External: Clerk session token on every request (`Authorization: Bearer <session JWT>`) [S6].

### 2.13 S13 — My card

**Purpose:** Present the numbered member card with a scannable QR code.

**Layout (phone):** card 1.586 aspect ratio, full width minus 32 px: badge in `--accent`, "Veteran Member", member name, member number "WS-0001" (zero-padded to 4 digits), "Since <year>"; below it the QR code 240 × 240 px on white with 16 px quiet zone encoding `https://<domain>/v/<token>`; screen brightness hint "Turn up brightness to scan"; "Add to Apple Wallet" and "Save to Google Wallet" buttons (shown when `wallet.enabled`).

**States:**
- Active: card and QR shown.
- Suspended: card greyed to `--ink-3`, QR hidden, text "Your card is suspended. Contact the club."
- Offline: last-loaded card and QR shown from the service-worker cache with "Offline copy" label (QR still verifies online at the door).
- Wallet disabled: wallet buttons hidden.
- Wallet pass generation failed: "Couldn't create the pass. Try again later."
- Load error and forbidden: standard states (§2 conventions).

**Controls:**
- "Add to Apple Wallet" → downloads `.pkpass` from `GET /api/v1/me/card/apple.pkpass`.
- "Save to Google Wallet" → opens `https://pay.google.com/gp/v/save/<jwt>` returned by `GET /api/v1/me/card/google` [S9].
- "Report lost card" → confirmation sheet → `POST /api/v1/me/card/reissue` (old QR stops verifying immediately).

**APIs called:** internal: `GET /api/v1/me/card`, `POST /api/v1/me/card/reissue`, `GET /api/v1/me/card/apple.pkpass`, `GET /api/v1/me/card/google`. External: Google Wallet save link `https://pay.google.com/gp/v/save/<jwt>` [S9]; Apple Wallet pass download (signed `.pkpass`, served by the Worker) [S8].

### 2.14 S14 — Events and RSVP (member)

**Purpose:** Let members see all events and RSVP, with capacity and guest rules enforced.

**Layout (phone):** segmented control (Upcoming, My RSVPs); event list; event detail sheet: title, date and time (America/New_York), venue name and full address (members only), description, host, capacity remaining ("4 of 12 seats left"), guest rule ("You may bring 1 guest"), dietary note field, RSVP button, "Add to calendar".

**States:**
- Loading; empty upcoming ("No events scheduled. New dates are announced here first."); empty My RSVPs ("You haven't RSVP'd to anything yet.").
- Open: "RSVP" enabled.
- Full: "Join waitlist" replaces "RSVP".
- RSVP'd: "You're going" with "Cancel RSVP"; guest stepper 0–`event.maxGuests`.
- Waitlisted: "You're #<n> on the waitlist" with "Leave waitlist".
- Promoted from waitlist: banner "A seat opened. You're going." and an email (§3.6).
- RSVP closed (past `rsvpClosesAt`): button disabled, "RSVPs closed".
- Conflict on submit (seat taken between view and tap): sheet refreshes and shows "That last seat was just taken. Join the waitlist?"
- Cancelled event: "This event was cancelled" with the organizer's note.
- Load error and forbidden: standard states (§2 conventions).

**Controls:**
- "RSVP" → `POST /api/v1/events/:id/rsvp {guests, dietary}`; "Cancel RSVP" → `DELETE /api/v1/events/:id/rsvp`; "Join waitlist" → same POST (server decides status); "Add to calendar" → `GET /api/v1/events/:id/ics`.

**APIs called:** internal: `GET /api/v1/events?scope=member`, `GET /api/v1/events/:id`, `GET /api/v1/me/rsvps`, `POST /api/v1/events/:id/rsvp`, `DELETE /api/v1/events/:id/rsvp`, `GET /api/v1/events/:id/ics`. External: Resend `POST https://api.resend.com/emails` for confirmation and waitlist-promotion emails [S7].

### 2.15 S15 — Perks

**Purpose:** List partner privileges a member can use by showing the card.

**Layout (phone):** search field; category chips (Food & drink, Fitness, Grooming, Tailoring, Shops, Services); perk cards (partner name, category, neighborhood, offer text such as "15% off dinner, Sun–Thu", how to redeem "Show your card", expiry date if any); perk detail sheet with address, hours link (partner `hours_url`, hidden when empty), map link, terms.

**States:**
- Loading; empty ("Partners are being added. Check back soon."); no search results ("No perks match '<query>'."); expired perks are not returned; error with "Retry".

**Controls:**
- Chip and search → refetch; perk card → detail sheet; "Show my card" in the sheet → S13; map link → `https://maps.apple.com/?q=<address>` on iOS, otherwise `https://www.google.com/maps/search/?api=1&query=<address>`.

**APIs called:** internal: `GET /api/v1/perks?category=<slug>&q=<text>`. External: none (map links are plain navigations).

### 2.16 S16 — Mentorship

**Purpose:** Let a member request a named mentor and see their match.

**Layout (phone):** if unmatched, a request form: industry (select: Finance, Tech, Media, Real estate, Medicine, Security, Trades, Other), goal (select: Find a job, Change field, Start a business, Grow in my role), short note (max 500 characters), preferred format (In person, Video, Either); if matched, a mentor card (name, title, company, short bio, "Introduced on <date>"), and "Request a different mentor".

**States:**
- No request; request pending ("We're finding your mentor. Usually within <mentorship.matchSlaDays> days."); matched; match ended ("Your mentorship ended on <date>. Request a new one any time."); error with "Retry".

**Controls:**
- "Request a mentor" → `POST /api/v1/mentorship/requests`; "Request a different mentor" → same endpoint with `replacesMatchId`.

**APIs called:** internal: `GET /api/v1/mentorship/me`, `POST /api/v1/mentorship/requests`. External: Resend email introducing mentor and member when staff create a match [S7].

### 2.17 S17 — Jobs

**Purpose:** Show roles from employer partners and let members ask for a warm introduction.

**Layout (phone):** filters (Industry, Location: NYC / Remote / Hybrid); job cards (title, employer, location, type, posted date); job detail (description in Markdown, which carries the requirements; salary range when provided; "Request an introduction" with optional 500-character note and optional resume upload PDF up to 5 MB).

**States:**
- Loading; empty ("No open roles right now."); filtered empty; intro requested ("Requested on <date>. The club will email you and the employer."); job closed ("This role is closed."); upload rejected (type or size); error with "Retry".

**Controls:**
- Filters → refetch; card → detail; "Request an introduction" → `POST /api/v1/jobs/:id/intro-requests` (multipart when a resume is attached).

**APIs called:** internal: `GET /api/v1/jobs?industry=&location=`, `GET /api/v1/jobs/:id`, `POST /api/v1/jobs/:id/intro-requests`. External: none (staff send the introduction from S25).

### 2.18 S18 — Someone to talk to (care request)

**Purpose:** Let a member ask, confidentially, to be connected with a vetted clinician, while the club stores no clinical information.

**Layout (phone):** crisis panel pinned at the top on `--bg-2` with a 2 px `--accent` border: "In crisis or thinking about suicide? Call or text 988 now, any time." with buttons "Call 988" (`tel:988`) and "Text 988" (`sms:988`) [D7]; explanation: "The care coordinator connects you with an independent licensed clinician. The club never sees what you discuss."; form: preferred language (English, Hebrew, Russian, French, Spanish, Other), format (In person, Telehealth, Either), how soon (This week, Within a few weeks, Not urgent), contact by (Email, Phone, WhatsApp), contact value, optional note (max 500 characters, labeled "Optional: anything that helps us match you. Don't include medical details."); consent checkbox "I agree the care coordinator may share my name and contact details with the clinician or partner program they refer me to"; "Send request".

**States:**
- No open request: form.
- Submitted: "Request sent. The care coordinator replies within 1 business day." plus the crisis panel.
- In progress: "Your coordinator is <first name>. Referred on <date>." (no clinician name is stored unless the member chose to share it).
- Closed: "This request was closed on <date>." with "Ask again".
- Validation error; network error (same inline texts as the conventions paragraph).

**Controls:**
- "Send request" → `POST /api/v1/care/requests`; "Withdraw request" → `POST /api/v1/care/requests/:id/withdraw`; "Ask again" → shows the form.

**APIs called:** internal: `GET /api/v1/care/requests/me`, `POST /api/v1/care/requests`, `POST /api/v1/care/requests/:id/withdraw`. External: Resend email to the care inbox containing only "A new care request is waiting" and a link to S26 (no member name, no note) [S7].

### 2.19 S19 — Profile and privacy

**Purpose:** Let a member edit their details, control notifications, and export or delete their data.

**Layout (phone):** profile fields (preferred name, phone, ZIP, dietary needs, Instagram); notification toggles for optional email only (New events → `event_published`, Event reminders → `event_reminder`, New jobs → `job_published`, Club news → `announcement_published`); transactional email about the member's own application, RSVPs, introductions, care request, export and deletion is always sent; privacy block: "Download my data" and "Delete my account"; sign-out.

**States:**
- Saved (toast "Saved"); validation error per field; export preparing ("We'll email a download link within 24 hours."); delete confirmation sheet requiring the member to type DELETE; delete requested ("Your account will be deleted on <date>. Cancel any time before then."); load error and forbidden: standard states (§2 conventions).

**Controls:**
- Field edits → `PATCH /api/v1/me`; toggles → `PATCH /api/v1/me/notifications`; "Download my data" → `POST /api/v1/me/export`; "Delete my account" → `POST /api/v1/me/deletion`; "Cancel deletion" → `DELETE /api/v1/me/deletion`; "Sign out" → Clerk sign-out.

**APIs called:** internal: `GET /api/v1/me`, `PATCH /api/v1/me`, `PATCH /api/v1/me/notifications`, `POST /api/v1/me/export`, `POST /api/v1/me/deletion`, `DELETE /api/v1/me/deletion`. External: Clerk sign-out [S6]; Clerk Backend API user deletion on the scheduled date (`DELETE https://api.clerk.com/v1/users/{user_id}`) [S6].

### 2.20 S20 — Applications queue (staff)

**Purpose:** Let verifiers review applications and documents and decide.

**Layout (desktop, primary):** left rail (Applications, Members, Events, Partners, Mentors, Jobs, Care, Audit; items hidden by role); queue table (applicant, submitted date, days waiting, region, eligibility answers, document count, status) with status tabs (Submitted, Needs info, Approved, Declined, Waitlist, Expired); detail panel: all answers, the reply thread (staff requests and applicant replies from `application_replies`, oldest first), document viewer (inline PDF and image viewer streamed from the Worker), reviewer checklist (name matches documents, release is honorable, lone soldier status shown, release year matches), decision buttons, note to applicant (max 500 characters), internal note (max 1,000 characters).

**Layout (phone):** queue as a list; detail as a full screen; document viewer full screen.

**States:**
- Loading; empty tab ("No applications here."); document missing ("No file uploaded"); document deleted by retention ("Deleted on <date> per retention policy"); decision saved (row moves tab, toast "Approved WS-0012" when a member number is issued); concurrent decision (another verifier decided first: "Already decided by <name> at <time>"); forbidden for roles without `verifier` or `admin` (S20 not in rail; direct URL shows the standard forbidden state); load error: standard state.

**Controls:**
- Row → detail; "Approve" → issues member number and card, sends welcome email; "Request info" → requires the note; "Decline" → optional note; "Move to waitlist"; "Open document" → inline viewer (each open is audit-logged).

**APIs called:** internal: `GET /api/v1/admin/applications?status=`, `GET /api/v1/admin/applications/:id`, `GET /api/v1/admin/applications/:id/documents/:docId` (streams the file; `Cache-Control: no-store`), `POST /api/v1/admin/applications/:id/decision {decision, noteToApplicant, internalNote}`. External: Resend `POST https://api.resend.com/emails` for decision emails [S7]. Approval sets `users.roles` to include `member` in D1 (§3.3); Clerk metadata is not used for roles.

### 2.21 S21 — Members (staff)

**Purpose:** Find members, view their status, and suspend, reinstate or reissue cards.

**Layout (desktop):** search by name, email or member number; table (member no., name, since, status, last event attended, mentor matched yes/no); member detail: profile fields, card status and history (issued, reissued, suspended with reasons), RSVP history, staff roles editor (admin only). An Announcements tab (admin only) lists announcements with title, date and author, and an editor with title (max 80 characters) and body (Markdown, max 2,000 characters); publishing emails members who have `news` on. A Settings tab (admin only) lists every §4 value whose "Set in" is settings, with its default, current value and an edit field validated by type.

**States:**
- Loading; no results; member suspended (status chip); deletion scheduled (chip with date); forbidden for non-admin roles (standard forbidden state); load error: standard state; setting rejected ("<key> must be a number between <min> and <max>").

**Controls:**
- "Suspend card" (reason required, 200 characters) → card stops verifying immediately; "Reinstate"; "Reissue card"; "Change roles" (admin only; multiselect of roles in §3.5); "Save setting" on the Settings tab (audit-logged).

**APIs called:** internal: `GET /api/v1/admin/members?q=`, `GET /api/v1/admin/members/:id`, `POST /api/v1/admin/members/:id/card/suspend`, `POST /api/v1/admin/members/:id/card/reinstate`, `POST /api/v1/admin/members/:id/card/reissue`, `PUT /api/v1/admin/members/:id/roles`, `GET /api/v1/admin/settings`, `PUT /api/v1/admin/settings/:key`, `GET/POST /api/v1/admin/announcements`, `DELETE /api/v1/admin/announcements/:id`. External: Resend for `announcement_published` [S7]; roles live only in D1 (§3.5).

### 2.22 S22 — Events management and check-in (staff)

**Purpose:** Create events, manage capacity and RSVPs, and check members in at the door.

**Layout (desktop):** event list with filters (Upcoming, Past, Drafts); editor: title, category, tags (including `welcome`), visibility (public, members), starts at and ends at (America/New_York), venue name, address, neighborhood (shown publicly on S4 instead of the address), capacity, max guests per member (0–3), RSVP closes at, description (Markdown), host, status (draft, published, cancelled). Attendee tab: list with RSVP status, guests, dietary notes, check-in time; export CSV.

**Layout (phone, check-in mode):** full-screen camera scanner; result banner "Checked in: <name> (+1)" in `--accent`, "Not on the list" or "Card not valid"; manual search fallback.

**States:**
- Draft saved; published; cancelled (requires a note sent to everyone RSVP'd); over-capacity edit blocked ("Capacity can't go below the <n> people already confirmed", where n is the confirmed seats including guests); scanner permission denied ("Allow camera access to scan cards, or search by name"); duplicate check-in ("Already checked in at <time>"); offline check-in queue (scans stored locally and sent when online, count shown); load error and forbidden (roles without `events` or `admin`): standard states.

**Controls:**
- "Save draft", "Publish", "Cancel event", "Duplicate", "Export CSV", "Check-in mode", "Check in" on a row.

**APIs called:** internal: `GET/POST /api/v1/admin/events`, `GET/PATCH/DELETE /api/v1/admin/events/:id`, `POST /api/v1/admin/events/:id/duplicate`, `GET /api/v1/admin/events/:id/attendees?q=<name or member no.>` (also used by the manual check-in search), `GET /api/v1/admin/events/:id/attendees.csv`, `POST /api/v1/admin/events/:id/checkins {token | memberId}`. External: Resend emails for cancellation notices [S7].

### 2.23 S23 — Partners, perks and inquiries (staff)

**Purpose:** Turn partner inquiries into active partners and publish their perks.

**Layout (desktop):** tabs Inquiries, Partners, Perks. Inquiries: list with type, organization, date, status (New, Contacted, Converted, Closed). Partner editor: name, type, category, neighborhood, address, website, hours link (URL), logo upload (PNG or SVG up to 500 KB), contact name and email (staff only), public flag. Perk editor: partner, offer text (max 120 characters), terms (max 500), category, starts and expires dates, active flag.

**States:**
- Loading; empty per tab; logo rejected (type or size); perk expired (greyed, hidden from members); inquiry converted (links to the created partner); load error and forbidden (roles without `partners` or `admin`): standard states.

**Controls:**
- "Mark contacted", "Convert to partner", "Close"; "Save partner"; "Save perk"; "Deactivate".

**APIs called:** internal: `GET /api/v1/admin/partner-inquiries`, `PATCH /api/v1/admin/partner-inquiries/:id`, `GET/POST /api/v1/admin/partners`, `PATCH /api/v1/admin/partners/:id`, `POST /api/v1/admin/partners/:id/logo`, `GET/POST /api/v1/admin/perks`, `PATCH /api/v1/admin/perks/:id`. External: none.

### 2.24 S24 — Mentors and matches (staff)

**Purpose:** Keep the mentor roster and pair members with mentors.

**Layout (desktop):** tabs Requests, Mentors, Matches. Mentor editor: name, email, title, company, industries (multi), formats, capacity (active mentees, default 2), bio (max 600), active flag. Request detail shows the member's answers and a ranked list of mentors with matching industry and spare capacity.

**States:**
- Loading; no requests; no mentor with capacity ("No mentor in <industry> has capacity. Add one or raise a capacity."); match created (intro email sent); match ended; load error and forbidden (roles without `mentorship` or `admin`): standard states.

**Controls:**
- "Create match" (sends the introduction email to both); "End match" (reason select); "Save mentor".

**APIs called:** internal: `GET /api/v1/admin/mentorship/requests`, `GET/POST /api/v1/admin/mentors`, `PATCH /api/v1/admin/mentors/:id`, `POST /api/v1/admin/mentorship/matches`, `POST /api/v1/admin/mentorship/matches/:id/end`. External: Resend introduction email [S7].

### 2.25 S25 — Jobs and introductions (staff)

**Purpose:** Post roles from employer partners and forward members' introduction requests.

**Layout (desktop):** job editor (employer partner, title, industry (same list as S16), location type, location, employment type, salary range optional, description Markdown, apply contact email, closes at); intro-request list (member, job, note, resume link, status New / Sent / Declined).

**States:**
- Loading; empty; job closed automatically at `closesAt`; intro sent (timestamp); resume deleted after `resumes.retentionDays` days (§4.4 #8); expired resume link (employer sees the expiry page); load error and forbidden (roles without `jobs` or `admin`): standard states.

**Controls:**
- "Publish job", "Close job", "Send introduction" (emails employer contact and member together with the note and a resume link `https://<site.domain>/r/<token>` valid for `links.resumeExpiryDays` days), "View resume" (staff stream), "Decline" (emails member).

**APIs called:** internal: `GET/POST /api/v1/admin/jobs`, `PATCH /api/v1/admin/jobs/:id`, `GET /api/v1/admin/intro-requests`, `GET /api/v1/admin/intro-requests/:id/resume` (streams the PDF, `Cache-Control: no-store`, audit-logged), `POST /api/v1/admin/intro-requests/:id/send`, `POST /api/v1/admin/intro-requests/:id/decline`; the emailed link `GET /r/:token` streams the same file when the token's HMAC (secret `LINK_SIGNING_SECRET`) and expiry are valid, otherwise returns a page saying "This link has expired. Ask the club for a new one." External: Resend [S7].

### 2.26 S26 — Care requests (care coordinator only)

**Purpose:** Let the care coordinator handle referral requests with the minimum data needed.

**Layout (desktop):** queue (request date, how soon, language, format, status: New, Contacted, Referred, Closed, Withdrawn), detail with member name, contact method and value, note; referral partner select (configured list, §4.7 #4, for example Nevut and the FIDF–Nefesh B'Nefesh Resilience Center [D4][D5]); status buttons; internal note field is not provided by design.

**States:**
- Loading; empty ("No open requests."); overdue (older than 1 business day without "Contacted", row highlighted with `--accent` left border); withdrawn by member (read-only); forbidden for every role except `care_coordinator` (route returns 403 and the rail item is hidden, including for `admin`).

**Controls:**
- "Mark contacted", "Mark referred" (referral partner required), "Close".

**APIs called:** internal: `GET /api/v1/admin/care/requests`, `GET /api/v1/admin/care/requests/:id`, `PATCH /api/v1/admin/care/requests/:id {status, referralPartner}`. External: none.

### 2.27 S27 — Audit log (admin)

**Purpose:** Show who did what to sensitive records.

**Layout (desktop):** filters (actor, action, entity type, date range); table (time, actor, action, entity, entity id, IP country); no edit controls.

**States:**
- Loading; empty for filter; forbidden for non-admin roles (standard forbidden state); load error: standard state. Care-request reads are logged with entity type `care_request` but the log never shows request content.

**Controls:**
- Filters; "Export CSV" (admin only).

**APIs called:** internal: `GET /api/v1/admin/audit?actor=&action=&entity=&from=&to=`, `GET /api/v1/admin/audit.csv`. External: none.

## 3. System architecture

### 3.1 Overview diagram

```mermaid
flowchart LR
  subgraph Clients
    P[Public pages S1–S11<br/>static HTML]
    A[Member + staff SPA<br/>/app/* and /admin/*]
    V[Venue phone camera<br/>→ S10 /v/:token]
  end
  subgraph Cloudflare["Cloudflare (one Worker: wellserved)"]
    SA[Static assets<br/>dist/]
    W[Hono API<br/>/api/v1/*]
    CR[Cron triggers]
    D1[(D1: wellserved)]
    R2[(R2: wellserved-files)]
    T[Turnstile]
  end
  CL[Clerk<br/>sign-in, sessions]
  RS[Resend<br/>email]
  GW[Google Wallet API]
  AP[Apple Wallet / APNs]
  ST[Stripe<br/>only if dues.enabled]
  P --> SA
  A --> SA
  P -->|forms| W
  A -->|Bearer session JWT| W
  V --> W
  W --> D1
  W --> R2
  W -->|siteverify| T
  W -->|authenticateRequest| CL
  A -->|clerk-js| CL
  W --> RS
  W --> GW
  W --> AP
  W --> ST
  CR --> W
```

One Worker named `wellserved` serves everything. Requests matching `/api/*`, `/v/*`, `/media/*` and `/r/*` run the Worker first (`assets.run_worker_first: ["/api/*", "/v/*", "/media/*", "/r/*"]`); all other paths are static assets [S5]. The SPA is served for `/app/*` and `/admin/*` through `assets.not_found_handling: "single-page-application"`, which returns `index.html` with status 200 for unmatched paths [S5]. Public pages exist as real files, so they are never replaced by the SPA shell.

### 3.2 Repository layout

```
wellserved-site/
  wrangler.jsonc              Worker name, compatibility date, assets, D1/R2 bindings, cron triggers
  package.json                one workspace: worker + app; scripts build, dev, deploy, migrate, e2e
  migrations/                 D1 SQL migrations, numbered 0001_init.sql, 0002_….sql
  site/                       public static pages S1–S11 (from the chosen prototype option) and assets/
  app/                        React SPA for /app (S12–S19) and /admin (S20–S27), built with Vite to dist/app
    src/routes/               one file per screen, named s12-home.tsx … s27-audit.tsx
    src/api.ts                typed client for /api/v1 (adds the Clerk session token)
    src/theme.css             tokens from §4.1, selected by data-theme
  worker/src/
    index.ts                  Hono app, route mounting, error handler, scheduled() entry
    auth.ts                   Clerk authenticateRequest, loads users row and roles
    env.ts                    binding and secret types; startup check of required secrets
    routes/public.ts          session, public-config, events (public), partners (public), contact, partner inquiries, waitlist
    routes/files.ts           /media/partners/:id logo streaming and /r/:token signed resume links
    routes/applications.ts    applicant draft, documents, submit, replies
    routes/members.ts         me, notifications, export, deletion, card, wallet passes
    routes/events.ts          events, RSVPs, ICS
    routes/perks.ts           perks
    routes/mentorship.ts      member mentorship
    routes/jobs.ts            jobs, intro requests
    routes/care.ts            member care requests
    routes/verify.ts          card verification
    routes/admin/*.ts         one file per staff screen S20–S27
    lib/db.ts                 D1 helpers (prepare/bind/batch) and row types
    lib/files.ts              R2 put/get/delete with key conventions (§3.8)
    lib/email.ts              Resend client and the templates in §3.6
    lib/turnstile.ts          siteverify call
    lib/card-token.ts         token encode/verify (§3.7)
    lib/audit.ts              audit_log writer
    lib/ics.ts                RFC 5545 event file builder
    lib/wallet-apple.ts       .pkpass builder and signer
    lib/wallet-google.ts      Save-to-Google-Wallet JWT signer
    cron/daily.ts             retention purge, draft expiry, deletions, job auto-close
    cron/reminders.ts         event reminders
  scripts/stage-site.sh       copies site/ and app build into dist/; applies theme.name and seo.indexable (§3.9 rule 2)
  scripts/deploy-cloudflare.sh  stage, migrate, wrangler deploy
  e2e/                        Playwright journeys used as release gates (G1–G9)
```

Library versions are pinned in `package.json` at project start. Current majors found on 2026-12-20: `@clerk/backend` 3.x [S6], `hono` 5.x (from an npm listing snippet, UNVERIFIED) [S10].

### 3.3 Data model (D1, SQLite)

D1 limits that shape this schema: 10 GB per database on Workers Paid, 2 MB maximum row size, 100 bound parameters per query, 1,000 queries per Worker invocation on Paid [S1]. All timestamps are UTC ISO-8601 text; dates shown to people are converted to America/New_York. IDs are ULIDs as text.

```sql
-- 0001_init.sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,                       -- ULID
  clerk_user_id TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT, preferred_name TEXT, phone TEXT, zip TEXT, instagram TEXT, dietary TEXT,
  roles TEXT NOT NULL DEFAULT '["applicant"]', -- JSON array; the only source of roles (§3.5)
  notify_json TEXT NOT NULL DEFAULT '{"events":true,"reminders":true,"jobs":true,"news":true}', -- optional emails only (§3.6)
  deletion_scheduled_at TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE applications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('draft','submitted','needs_info','approved','declined','waitlisted','expired')),
  step INTEGER NOT NULL DEFAULT 1,
  answers_json TEXT NOT NULL DEFAULT '{}',   -- steps 2,3,5 answers
  protocol_accepted_at TEXT, docs_consent_at TEXT,
  submitted_at TEXT, decided_at TEXT, decided_by TEXT REFERENCES users(id),
  note_to_applicant TEXT, internal_note TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX applications_status ON applications(status, submitted_at);

CREATE TABLE application_documents (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id),
  kind TEXT NOT NULL CHECK (kind IN ('release_certificate','lone_soldier_certificate','other')),
  r2_key TEXT NOT NULL, filename TEXT NOT NULL, content_type TEXT NOT NULL, bytes INTEGER NOT NULL,
  uploaded_at TEXT NOT NULL, deleted_at TEXT
);

CREATE TABLE application_replies (
  id TEXT PRIMARY KEY, application_id TEXT NOT NULL REFERENCES applications(id),
  author TEXT NOT NULL CHECK (author IN ('applicant','staff')), body TEXT NOT NULL, created_at TEXT NOT NULL
);

CREATE TABLE members (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  member_no INTEGER NOT NULL UNIQUE,         -- shown as WS-0001
  since TEXT NOT NULL,
  card_status TEXT NOT NULL CHECK (card_status IN ('active','suspended')) DEFAULT 'active',
  card_version INTEGER NOT NULL DEFAULT 1,   -- bump on reissue; old tokens stop verifying
  suspended_reason TEXT
);
CREATE TABLE card_events (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('issued','reissued','suspended','reinstated')),
  reason TEXT, actor_id TEXT, created_at TEXT NOT NULL
);
CREATE TABLE card_checks (
  member_no INTEGER NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (member_no, day)               -- counts only; no IP or venue stored
);

CREATE TABLE events (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, tags_json TEXT NOT NULL DEFAULT '[]',
  visibility TEXT NOT NULL CHECK (visibility IN ('public','members')),
  status TEXT NOT NULL CHECK (status IN ('draft','published','cancelled')),
  starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, venue_name TEXT, address TEXT, neighborhood TEXT,
  capacity INTEGER NOT NULL, max_guests INTEGER NOT NULL DEFAULT 1, rsvp_closes_at TEXT NOT NULL,
  description_md TEXT NOT NULL, host TEXT, cancel_note TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE rsvps (
  event_id TEXT NOT NULL REFERENCES events(id), user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('confirmed','waitlisted','cancelled')),
  guests INTEGER NOT NULL DEFAULT 0, dietary TEXT, waitlist_pos INTEGER,
  checked_in_at TEXT, reminded_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE partners (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL CHECK (type IN ('venue','employer','clinician','patron','mentor')),
  category TEXT, neighborhood TEXT, address TEXT, website TEXT, hours_url TEXT, logo_r2_key TEXT,
  contact_name TEXT, contact_email TEXT, is_public INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE TABLE perks (
  id TEXT PRIMARY KEY, partner_id TEXT NOT NULL REFERENCES partners(id), offer TEXT NOT NULL,
  terms TEXT, category TEXT NOT NULL, starts_on TEXT, expires_on TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE partner_inquiries (
  id TEXT PRIMARY KEY, org TEXT NOT NULL, contact_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
  type TEXT NOT NULL, message TEXT, status TEXT NOT NULL DEFAULT 'new', partner_id TEXT, created_at TEXT NOT NULL
);

CREATE TABLE mentors (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, title TEXT, company TEXT,
  industries_json TEXT NOT NULL, formats_json TEXT NOT NULL, capacity INTEGER NOT NULL DEFAULT 2,
  bio TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE mentorship_requests (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), industry TEXT NOT NULL, goal TEXT NOT NULL,
  note TEXT, format TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('open','matched','withdrawn')),
  replaces_match_id TEXT, created_at TEXT NOT NULL
);
CREATE TABLE mentorship_matches (
  id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES mentorship_requests(id),
  mentor_id TEXT NOT NULL REFERENCES mentors(id), user_id TEXT NOT NULL REFERENCES users(id),
  started_at TEXT NOT NULL, ended_at TEXT, end_reason TEXT
);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY, partner_id TEXT NOT NULL REFERENCES partners(id), title TEXT NOT NULL,
  location_type TEXT NOT NULL CHECK (location_type IN ('nyc','remote','hybrid')), location TEXT,
  employment_type TEXT NOT NULL, salary_range TEXT, description_md TEXT NOT NULL, contact_email TEXT NOT NULL,
  industry TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('open','closed')), closes_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE intro_requests (
  id TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), user_id TEXT NOT NULL REFERENCES users(id),
  note TEXT, resume_r2_key TEXT, status TEXT NOT NULL CHECK (status IN ('new','sent','declined')),
  created_at TEXT NOT NULL, acted_at TEXT, UNIQUE (job_id, user_id)
);

CREATE TABLE care_requests (                 -- readable only by care_coordinator (§3.9 rule 6)
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  language TEXT NOT NULL, format TEXT NOT NULL, urgency TEXT NOT NULL CHECK (urgency IN ('this_week','few_weeks','not_urgent')),
  contact_method TEXT NOT NULL, contact_value TEXT NOT NULL, note TEXT, share_consent_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new','contacted','referred','closed','withdrawn')),
  coordinator_id TEXT, referral_partner TEXT, created_at TEXT NOT NULL, contacted_at TEXT, closed_at TEXT
);

CREATE TABLE announcements (id TEXT PRIMARY KEY, title TEXT NOT NULL, body_md TEXT NOT NULL, published_at TEXT NOT NULL, author_id TEXT REFERENCES users(id));
CREATE TABLE exports (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('pending','ready','expired')),
  r2_key TEXT, requested_at TEXT NOT NULL, ready_at TEXT, expires_at TEXT
);
CREATE TABLE contact_messages (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, topic TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE waitlist (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, city TEXT, reason TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_by TEXT, updated_at TEXT NOT NULL); -- §4 "settings" values
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY, at TEXT NOT NULL, actor_id TEXT, action TEXT NOT NULL,
  entity TEXT NOT NULL, entity_id TEXT, ip_country TEXT, detail_json TEXT   -- never contains care-request content or document bytes
);
CREATE INDEX audit_entity ON audit_log(entity, entity_id, at);
```

**RSVP capacity rule (G5).** `POST /api/v1/events/:id/rsvp` runs one `batch()` (a single transaction in order [S1]): insert-or-update the RSVP as `confirmed` only when `SELECT COALESCE(SUM(1 + guests),0) FROM rsvps WHERE event_id=? AND status='confirmed'` plus the requested seats is ≤ `capacity`; otherwise store `waitlisted` with the next `waitlist_pos`. Because each D1 database executes one query at a time [S1], two requests cannot both take the last seat. Cancelling a confirmed RSVP promotes waitlisted rows in `waitlist_pos` order while seats remain and emails each promoted member.

### 3.4 API conventions

- Base path `/api/v1`. Requests and responses are JSON (`Content-Type: application/json`), except file uploads (`multipart/form-data`, one file per request, field name `file`) and file downloads.
- Authentication: the SPA sends `Authorization: Bearer <Clerk session token>`; the Worker calls `authenticateRequest` from `@clerk/backend` with `authorizedParties: ["https://<site.domain>"]` and the instance `jwtKey` for networkless verification [S6], then loads the `users` row by `clerk_user_id`, creating it with roles `["applicant"]` on first sight.
- Authorization: each route declares the roles it accepts (§3.5); a missing session returns 401, a missing role returns 403.
- Errors: `{"error":{"code":"<snake_case>","message":"<human sentence>"}}` with HTTP 400 (validation, plus `fields` map), 401, 403, 404, 409 (state conflict, for example a decided application), 413 (file too large), 415 (file type), 429 (rate limit, with `Retry-After` seconds), 500 (logged with a request id, message never includes stack traces or SQL).
- Public form endpoints (`/contact`, `/partner-inquiries`, `/waitlist`, `/applications/me/submit`) require a Turnstile token in the body field `turnstileToken`, verified by `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` with `secret`, `response` and `remoteip` before any write [S3]. Tokens are single-use and valid for 300 s [S3], so the client re-renders the widget after a failed submit.
- Rate limits are counted in `rate_limits` per `<route>:<ip>` bucket (§4.8).
- Every write to `applications`, `members`, `card_events`, `care_requests`, roles, and every document read, writes an `audit_log` row.

`GET /api/v1/public-config` returns exactly `{"eligibilityMode": "lone_soldier_only" | "all_idf_veterans", "duesEnabled": boolean, "faqStructureAnswer": string, "walletEnabled": boolean, "careEnabled": boolean, "turnstileSiteKey": string}`, built from §4.2 #2, §4.2 #7, §4.9 #1, §4.6 #3, §4.7 #1 and §4.10 #3, with `Cache-Control: public, max-age=60`. It exposes no other setting.

Route groups (each route is listed with its screen in §2):

| Group | Prefix | Roles |
|---|---|---|
| Public | `/api/v1/session`, `/public-config`, `/events?scope=public`, `/partners?scope=public`, `/contact`, `/partner-inquiries`, `/waitlist`, `/verify/:token`; non-API paths `/media/partners/:id`, `/r/:token` (§3.8) | none |
| Applicant | `/api/v1/applications/me*` | applicant, member |
| Member | `/api/v1/me*`, `/events`, `/perks`, `/mentorship*`, `/jobs*`, `/care/requests*`, `/announcements` | member |
| Staff | `/api/v1/admin/*` | per screen: S20 verifier or admin; S21 admin; S22 events or admin; S23 partners or admin; S24 mentorship or admin; S25 jobs or admin; S26 care_coordinator only; S27 admin |
| Webhooks | `/api/v1/webhooks/stripe` | Stripe signature; mounted only when `dues.enabled` |

### 3.5 Authentication and roles

- Sign-in methods: email verification code and passkeys through Clerk [S6]. Passkeys in a production Clerk instance require a paid Clerk plan (Pro, $25 per month or $20 per month billed annually) [S6]; the free Hobby plan covers up to 50,000 monthly retained users [S6]. `auth.passkeys` (§4.8 #2) controls the passkey option.
- Roles live only in `users.roles` (D1). Clerk holds identity; it never holds roles. Roles: `applicant`, `member`, `verifier`, `events`, `partners`, `mentorship`, `jobs`, `care_coordinator`, `admin`.
- `admin` grants S21, S27 and every staff screen except S26. Only `care_coordinator` opens S26 and its API; this separation is deliberate and enforced in `routes/admin/care.ts`.
- Approval of an application adds `member` and removes `applicant`. Deleting an account deletes the Clerk user with `DELETE https://api.clerk.com/v1/users/{user_id}` [S6].
- The first admin: when `auth.ts` creates a `users` row whose `clerk_user_id` equals the secret `BOOTSTRAP_ADMIN_CLERK_ID` and no user has the `admin` role yet, it grants `["admin"]` and writes an `audit_log` row with action `bootstrap_admin`. After an admin exists the secret has no effect.

### 3.6 Email catalog

All email is sent with `POST https://api.resend.com/emails` (fields `from`, `to`, `subject`, `html`, `text`) and an `Idempotency-Key` header of `<template>:<entity id>:<recipient id>` (recipient id is the user id, or the SHA-256 of the address for non-users) so a retried request never sends twice and each recipient of a multi-recipient template gets their own key [S7]. Plain-text and HTML versions carry the same words. Emails never include document contents, care-request details, or the member card QR.

| Template | Trigger | To |
|---|---|---|
| `application_received` | S7 submit | applicant |
| `application_needs_info` | S20 request info | applicant |
| `application_approved` | S20 approve (includes member number and link to S8 to pick a welcome dinner) | applicant |
| `application_declined` | S20 decline | applicant |
| `waitlist_joined` | waitlist branch | applicant |
| `rsvp_confirmed`, `rsvp_waitlisted`, `rsvp_promoted` | S14 actions, promotions | member |
| `event_reminder` | cron, `events.reminderHoursBefore` before start | confirmed members whose `notify_json.reminders` is true |
| `event_cancelled` | S22 cancel | everyone with an RSVP |
| `mentor_intro` | S24 create match | member and mentor |
| `job_intro` | S25 send introduction | member and employer contact |
| `care_new_request` | S18 submit (body: "A new care request is waiting" and a link) | `inbox.care` |
| `event_published` | S22 publish of a members-visible event | members with `events` on |
| `job_published` | S25 publish | members with `jobs` on |
| `announcement_published` | S21 announcement publish | members with `news` on |
| `staff_new_application`, `staff_new_inquiry`, `staff_new_contact` | submissions | the matching staff inbox |
| `data_export_ready` | export job | member |
| `account_deletion_scheduled` | S19 delete | member |

Resend's free plan allows 3,000 emails per month and 100 per day, and Pro is $20 per month for 50,000 [S7]; the API allows 10 requests per second per team [S7]. Broadcast templates (`event_published`, `job_published`, `announcement_published`) send one email per opted-in member, so the free plan's 100-per-day cap is reached once about 100 members opt in; the club moves to Resend Pro before that point (§4.3 #6), and broadcasts are queued so that no more than 10 requests per second are sent [S7].

### 3.7 Member card token

- QR content: `https://<site.domain>/v/<token>`.
- `token = base64url(member_no as 4-byte big-endian ‖ card_version as 2-byte big-endian ‖ first 12 bytes of HMAC-SHA256(CARD_TOKEN_SECRET, same 6 bytes))`, giving a 24-character token.
- `/v/<token>` serves S10, which calls `GET /api/v1/verify/:token`. The Worker recomputes the HMAC with a constant-time compare, loads `members`, and returns `valid` only when the signature matches, `card_status = 'active'`, and `card_version` equals the stored value. Any other case returns `invalid`, `suspended` or `replaced` as in S10's states.
- The response contains display name (preferred or first name plus last initial), `memberSince` year and `memberNo`; it never returns email, phone, or full surname.
- Reissue increments `card_version`. Rotating `CARD_TOKEN_SECRET` invalidates every card and is done only on suspected compromise, followed by an email to every member.
- **Wallet passes (delivery step 7).** Apple: a `.pkpass` ZIP of `pass.json`, images, `manifest.json` and a detached PKCS#7 `signature` signed with the Pass Type ID certificate and Apple's WWDR intermediate; requires the Apple Developer Program at $99 per year [S8]. Package details and the update web service (`webServiceURL`, `authenticationToken` of at least 16 characters, empty-payload APNs push) come from Apple documentation whose body text could not be retrieved, so they are UNVERIFIED until checked against Apple's pages at build time [S8]. Google: a "Save to Google Wallet" link `https://pay.google.com/gp/v/save/<jwt>` where the JWT is signed RS256 by the issuer service account with claims `iss`, `aud: "google"`, `typ: "savetowallet"`, `origins`, and `payload.genericObjects` (plus `genericClasses`); it requires a Google Wallet API issuer account [S9]. Both passes carry the same QR content as S13 so a pass verifies on S10.

### 3.8 Files, retention and scheduled jobs

R2 bucket `wellserved-files` (binding `FILES`) is private; nothing in it is publicly addressable. Key conventions: `applications/<applicationId>/<docId>`, `intros/<introRequestId>/resume.pdf`, `partners/<partnerId>/logo.<ext>`, `exports/<userId>/<ulid>.zip`. The Worker reads and writes with the binding methods `put`, `get` and `delete` [S2]. Staff document views stream through `GET /api/v1/admin/applications/:id/documents/:docId` after the role check, with `Cache-Control: no-store` and `Content-Disposition: inline`; presigned URLs are not used for documents. Partner logos are served through `GET /media/partners/:id` with a 1-day cache. Member data exports are delivered by a link to `GET /api/v1/me/export/:id` that requires the member's session and expires after `exports.linkExpiryDays` days (rows in `exports`). Resume links sent to employers use `/r/<token>`, where the token is base64url of the intro-request id, the expiry time and an HMAC-SHA256 over both with `LINK_SIGNING_SECRET`; the Worker streams the PDF only while the token is valid. The R2 free tier covers 10 GB-month of storage and 1 million Class A and 10 million Class B operations per month [S12]; at 10 MB per document and two documents per application, 500 applications held at once is 10 GB, and retention keeps the live set far below that.

Cron triggers are configured in `wrangler.jsonc` as `"triggers": {"crons": ["0 8 * * *", "0 14 * * *", "*/15 * * * *"]}`; cron times are UTC and the Worker's `scheduled(controller, env, ctx)` handler dispatches on `controller.cron` [S4].

| Cron (UTC) | Job | Rule |
|---|---|---|
| `0 8 * * *` (03:00 or 04:00 New York) | daily | Delete R2 documents and mark `deleted_at` for applications decided more than `documents.retentionDaysAfterDecision` days ago; delete drafts older than `applications.maxDraftAgeDays`; expire `needs_info` applications older than `applications.infoRequestExpiryDays`; delete resumes older than `resumes.retentionDays`; delete closed and withdrawn care requests older than `care.closedRetentionDays` (measured from `closed_at`, which withdrawal also sets); run scheduled account deletions; close jobs past `closes_at`; delete `audit_log` rows older than `audit.retentionDays`; log counts of each action and the G6 check result |
| `0 14 * * *` (09:00 or 10:00 New York) | reminders | Send `event_reminder` for confirmed RSVPs to events starting within `events.reminderHoursBefore` hours where `reminded_at` is null and the member's `notify_json.reminders` is true; set `reminded_at` for every RSVP checked so each is considered once |
| `*/15 * * * *` | exports | Build pending data exports (JSON of the member's rows, excluding audit entries about them) and email `data_export_ready` |

### 3.9 Security and privacy rules

1. Only the files in `dist/` are deployed; repository files, migrations and scripts are never served (the prototype deploy already enforces this: on 2026-12-20 `/README.md` and `/wrangler.jsonc` returned 404 on both hosts).
2. Every response carries the headers from `_headers`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and a Content-Security-Policy allowing scripts only from self, `challenges.cloudflare.com` and the Clerk Frontend API host; `X-Robots-Tag: noindex, nofollow` is sent until `seo.indexable` is true. Workers static assets apply `_headers` natively [S5]. Because `_headers` and the static pages are files, `scripts/stage-site.sh` reads `seo.indexable` and `theme.name` from `wrangler.jsonc` `vars` at deploy time: it writes the `X-Robots-Tag` line into `dist/_headers` only while `seo.indexable` is false, and sets `data-theme="<theme.name>"` on the `<html>` element of every static page.
3. Secrets are Worker secrets (§4.10), never committed. The Worker checks that every required secret is present on the first request and returns 503 with code `misconfigured` (logged, not shown in detail) when one is missing.
4. Documents: stored only in R2, streamed only to `verifier` and `admin`, every view audit-logged, deleted 30 days after the decision (G6). The database keeps the decision, decider and date, not the document.
5. Personal data collected is limited to the fields in §3.3; the site never asks for date of birth, ID numbers, or military personal numbers as typed fields.
6. Care requests: readable only by `care_coordinator`; the optional note is capped at 500 characters and its label tells members not to include medical details; email notifications contain no request details; closed and withdrawn requests are deleted 30 days after `closed_at`. The club coordinates referrals and does not provide health care, so HIPAA's covered-entity definitions (health plans, clearinghouses, and providers who transmit standard electronic transactions) are not expected to apply [D10]; counsel confirms this before launch. Open decision.
7. New York's breach notification law (N.Y. General Business Law § 899-aa) counts medical information ("medical history, mental or physical condition, or medical treatment") as private information [D11]; the club treats care-request rows as private information and keeps an incident runbook that notifies affected members as that law requires. The exact effective date of the medical-information amendment is UNVERIFIED [D11].
8. Crisis language: S9 and S18 show "call or text 988" with `tel:988` and `sms:988` links; the 988 Lifeline is free, confidential and available 24/7/365 [D7]. The Veterans Crisis Line (988 then 1) describes its audience as US veterans, service members, Guard and Reserve and their supporters, and its eligibility for former IDF soldiers is UNVERIFIED [D8], so the site points to 988 without the "press 1" instruction.
9. Members can export and delete their data from S19; deletion is scheduled 14 days out (§4.8 #6) and removes the users row, member row, RSVPs, requests and R2 objects, keeping only audit rows with the actor id nulled.
10. Staff sessions and member sessions use the same Clerk instance; staff screens additionally re-check roles on every API call, so removing a role takes effect on the next request.

### 3.10 Observability

- Workers logs with a request id per request; errors include route, status and request id, never request bodies.
- Each request logs one JSON line with request id, route, status and `duration_ms` from the Worker's own timer; G4 is measured by the release-gate script, not by a dashboard.
- A daily summary email to `inbox.admin` lists new applications, decisions, overdue applications (G2), overdue care requests (count only, G7), and the retention job's G6 result.
- Product metrics come from D1 queries on S20, S22 and S26 rather than third-party analytics, so no tracking cookies are set.

### 3.11 Delivery order

Each step ships to production behind the previous one and is usable on its own.

1. **Foundation.** Worker with Hono, D1 migrations, Clerk sign-in (S11), roles, audit log, chosen theme on public pages S1–S6 and S9, contact and partner-inquiry forms with Turnstile and email, waitlist. Gate: G8 and G9 on public pages.
2. **Apply, verify and card.** S7, S8, S20, document upload and streaming, decisions and emails, daily retention job, member numbers, card tokens, S13 card and S10 verification (approved members land directly on S13 until step 3 ships). S8's welcome-dinner picker stays hidden until step 4. Gate: G1 on a test cohort, G3, G4, G6.
3. **Member home and account.** S12, S19, S21 (including Settings and Announcements), export and deletion. Gate: G8 on S12, S19 and S21; an export request produces a download within one `*/15` cron cycle; a scheduled deletion removes the member's rows and R2 objects on its date (checked by query).
4. **Events.** S4 live data, S14, S22 with RSVP capacity, waitlist, ICS, reminders, door check-in. Gate: G5.
5. **City and work.** S15 and S23 perks and partners, S16 and S24 mentorship, S17 and S25 jobs.
6. **Care.** S18 and S26, turned on with `care.enabled` once referral agreements with partner programs (for example Nevut and the FIDF–Nefesh B'Nefesh Resilience Center [D4][D5]) are in place. Gate: G7 on test requests.
7. **Wallet passes.** Apple and Google passes on S13 behind `wallet.enabled`.
8. **Dues (only if the founders decide to charge).** Stripe Checkout `POST https://api.stripe.com/v1/checkout/sessions` with `mode=subscription` [S13], webhook handling of `customer.subscription.created`, `invoice.paid` and `invoice.payment_failed` [S13]; `customer.subscription.deleted` handling is UNVERIFIED against the pages read and is confirmed at build time.

## 4. Configuration

Values live in one of four places: **wrangler** (`wrangler.jsonc` `vars`, changed by a deploy), **secret** (`wrangler secret put`, never in the repository), **settings** (the `settings` key-value rows editable by `admin` on S21's Settings tab, read at request time), or **record** (a field on an individual event, perk, job or mentor that overrides the default). The "Override" column names the record that can override a default.

### 4.1 Theme tokens

`theme.name` selects one column. Tokens are CSS custom properties on `:root[data-theme=<name>]`.

| Token | ember (default) | field | harbor | Set in |
|---|---|---|---|---|
| `--bg` | #0A0A0A | #0B0B0B | #090A0B | `app/src/theme.css`, `site/assets/theme.css` |
| `--bg-2` | #111110 | #121311 | #101214 | same |
| `--line` | #262422 | #23251F | rgba(255,255,255,.08) | same |
| `--ink` | #EDE6DA | #E9ECE3 | #EEF2F3 | same |
| `--ink-2` | #A39C90 | #9EA394 | #9AA4A8 | same |
| `--ink-3` | #6E685F | #61665A | #5E676B | same |
| `--accent` | #E2733A | #9FC45E | #2FB4C6 | same |
| `--accent-ink` | #0A0A0A | #0B0B0B | #06191C | same |
| `--display` | "Cormorant Garamond", Georgia, serif | "Space Grotesk", system-ui, sans-serif | "Instrument Serif", Georgia, serif | same |
| `--body` | Inter, system-ui, sans-serif | "Space Grotesk", system-ui, sans-serif | Manrope, system-ui, sans-serif | same |
| `--max` | 1180px | 1240px | 1160px | same |

Current brand reference (not used on the dark site, kept for print and partner materials): cream #F5F1E7, navy #18243B, steel blue #809EAE, Marcellus and PT Serif [D9].

### 4.2 Brand, region and eligibility

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `theme.name` | `ember` | wrangler (applied by `scripts/stage-site.sh` at deploy) | none |
| 2 | `eligibility.mode` (`lone_soldier_only` or `all_idf_veterans`) | `lone_soldier_only` | settings | none |
| 3 | `region.name` | New York City | settings | none |
| 4 | `region.zipPrefixes` | 100–119 (New York), 070–079 (New Jersey), 068–069 (Connecticut) | settings | none |
| 5 | `site.domain` | wellservednyc.com | wrangler | none |
| 6 | `seo.indexable` | false (sends `X-Robots-Tag: noindex, nofollow`) | wrangler (applied by `scripts/stage-site.sh` at deploy) | none |
| 7 | `faq.structureAnswer` | empty (question hidden) | settings | none |

### 4.3 Contact and email

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `email.from` and `email.replyTo` | `Well Served <club@wellservednyc.com>` (open decision: founders confirm the address) | wrangler | none |
| 2 | `inbox.membership` | club@wellservednyc.com | settings | none |
| 3 | `inbox.partnerships` | club@wellservednyc.com | settings | none |
| 4 | `sla.replyBusinessDays` (shown on S5, S9) | 3 | settings | none |
| 5 | `inbox.care` | care inbox owned by the care coordinator; defaults to `inbox.membership` until set | settings | none |
| 6 | `email.plan` | Resend Free (3,000 per month, 100 per day) [S7] | Resend dashboard | none |
| 7 | `inbox.admin` (daily summary) | club@wellservednyc.com | settings | none |

### 4.4 Applications and documents

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `applications.reviewSlaDays` | 7 | settings | none |
| 2 | `applications.maxDraftAgeDays` | 90 | settings | none |
| 3 | `upload.types` | application/pdf, image/jpeg, image/png, image/heic | wrangler | none |
| 4 | `upload.maxBytes` (documents) | 10,485,760 (10 MB) | wrangler | none |
| 5 | `applications.requireLoneSoldierCert` | true when `eligibility.mode` is `lone_soldier_only`, else false | derived | none |
| 6 | `documents.retentionDaysAfterDecision` | 30 | settings | none |
| 7 | `applications.infoRequestExpiryDays` | 30 | settings | none |
| 8 | `resumes.retentionDays` | 90 | settings | none |
| 9 | `upload.resumeMaxBytes` | 5,242,880 (5 MB, PDF only) | wrangler | none |
| 10 | `upload.logoMaxBytes` | 512,000 (500 KB, PNG or SVG) | wrangler | none |
| 11 | `links.resumeExpiryDays` | 7 | settings | none |
| 12 | `exports.linkExpiryDays` | 7 | settings | none |

### 4.5 Member card

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `card.numberPrefix` | `WS-` | wrangler | none |
| 2 | `card.numberPadding` | 4 digits | wrangler | none |
| 3 | `card.firstNumber` | 1 | migration 0001 | none |
| 4 | `card.verifyDisplay` | first name plus last initial | wrangler | none |
| 5 | `card.qrSizePx` | 240 | wrangler | none |

### 4.6 Events and wallet

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `events.defaultCapacity` | 12 | settings | event `capacity` |
| 2 | `events.defaultMaxGuests` | 1 | settings | event `max_guests` (0–3) |
| 3 | `wallet.enabled` | false | wrangler | none |
| 4 | `events.reminderHoursBefore` | 24 | settings | none |
| 5 | `events.rsvpClosesHoursBefore` | 24 | settings | event `rsvp_closes_at` |
| 6 | `events.timezone` | America/New_York | wrangler | none |

### 4.7 Care

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `care.enabled` | false until delivery step 6 (hides S18 and the S12 tile) | settings | none |
| 2 | `care.ackBusinessDays` | 1 | settings | none |
| 3 | `care.closedRetentionDays` | 30 | settings | none |
| 4 | `care.referralPartners` | Nevut; FIDF–Nefesh B'Nefesh Lone Soldiers Program Resilience Center [D4][D5] | settings | none |
| 5 | `care.languages` | English, Hebrew, Russian, French, Spanish, Other | settings | none |
| 6 | `care.noteMaxChars` | 500 | wrangler | none |
| 7 | `calendar.closedDates` (dates excluded from business days, used by G7 and the S26 overdue rule; G2 counts calendar days) | empty list; staff add US federal and Jewish holiday dates each year | settings | none |
| 8 | `calendar.businessDays` | Monday–Friday, America/New_York | wrangler | none |
| 9 | `mentorship.matchSlaDays` | 14 | settings | none |

### 4.8 Security and limits

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `rateLimit.publicFormsPerHourPerIp` | 5 per route | wrangler | none |
| 2 | `auth.passkeys` | true (requires Clerk Pro in production) [S6] | Clerk dashboard | none |
| 3 | `rateLimit.verifyPerMinutePerIp` | 30 | wrangler | none |
| 4 | `auth.sessionLifetime` | 7 days | Clerk dashboard | none |
| 5 | `turnstile.widgetMode` | managed | Cloudflare dashboard | none |
| 6 | `account.deletionGraceDays` | 14 | settings | none |
| 7 | `audit.retentionDays` | 730 | settings | none |

### 4.9 Payments

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `dues.enabled` | false | wrangler | none |
| 2 | `dues.amountUsdPerYear` | 0 | Stripe price (when enabled) | none |
| 3 | `dues.stripePriceId` | unset; required only when `dues.enabled` is true | secret | none |

### 4.10 Secrets and bindings

| # | Setting | Default | Set in | Override |
|---|---|---|---|---|
| 1 | `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_JWT_KEY` | none; required at startup | secret | none |
| 2 | `RESEND_API_KEY` | none; required at startup | secret | none |
| 3 | `TURNSTILE_SITE_KEY` (public), `TURNSTILE_SECRET_KEY` | none; required at startup | wrangler (site key), secret (secret key) | none |
| 4 | `CARD_TOKEN_SECRET` (32 random bytes, base64) | none; required at startup | secret | none |
| 5 | `BOOTSTRAP_ADMIN_CLERK_ID` | none; used only until the first admin exists (§3.5) | secret | none |
| 6 | `APPLE_PASS_CERT`, `APPLE_PASS_KEY`, `APPLE_WWDR_CERT`, `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID` | none; required when `wallet.enabled` | secret | none |
| 7 | `GOOGLE_WALLET_SA_KEY`, `GOOGLE_WALLET_ISSUER_ID` | none; required when `wallet.enabled` | secret | none |
| 8 | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | none; required when `dues.enabled` | secret | none |
| 9 | `DB` (D1 database `wellserved`) | binding | wrangler | none |
| 10 | `FILES` (R2 bucket `wellserved-files`) | binding | wrangler | none |
| 11 | `ASSETS` (static assets from `./dist`) | binding | wrangler | none |
| 12 | Cron triggers | `0 8 * * *`, `0 14 * * *`, `*/15 * * * *` (UTC) [S4] | wrangler | none |
| 13 | `LINK_SIGNING_SECRET` (32 random bytes, base64) | none; required at startup | secret | none |

## 5. Research appendix

All sources retrieved 2026-12-20.

### 5.1 Platform: Cloudflare

D1 databases are limited to 10 GB on Workers Paid (500 MB on Free), with a 2 MB maximum row size, 100 KB maximum statement length, 100 bound parameters per query, 1,000 queries per invocation on Paid, and a 30 s query limit; each database processes queries one at a time [S1]. `batch()` runs its statements in order inside one transaction [S1]. R2's Workers binding exposes `head`, `get`, `put`, `delete`, `list` and multipart upload methods [S2]; presigned URLs last from 1 s to 7 days and work only on the account's S3 endpoint [S2]. R2's free tier includes 10 GB-month of storage, 1 million Class A and 10 million Class B operations per month, and free egress; standard storage is priced at $0.0185 per GB-month from 2027-01-01 [S12]. Turnstile tokens are verified with `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` using `secret`, `response` and optional `remoteip` and `idempotency_key`; tokens last 300 s, are single-use and are at most 2,048 characters [S3]. Cron triggers are declared under `triggers.crons`, run in UTC, and call `scheduled(controller, env, ctx)` [S4]. Static assets support `not_found_handling` values `single-page-application`, `404-page` and `none`, and `run_worker_first` accepts a boolean or a list of route patterns [S5]. `_headers` and `_redirects` files work natively for Workers static assets [S5].

### 5.2 Identity: Clerk

`authenticateRequest` in `@clerk/backend` verifies a request's session and, given the instance `jwtKey`, does so without a network call; `authorizedParties` restricts accepted origins [S6]. The current `@clerk/backend` major version is 3 [S6]. Clerk supports passkeys, email verification codes and email links; passkeys in production need a paid plan [S6]. The free Hobby plan covers up to 50,000 monthly retained users; Pro costs $25 per month or $20 per month billed annually [S6]. Users are deleted with `DELETE https://api.clerk.com/v1/users/{user_id}` [S6]; metadata is updated through dedicated `PATCH`/`PUT /v1/users/{user_id}/metadata` endpoints since API version 2026-05-12 [S6] (this PRD keeps roles in D1 and does not use Clerk metadata).

### 5.3 Email: Resend

Email is sent with `POST https://api.resend.com/emails`, requiring `from`, `to` (up to 50 addresses) and `subject`, with `html`, `text` or a template; an `Idempotency-Key` header deduplicates for 24 hours [S7]. The free plan allows 3,000 emails per month and 100 per day; Pro is $20 per month for 50,000; the API rate limit is 10 requests per second per team [S7].

### 5.4 Wallet passes

The Apple Developer Program costs $99 per membership year [S8]. Pass structure (`pass.json`, `manifest.json`, detached PKCS#7 `signature` using a Pass Type ID certificate and the WWDR intermediate) and the update web service are described on Apple's Wallet pages, whose body text could not be retrieved; those details are UNVERIFIED [S8]. Google's "Save to Google Wallet" link is `https://pay.google.com/gp/v/save/<jwt>`, signed RS256 with `iss`, `aud: "google"`, `typ: "savetowallet"`, `origins` and `payload.genericObjects`; issuing requires a Google Wallet API issuer account, and generic passes cover membership cards [S9].

### 5.5 Accessibility, framework and payments

WCAG 2.2 success criterion 2.5.8 Target Size (Minimum), Level AA, requires pointer targets of at least 24 by 24 CSS pixels unless a listed exception applies [S11]. Hono documents Cloudflare Workers as a supported runtime; its current major version (5) comes from an npm listing snippet and is UNVERIFIED [S10]. Stripe Checkout sessions are created with `POST https://api.stripe.com/v1/checkout/sessions` and `mode=subscription` for recurring billing [S13]; subscription webhooks include `customer.subscription.created`, `invoice.paid` and `invoice.payment_failed` [S13].

### 5.6 Domain: lone soldiers, documents and care

A lone soldier is a soldier without a support system in Israel; for eligibility none of their first-degree relatives may live in Israel, and status is granted only after the first draft notice (Tzav Rishon) [D1]. The release certificate is the "Teudat Shichrur" [D3]. Lost discharge certificates, lone soldier certificates and reserve certificates can be reissued through the IDF personnel certificates site, and post-discharge benefits require a lone soldier certificate valid until discharge [D2]. The FIDF–Nefesh B'Nefesh Lone Soldiers Program Resilience Center, run with Sheba Medical Center, offers therapy in Israel and the US to post-army international lone soldiers and to reservists from abroad who served in "Iron Swords" and returned to the US; its registration form includes consent to share information for referral [D5]. FIDF describes mental-health work with Nefesh B'Nefesh and Nevut, including for those returning to the US [D6]. Nevut serves lone soldier veterans outside Israel with well-being (therapy), career advancement, community, peer pairing (Tzemed), retreats and reservist support, and its coordinators connect people to mental health, career or crisis resources [D4]. The 988 Suicide & Crisis Lifeline is free, confidential and available 24/7/365 by call, text or chat [D7]. The Veterans Crisis Line (988 then 1, text 838255) serves US veterans, service members, Guard and Reserve members and their supporters [D8]. HIPAA applies to covered entities (health plans, clearinghouses, and providers that transmit standard electronic transactions) and their business associates [D10]. New York General Business Law § 899-aa includes medical information and health insurance information in "private information" for breach notification [D11]. The current brand (badge, tagline, mission copy, palette, type) is from the club's live site and Instagram [D9].

### 5.7 Practices applied

Classic practices kept: progressive enhancement for public pages (they work without JavaScript except forms that need Turnstile); server-side validation of every field regardless of client checks; idempotency keys on outbound email; data minimization and timed deletion for sensitive files. Practices avoided: presigned URLs for identity documents (a leaked link would expose the file for its whole lifetime [S2]); storing roles in the identity provider alongside the database (two sources of truth); third-party analytics cookies.

### Sources

- [S1] Cloudflare D1 limits — https://developers.cloudflare.com/d1/platform/limits/
- [S1] Cloudflare D1 Worker API — https://developers.cloudflare.com/d1/worker-api/d1-database/
- [S2] Cloudflare R2 Workers API reference — https://developers.cloudflare.com/r2/api/workers/workers-api-reference/
- [S2] Cloudflare R2 presigned URLs — https://developers.cloudflare.com/r2/api/s3/presigned-urls/
- [S3] Cloudflare Turnstile server-side validation — https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
- [S4] Cloudflare Workers cron triggers — https://developers.cloudflare.com/workers/configuration/cron-triggers/
- [S5] Wrangler configuration (assets) — https://developers.cloudflare.com/workers/wrangler/configuration/
- [S5] Workers static assets binding — https://developers.cloudflare.com/workers/static-assets/binding/
- [S5] Workers static assets SPA routing — https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/
- [S5] Workers static assets headers — https://developers.cloudflare.com/workers/static-assets/headers/
- [S6] Clerk authenticateRequest — https://clerk.com/docs/reference/backend/authenticate-request
- [S6] Clerk sign-up and sign-in options — https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options
- [S6] Clerk pricing — https://clerk.com/pricing
- [S6] @clerk/backend on npm — https://www.npmjs.com/package/@clerk/backend
- [S6] Clerk delete user — https://clerk.com/docs/reference/backend/user/delete-user
- [S6] Clerk update user metadata — https://clerk.com/docs/reference/backend/user/update-user-metadata
- [S7] Resend send email — https://resend.com/docs/api-reference/emails/send-email
- [S7] Resend pricing — https://resend.com/pricing
- [S7] Resend rate limit — https://resend.com/docs/api-reference/rate-limit
- [S8] Apple Developer Program enrollment — https://developer.apple.com/programs/enroll/
- [S8] Apple Wallet: building a pass — https://developer.apple.com/documentation/walletpasses/building-a-pass
- [S8] Apple Wallet: updating passes — https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
- [S9] Google Wallet generic passes — https://developers.google.com/wallet/generic
- [S9] Google Wallet JWT save link — https://developers.google.com/wallet/generic/use-cases/jwt
- [S10] Hono on Cloudflare Workers — https://hono.dev/docs/getting-started/cloudflare-workers
- [S10] hono on npm — https://www.npmjs.com/package/hono
- [S11] Understanding WCAG 2.2 SC 2.5.8 Target Size (Minimum) — https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html
- [S12] Cloudflare R2 pricing — https://developers.cloudflare.com/r2/pricing/
- [S13] Stripe create Checkout Session — https://docs.stripe.com/api/checkout/sessions/create
- [S13] Stripe subscription webhooks — https://docs.stripe.com/billing/subscriptions/webhooks
- [D1] Mahal (Israel Ministry of Defense): lone soldier information — https://www.mahal.org.il/en/Pages/Lone-Soldier-Information.aspx
- [D2] IDF personnel certificates site — https://ishurim.prat.idf.il/Account/Login
- [D2] Ministry of Defense discharged soldiers leaflet — https://www.hachvana.mod.gov.il/odot/Publicity/Documents/%D7%A2%D7%9C%D7%95%D7%9F%20%D7%91%D7%95%D7%93%D7%93%D7%99%D7%9D%20%D7%90%D7%A0%D7%92%D7%9C%D7%99%D7%AA%20(3).pdf
- [D3] Nefesh B'Nefesh post-army guide — https://www.nbn.org.il/nbnlsp/wp-content/uploads/2021/08/post-arrmy-eng.pdf
- [D4] Nevut programs — https://nevut.org/our-programs/
- [D4] Nevut: join and get support — https://nevut.org/join-nevut/
- [D5] Nefesh B'Nefesh Lone Soldiers Program Resilience Center — https://www.nbn.org.il/lsp-resilience/
- [D6] FIDF 2025 distribution — https://www.fidf.org/fidf-record-distribution-2025-idf-support/
- [D7] 988 Suicide & Crisis Lifeline — https://988lifeline.org/
- [D8] Veterans Crisis Line — https://www.veteranscrisisline.net/
- [D9] Well Served live site — https://www.wellservednyc.com
- [D9] Well Served Instagram — https://www.instagram.com/wellservednyc/
- [D10] HHS: covered entities and business associates — https://www.hhs.gov/hipaa/for-professionals/covered-entities/index.html
- [D11] N.Y. General Business Law § 899-aa — https://www.nysenate.gov/legislation/laws/GBS/899-AA

**Could not be verified:** Apple Wallet pass package and update-service details (Apple pages returned titles only); Hono's exact current major version; D1 statement methods `first`, `run`, `all` on the D1 API page (used only via `batch` and `prepare`/`bind` in this PRD); Stripe's `customer.subscription.updated` and `.deleted` event names on the pages read; the IDF's own English definition page for lone soldiers (did not load), the Hebrew names "ishur chayal boded" and "Agaf Koach Adam", and the "distinguished lone soldier" category; whether the Veterans Crisis Line serves former IDF soldiers; the effective date of the medical-information amendment to N.Y. GBL § 899-aa; the 988 chat URL path; NYC Well's current status.
