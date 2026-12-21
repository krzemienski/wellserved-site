// Delivery step 1 drive: public pages S1–S6, S9, S11 on the live staging Worker.
import { BASE, VIEWPORTS, assert, axe, d1, d1File, has, http, launch, makeLog, many, newPage, one, runDir, save, shot, smallTargets } from "./lib.mjs";

const dir = runDir(1);
const log = makeLog(dir);
const results = [];
const T = "+clerk_test@example.com";
const TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
log(`run dir ${dir}`);

const resetForms = () =>
  d1(`DELETE FROM rate_limits; DELETE FROM contact_messages WHERE email LIKE '%clerk_test%'; DELETE FROM partner_inquiries WHERE email LIKE '%clerk_test%'; DELETE FROM waitlist WHERE email LIKE '%clerk_test%'`);
resetForms();
d1File("e2e/seed-step1.sql");
d1(`DELETE FROM settings WHERE key = 'faq.structureAnswer'`);
log("D1 reset: rate_limits + clerk_test form rows cleared; seed1 events/partners inserted");

/* ---------------- routes ---------------- */
{
  const r1 = await http("GET", "/api/v1/session");
  assert(results, "R1", r1.status === 200 && r1.json?.signedIn === false && r1.json?.role === null, r1.text);
  const r2 = await http("GET", "/api/v1/public-config");
  const keys = Object.keys(r2.json ?? {}).sort().join(",");
  assert(results, "R2", r2.status === 200 && keys === "careEnabled,duesEnabled,eligibilityMode,faqStructureAnswer,turnstileSiteKey,walletEnabled" && r2.headers["cache-control"] === "public, max-age=60", { body: r2.json, cc: r2.headers["cache-control"] });
  const r3 = await http("GET", "/api/v1/events?scope=public&limit=3");
  const titles = r3.json?.events?.map((e) => e.title) ?? [];
  assert(results, "R3", r3.status === 200 && titles.length === 3 && !titles.some((t) => /Members-only|Draft|Past/.test(t)) && r3.json.events.every((e) => !("address" in e)), titles);
  const r4 = await http("GET", "/api/v1/partners?scope=public");
  const names = r4.json?.partners?.map((p) => p.name) ?? [];
  assert(results, "R4", r4.status === 200 && names.includes("Example Barber Co.") && !names.includes("Hidden Partner LLC") && r4.json.partners.every((p) => !("contact_email" in p) && !("contactEmail" in p)), names);
  const r11 = await http("GET", "/api/v1/events?scope=member");
  assert(results, "R11", r11.status === 401 && r11.json?.error?.code === "unauthorized", { status: r11.status, body: r11.json });
  const r11b = await http("GET", "/api/v1/events?scope=member", null, { Authorization: "Bearer not-a-real-token" });
  assert(results, "R11.misconfigured", r11b.status === 503 && r11b.json?.error?.code === "misconfigured", { status: r11b.status, body: r11b.json, note: "Clerk keys unset (NEEDS-YOU): a request carrying a session token cannot be verified" });
  const leaks = [];
  for (const p of ["/README.md", "/wrangler.jsonc", "/migrations/0001_init.sql", "/PRD.md", "/.dev.vars.staging", "/package.json"]) leaks.push([p, (await http("GET", p)).status]);
  assert(results, "R12", leaks.every(([, s]) => s === 404), leaks);
  const page = await http("GET", "/");
  const apiH = r2.headers;
  const need = (h) => h["x-content-type-options"] === "nosniff" && h["x-frame-options"] === "DENY" && h["referrer-policy"] === "strict-origin-when-cross-origin" && /noindex/.test(h["x-robots-tag"] ?? "");
  assert(results, "R13", need(page.headers) && need(apiH) && /script-src 'self' https:\/\/challenges\.cloudflare\.com/.test(page.headers["content-security-policy"] ?? ""), {
    page: { csp: page.headers["content-security-policy"]?.slice(0, 90), robots: page.headers["x-robots-tag"] },
    api: { robots: apiH["x-robots-tag"], nosniff: apiH["x-content-type-options"] },
  });

  const noTok = await http("POST", "/api/v1/contact", { name: "No Token", email: `notoken${T}`, topic: "General", message: "hi" });
  const noTokRow = d1(`SELECT count(*) n FROM contact_messages WHERE email = 'notoken${T}'`)[0].n;
  assert(results, "R6", noTok.status === 400 && noTok.json?.error?.code === "turnstile_failed" && noTokRow === 0, { status: noTok.status, body: noTok.json, rows: noTokRow });
  const badEmail = await http("POST", "/api/v1/contact", { name: "Bad", email: "not-an-email", topic: "General", message: "hi", turnstileToken: "x" });
  assert(results, "R7", badEmail.status === 400 && badEmail.json?.error?.fields?.email === "Enter an email address we can reply to.", badEmail.json);
  const ok = await http("POST", "/api/v1/contact", { name: "Route Tester", email: `route${T}`, topic: "Press", message: "Route check message", turnstileToken: TOKEN });
  const row = d1(`SELECT name, email, topic, message FROM contact_messages WHERE email = 'route${T}'`);
  assert(results, "R5", ok.status === 201 && row.length === 1 && row[0].topic === "Press" && row[0].message === "Route check message", { status: ok.status, body: ok.json, row });
  const inq = await http("POST", "/api/v1/partner-inquiries", { org: "Route Org", contactName: "Rina Route", email: `inq${T}`, phone: "+12125550123", type: "venue", message: "We'd like to offer a perk.", turnstileToken: TOKEN });
  const inqRow = d1(`SELECT org, type, status, phone FROM partner_inquiries WHERE email = 'inq${T}'`);
  assert(results, "R9", inq.status === 201 && inqRow.length === 1 && inqRow[0].status === "new" && inqRow[0].phone === "+12125550123", { status: inq.status, row: inqRow });
  const w1 = await http("POST", "/api/v1/waitlist", { email: `wait${T}`, city: "Boston", reason: "outside_region", turnstileToken: TOKEN });
  const w2 = await http("POST", "/api/v1/waitlist", { email: `wait${T}`, city: "Chicago", reason: "outside_region", turnstileToken: TOKEN });
  const wRows = d1(`SELECT email, city, reason FROM waitlist WHERE email = 'wait${T}'`);
  assert(results, "R10", w1.status === 201 && w2.status === 200 && wRows.length === 1 && wRows[0].city === "Chicago", { first: w1.status, second: w2.status, rows: wRows });
  const statuses = [];
  for (let i = 0; i < 5; i++) {
    const r = await http("POST", "/api/v1/contact", { name: "Rate", email: `rate${i}${T}`, topic: "General", message: "rate", turnstileToken: TOKEN });
    statuses.push([r.status, r.headers["retry-after"] ?? null, r.json?.error?.code ?? "ok"]);
  }
  assert(results, "R8", statuses.slice(0, 4).every((s) => s[0] === 201) && statuses[4][0] === 429 && Number(statuses[4][1]) > 0 && statuses[4][2] === "rate_limited", statuses);
  save(dir, "routes.json", { R5: ok.json, R9: inq.json, rateLimit: statuses, d1: { contact: row, inquiry: inqRow, waitlist: wRows } });
  resetForms();
  log(`routes: ${results.map((r) => `${r.id}=${r.pass ? "PASS" : "FAIL"}`).join(" ")}`);
}

/* ---------------- screens ---------------- */
const browser = await launch();
const a11y = {};
const targets = {};
/** Turnstile keeps a connection open, so wait for our own requests instead of networkidle. */
async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
  await page.waitForFunction(() => ![...document.querySelectorAll("[aria-busy=true]")].length, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);
}
async function capture(path, name, opts = {}) {
  for (const vp of Object.keys(VIEWPORTS)) {
    const page = await newPage(browser, vp);
    if (opts.route) await opts.route(page);
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
    await settle(page);
    await shot(page, dir, `${name}-${VIEWPORTS[vp].width}`);
    if (opts.audit) {
      a11y[`${name}-${vp}`] = await axe(page);
      targets[`${name}-${vp}`] = await smallTargets(page);
    }
    if (opts.after) await opts.after(page, vp);
    await page.context().close();
  }
}
async function captureLoading(path, pattern, name, sel, expect, id) {
  for (const vp of Object.keys(VIEWPORTS)) {
    const page = await newPage(browser, vp);
    await page.route(pattern, async (r) => {
      await sleep(5000);
      await r.continue().catch(() => {});
    });
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(800);
    const n = await page.locator(sel).count();
    await shot(page, dir, `${name}-${VIEWPORTS[vp].width}`);
    if (vp === "phone") assert(results, id, n === expect, { skeletons: n });
    await page.context().close();
  }
}
const text = (page) => one(page, "main", (m) => m.innerText);

await capture("/", "s1-default", {
  audit: true,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const t = await text(page);
    const ev = await many(page, "#events-strip h3", (h) => h.map((x) => x.textContent));
    const partners = await many(page, "#partner-strip li", (l) => l.map((x) => x.textContent.trim()));
    save(dir, "s1-default-text.txt", t);
    const tl = t.toLowerCase();
    assert(results, "A1", tl.includes("the lone soldier club · est. 2026 · new york city") && tl.includes("apply for an invitation") && tl.includes("read the protocol") && t.includes("Life after service.") && tl.includes("before you ask."), "hero, CTAs, lede, FAQ teaser");
    assert(results, "A1.events", ev.length === 3 && !ev.some((x) => /Members-only|Draft|Past/.test(x)), ev);
    assert(results, "A5.partners-public-only", partners.length === 2 && !partners.some((p) => p.includes("Hidden")), partners);
    await page.click("#menu-btn");
    await shot(page, dir, "s1-menu-390");
    const items = await many(page, "#menu-sheet a", (a) => a.map((x) => x.textContent.trim()));
    await page.keyboard.press("Escape");
    const hidden = await one(page, "#menu-sheet", (s) => s.hidden);
    assert(results, "A6", items.join("|") === "Mission|Protocol|Membership|Events|Partners|FAQ|Sign in" && hidden, { items, closedOnEsc: hidden });
  },
});
await captureLoading("/", "**/api/v1/events*", "s1-events-loading", "#events-strip .skeleton", 3, "A2");
await capture("/", "s1-events-failed", {
  route: (page) => page.route("**/api/v1/events*", (r) => r.abort("internetdisconnected")),
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const hidden = await one(page, "#events", (s) => s.hidden);
    const errText = /error|couldn't|failed/i.test(await text(page));
    assert(results, "A4", hidden && !errText, { sectionHidden: hidden, errorTextShown: errText });
  },
});
await capture("/", "s1-partners-failed", {
  route: (page) => page.route("**/api/v1/partners*", (r) => r.abort("internetdisconnected")),
  after: async (page, vp) => vp === "phone" && assert(results, "A5.failed", await one(page, "#partners", (s) => s.hidden), "partner section hidden on failure"),
});

await capture("/protocol/", "s2-protocol", {
  audit: true,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const arts = await many(page, ".protocol-list h2", (h) => h.map((x) => x.textContent));
    const apply = await one(page, "main a.btn.solid", (a) => a.getAttribute("href"));
    assert(results, "A7", arts.length === 7 && arts[0] === "No rank at the table." && arts[6] === "No one eats alone." && apply === "/apply/", { arts, apply });
  },
});
await capture("/membership/", "s3-membership", {
  audit: true,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const t = await text(page);
    const n = await page.locator(".benefit").count();
    assert(results, "A8", n === 6 && t.toLowerCase().includes("a. levi") && t.toLowerCase().includes("ws-0001") && t.includes("2026") && t.includes("Wallet pass coming soon"), { benefits: n, wallet: t.match(/Wallet pass[^\n]*/)?.[0] });
  },
});

await capture("/events/", "s4-default", {
  audit: true,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const cards = await many(page, ".event-card h3", (h) => h.map((x) => x.textContent));
    await page.click(".event-card button.expand");
    await shot(page, dir, "s4-expanded-390");
    const signin = await one(page, ".event-card .more a", (a) => [a.textContent, a.getAttribute("href")]);
    assert(results, "A9.list+expand", cards.length === 3 && signin[0] === "Members: sign in to RSVP" && signin[1].startsWith("/sign-in/?next="), { cards, signin });
    const reqUrls = [];
    page.on("request", (r) => r.url().includes("/api/v1/events") && reqUrls.push(r.url()));
    await page.click('#filters button[data-cat="community"]');
    await page.waitForSelector("#show-all");
    await shot(page, dir, "s4-filtered-empty-390");
    const fe = await text(page);
    await page.click("#show-all");
    await page.waitForSelector(".event-card");
    assert(results, "A9.filter", reqUrls.some((u) => u.includes("category=community")) && fe.includes("Nothing in this category yet."), { reqUrls });
  },
});
await captureLoading("/events/", "**/api/v1/events*", "s4-loading", "#events .skeleton", 4, "A9.loading");
await capture("/events/", "s4-error", {
  route: (page) => page.route("**/api/v1/events*", (r) => r.abort("internetdisconnected")),
  after: async (page, vp) => vp === "phone" && assert(results, "A9.error", (await text(page)).includes("The calendar didn't load. Refresh to try again.") && (await has(page, "#refresh")), "error + Refresh"),
});

await capture("/partners/", "s5-default", {
  audit: true,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    await page.click('.type-cards button[data-type="clinician"]');
    const v = await page.locator("#type").inputValue();
    const rows = await many(page, ".partner-rows li", (l) => l.map((x) => x.innerText));
    assert(results, "A10.typecard+list", v === "clinician" && rows.length === 2 && rows.every((r) => !/@|Private Contact/.test(r)), { preselected: v, rows });
  },
});
await captureLoading("/partners/", "**/api/v1/partners*", "s5-list-loading", "#partner-list .skeleton.row", 4, "A10.loading");

await capture("/faq/", "s6-faq", {
  audit: true,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const visible = await many(page, ".faq-item:not([hidden]) button", (b) => b.map((x) => x.textContent));
    await page.click("#who-qualifies button");
    await page.click("#cost button");
    const open = await page.locator(".faq-item button[aria-expanded=true]").count();
    await shot(page, dir, "s6-one-open-390");
    assert(results, "A11.default", visible.length === 6 && !visible.includes("Is this a nonprofit?") && open === 1, { visible, openOnPhone: open });
  },
});

await capture("/contact/", "s9-default", {
  audit: true,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const tel = await one(page, '.notice a[href="tel:988"]', (a) => a.textContent);
    const before = await page.evaluate(() => !!(document.querySelector(".notice").compareDocumentPosition(document.querySelector("#contact-form")) & Node.DOCUMENT_POSITION_FOLLOWING));
    assert(results, "A12.crisis", tel === "988" && before, "988 notice above form");
  },
});

await capture("/sign-in/", "s11-signin", {
  audit: true,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    await page.waitForTimeout(1500);
    const t = await text(page);
    const pk = await one(page, "#passkey", (b) => !b.hidden);
    const apply = await one(page, 'main a[href="/apply/"]', (a) => a.textContent);
    await shot(page, dir, "s11-after-auth-config-390");
    assert(results, "A13", t.toLowerCase().includes("send code") && apply.includes("New here? Apply") && pk && t.includes("Sign-in isn't available right now."), { passkeyShown: pk, clerkUnsetMessage: t.includes("Sign-in isn't available right now.") });
  },
});
await capture("/privacy/", "privacy", { audit: true });

/* -------- forms through the UI (Turnstile test keys, real siteverify) -------- */
const waitToken = (page) => page.waitForFunction(() => document.querySelector("[name=cf-turnstile-response]")?.value, null, { timeout: 30000 });
const errOf = (page, sel) => one(page, sel, (e) => e.closest(".field").querySelector(".err")?.textContent ?? null);
{
  resetForms();
  const page = await newPage(browser, "phone");
  await page.goto(BASE + "/contact/", { waitUntil: "domcontentloaded" }); await settle(page);
  await page.fill("#name", "Dana Tester");
  await page.fill("#email", "not-an-email");
  await page.fill("#message", "Hello from the drive.");
  await waitToken(page);
  await page.click("button[type=submit]");
  await shot(page, dir, "s9-validation-390");
  const err = await errOf(page, "#email");
  assert(results, "A12.validation", err === "Enter an email address we can reply to.", err);
  await page.fill("#email", `dana${T}`);
  await page.route("**/api/v1/contact", async (r) => {
    await sleep(3000);
    await r.continue();
  });
  await page.click("button[type=submit]");
  await page.waitForTimeout(400);
  const btn = await one(page, "button[type=submit]", (b) => [b.textContent, b.disabled]);
  await shot(page, dir, "s9-submitting-390");
  await page.waitForSelector(".form-success", { timeout: 15000 });
  await shot(page, dir, "s9-success-390");
  const ok = await one(page, ".form-success", (e) => e.textContent);
  const row = d1(`SELECT name, topic, message FROM contact_messages WHERE email = 'dana${T}'`);
  assert(results, "A12.submit", btn[0] === "Sending…" && btn[1] === true && ok === "Thanks. We reply within 3 business days." && row.length === 1 && row[0].message === "Hello from the drive.", { btn, ok, row });
  await page.context().close();

  const p2 = await newPage(browser, "desktop");
  await p2.goto(BASE + "/contact/", { waitUntil: "domcontentloaded" }); await settle(p2);
  await p2.fill("#name", "Offline Olga");
  await p2.fill("#email", `olga${T}`);
  await p2.fill("#message", "Kept on failure");
  await waitToken(p2);
  await p2.route("**/api/v1/contact", (r) => r.abort("internetdisconnected"));
  await p2.click("button[type=submit]");
  await p2.waitForFunction(() => document.querySelector(".form-error").textContent.length > 0);
  await shot(p2, dir, "s9-network-error-1440");
  const kept = await p2.evaluate(() => [document.querySelector("#name").value, document.querySelector("#message").value, document.querySelector(".form-error").textContent]);
  assert(results, "A12.network", kept[0] === "Offline Olga" && kept[1] === "Kept on failure" && kept[2] === "Couldn't reach the club. Check your connection and try again.", kept);
  await p2.context().close();

  resetForms();
  for (let i = 0; i < 5; i++) await http("POST", "/api/v1/contact", { name: "Rate", email: `rate${i}${T}`, topic: "General", message: "rate", turnstileToken: TOKEN });
  const p3 = await newPage(browser, "phone");
  await p3.goto(BASE + "/contact/", { waitUntil: "domcontentloaded" }); await settle(p3);
  await p3.fill("#name", "Rate Six");
  await p3.fill("#email", `six${T}`);
  await p3.fill("#message", "sixth");
  await waitToken(p3);
  await p3.click("button[type=submit]");
  await p3.waitForFunction(() => document.querySelector(".form-error").textContent.length > 0);
  await shot(p3, dir, "s9-rate-limited-390");
  const rl = await one(p3, ".form-error", (e) => e.textContent);
  assert(results, "A12.ratelimited", rl === "Too many messages from this connection. Try again in an hour.", rl);
  await p3.context().close();
}
{
  resetForms();
  const page = await newPage(browser, "desktop");
  await page.goto(BASE + "/partners/", { waitUntil: "domcontentloaded" }); await settle(page);
  await page.click('.type-cards button[data-type="venue"]');
  await page.fill("#org", "Drive Cafe");
  await page.fill("#contactName", "Avi Drive");
  await page.fill("#email", "bad@");
  await waitToken(page);
  await page.click("#inquiry-form button[type=submit]");
  await shot(page, dir, "s5-validation-1440");
  const err = await errOf(page, "#email");
  await page.fill("#email", `avi${T}`);
  await page.fill("#message", "Happy to host a dinner.");
  await page.route("**/api/v1/partner-inquiries", async (r) => {
    await sleep(3000);
    await r.continue();
  });
  await page.click("#inquiry-form button[type=submit]");
  await page.waitForTimeout(400);
  const btn = await one(page, "#inquiry-form button[type=submit]", (b) => [b.textContent, b.disabled]);
  await shot(page, dir, "s5-submitting-1440");
  await page.waitForSelector(".form-success", { timeout: 15000 });
  await shot(page, dir, "s5-success-1440");
  const ok = await one(page, ".form-success", (e) => e.textContent);
  const row = d1(`SELECT org, type, status, message FROM partner_inquiries WHERE email = 'avi${T}'`);
  assert(results, "A10.submit", err === "Enter an email address we can reply to." && btn[0] === "Sending…" && ok === "Thank you. The partnerships team replies within 3 business days." && row[0]?.type === "venue" && row[0]?.status === "new", { err, btn, ok, row });
  await page.context().close();

  resetForms();
  for (let i = 0; i < 5; i++) await http("POST", "/api/v1/partner-inquiries", { org: "R", contactName: "R", email: `r${i}${T}`, type: "patron", turnstileToken: TOKEN });
  const p2 = await newPage(browser, "phone");
  await p2.goto(BASE + "/partners/", { waitUntil: "domcontentloaded" }); await settle(p2);
  await p2.fill("#org", "Six Org");
  await p2.fill("#contactName", "Six");
  await p2.fill("#email", `six${T}`);
  await p2.selectOption("#type", "mentor");
  await waitToken(p2);
  await p2.click("#inquiry-form button[type=submit]");
  await p2.waitForFunction(() => document.querySelector("#inquiry-form .form-error").textContent.length > 0);
  await shot(p2, dir, "s5-rate-limited-390");
  assert(results, "A10.ratelimited", (await one(p2, "#inquiry-form .form-error", (e) => e.textContent)) === "Too many messages from this connection. Try again in an hour.", "429 text");
  await p2.context().close();
  resetForms();

  const p3 = await newPage(browser, "phone");
  await p3.route("**/api/v1/partners*", (r) => r.abort("internetdisconnected"));
  await p3.goto(BASE + "/partners/", { waitUntil: "domcontentloaded" }); await settle(p3);
  await p3.fill("#org", "Still Works");
  await p3.fill("#contactName", "Still");
  await p3.fill("#email", `still${T}`);
  await p3.selectOption("#type", "employer");
  await waitToken(p3);
  await p3.click("#inquiry-form button[type=submit]");
  await p3.waitForSelector(".form-success", { timeout: 15000 });
  await shot(p3, dir, "s5-list-failed-form-works-390");
  const hid = await one(p3, "#current", (s) => s.hidden);
  const r3 = d1(`SELECT count(*) n FROM partner_inquiries WHERE email = 'still${T}'`)[0].n;
  assert(results, "A10.listfailed", hid && r3 === 1, { listHidden: hid, row: r3 });
  await p3.context().close();
}

/* -------- empty states (delete seeds) -------- */
d1(`DELETE FROM events WHERE id LIKE 'seed1-%'; DELETE FROM partners WHERE id LIKE 'seed1-%'`);
await sleep(31000); // public events/partners responses are edge-cacheable for ≤60 s; browser requests below bypass with a cache-busting route
const bust = (page) =>
  page.route(/\/api\/v1\/(events|partners)\?/, (r) => r.continue({ url: r.request().url() + `&ts=${Date.now()}` }));
await capture("/", "s1-no-events", {
  audit: true,
  route: bust,
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const t = await text(page);
    const ph = await one(page, "#partners", (s) => s.hidden);
    assert(results, "A3", t.includes("New dates are posted first to members. Follow @wellservednyc for announcements."), "empty copy");
    assert(results, "A5.none", ph, "no public partners → strip hidden");
  },
});
await capture("/events/", "s4-empty", {
  route: bust,
  after: async (page, vp) => vp === "phone" && assert(results, "A9.empty", (await text(page)).includes("No public events right now. Members see the full calendar."), "empty"),
});
await capture("/partners/", "s5-no-partners", {
  route: bust,
  after: async (page, vp) => vp === "phone" && assert(results, "A10.none", (await text(page)).includes("Our first partners are signing on now."), "none"),
});
d1(`INSERT INTO settings (key, value_json, updated_at) VALUES ('faq.structureAnswer', '"Well Served is organized as a club; the founders publish its structure here."', strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`);
await capture("/faq/", "s6-structure-set", {
  route: (page) => page.route("**/api/v1/public-config", (r) => r.continue({ url: `${BASE}/api/v1/public-config?ts=${Date.now()}` })),
  after: async (page, vp) => {
    if (vp !== "phone") return;
    const shown = await one(page, "#structure", (s) => !s.hidden);
    const ans = await one(page, "[data-structure]", (s) => s.textContent);
    assert(results, "A11.structure", shown && ans.startsWith("Well Served is organized"), { shown, ans });
  },
});
d1(`DELETE FROM settings WHERE key = 'faq.structureAnswer'`);

await browser.close();
save(dir, "a11y-axe.json", a11y);
save(dir, "target-sizes.json", targets);
const axeFail = Object.entries(a11y).filter(([, v]) => v.length);
const tgtFail = Object.entries(targets).filter(([, v]) => v.length);
assert(results, "G8.axe", axeFail.length === 0, axeFail);
assert(results, "G8.targets", tgtFail.length === 0, tgtFail);
save(dir, "results.json", results);
const failed = results.filter((r) => !r.pass);
log(`RESULT ${results.length - failed.length}/${results.length} pass`);
for (const f of failed) log(`FAIL ${f.id}: ${JSON.stringify(f.detail).slice(0, 400)}`);
console.log(dir);
