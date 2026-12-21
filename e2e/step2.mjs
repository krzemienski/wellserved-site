// Delivery step 2 drive: S10 + G3 on the live staging Worker; S7/S8/S13/S20 gated states; a11y.
import { writeFileSync } from "node:fs";
import { BASE, VIEWPORTS, assert, axe, d1, d1File, http, launch, makeLog, mintCardToken, newPage, one, runDir, save, shot, smallTargets } from "./lib.mjs";

const dir = runDir(2);
const log = makeLog(dir);
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PACE = 2100; // stay under 30 checks/min/IP (§4.8 #3)
log(`run dir ${dir}`);

/* ---------- G3 cohort: 100 real member rows ---------- */
const first = ["Avi", "Dana", "Noa", "Eli", "Maya", "Yoni", "Tal", "Lior", "Shira", "Omer"];
const last = ["Levi", "Cohen", "Mizrahi", "Peretz", "Biton", "Friedman", "Katz", "Shapiro", "Gold", "Weiss"];
const cohort = Array.from({ length: 100 }, (_, i) => {
  const n = i + 1;
  const group = n <= 40 ? "valid" : n <= 60 ? "suspended" : n <= 80 ? "replaced" : "tampered";
  return { n, id: `g3-u-${String(n).padStart(3, "0")}`, memberNo: 9000 + n, name: `${first[i % 10]} ${last[Math.floor(i / 10)]}`, group };
});
const now = new Date().toISOString();
const sql = [
  "DELETE FROM card_checks WHERE member_no BETWEEN 9001 AND 9100;",
  "DELETE FROM members WHERE user_id LIKE 'g3-u-%';",
  "DELETE FROM users WHERE id LIKE 'g3-u-%';",
  ...cohort.map(
    (c) =>
      `INSERT INTO users (id, clerk_user_id, email, full_name, roles, created_at, updated_at) VALUES ('${c.id}', 'test_${c.id}', 'g3${c.n}+clerk_test@example.com', '${c.name}', '["member"]', '${now}', '${now}');`,
  ),
  ...cohort.map(
    (c) =>
      `INSERT INTO members (user_id, member_no, since, card_status, card_version, suspended_reason) VALUES ('${c.id}', ${c.memberNo}, '2026-03-01T00:00:00.000Z', '${c.group === "suspended" ? "suspended" : "active"}', ${c.group === "replaced" ? 2 : 1}, ${c.group === "suspended" ? "'test cohort'" : "NULL"});`,
  ),
  "DELETE FROM rate_limits;",
].join("\n");
const sqlFile = `${dir}/seed-g3.sql`;
writeFileSync(sqlFile, sql);
d1File(sqlFile);
log(`seeded 100 G3 members: ${d1("SELECT count(*) n FROM members WHERE user_id LIKE 'g3-u-%'")[0].n} rows`);

const tamper = (t) => {
  const i = 10 + (t.charCodeAt(0) % 10);
  const ch = t[i] === "A" ? "B" : "A";
  return t.slice(0, i) + ch + t.slice(i + 1);
};
const tokens = cohort.map((c) => {
  const token = mintCardToken(c.memberNo, 1);
  return { ...c, token: c.group === "tampered" ? tamper(token) : token, expect: { valid: "valid", suspended: "suspended", replaced: "replaced", tampered: "invalid" }[c.group] };
});

/* ---------- G3: 100 checks, paced ---------- */
const g3 = [];
for (const t of tokens) {
  const r = await http("GET", `/api/v1/verify/${t.token}`);
  const body = r.json ?? {};
  const leaks = ["email", "phone", "fullName", "full_name"].filter((k) => k in body);
  const nameOk = t.expect !== "valid" || body.displayName === `${t.name.split(" ")[0]} ${t.name.split(" ")[1][0]}.`;
  const numberOk = t.expect !== "valid" || (body.memberNo === `WS-${t.memberNo}` && body.memberSince === 2026);
  const privateOk = t.expect === "valid" || !("displayName" in body);
  g3.push({ memberNo: t.memberNo, group: t.group, expect: t.expect, got: body.result, status: r.status, ok: r.status === 200 && body.result === t.expect && nameOk && numberOk && privateOk && !leaks.length });
  await sleep(PACE);
}
const mismatches = g3.filter((x) => !x.ok);
save(dir, "g3-results.json", { total: g3.length, mismatches: mismatches.length, byGroup: Object.fromEntries(["valid", "suspended", "replaced", "tampered"].map((g) => [g, g3.filter((x) => x.group === g && x.ok).length + "/" + g3.filter((x) => x.group === g).length])), rows: g3 });
assert(results, "G3", g3.length === 100 && mismatches.length === 0, { mismatches: mismatches.slice(0, 5) });
log(`G3: ${100 - mismatches.length}/100 match`);

// V8: counts only
const checks = d1("SELECT count(*) n, sum(count) total FROM card_checks WHERE member_no BETWEEN 9001 AND 9100")[0];
const cols = d1("SELECT name FROM pragma_table_info('card_checks')").map((r) => r.name);
assert(results, "V8", checks.total >= 80 && cols.join(",") === "member_no,day,count", { checks, cols });

/* ---------- S10 states (UI) ---------- */
const browser = await launch();
const a11y = {};
const targets = {};
const byGroup = (g) => tokens.find((t) => t.group === g);
async function s10(name, token, opts = {}) {
  for (const vp of Object.keys(VIEWPORTS)) {
    if (opts.phoneOnly && vp !== "phone") continue;
    const ctx = await browser.newContext({ viewport: VIEWPORTS[vp], reducedMotion: "reduce", permissions: opts.permissions ?? [] });
    const page = await ctx.newPage();
    if (opts.route) await opts.route(page);
    await page.goto(`${BASE}/v/${token}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !document.querySelector("#result [aria-busy=true]"), null, { timeout: 15000 });
    if (opts.act) await opts.act(page);
    await shot(page, dir, `s10-${name}-${VIEWPORTS[vp].width}`);
    const t = await one(page, "main", (m) => m.innerText);
    if (vp === "phone") {
      a11y[`s10-${name}`] = await axe(page);
      targets[`s10-${name}`] = await smallTargets(page);
      if (opts.check) assert(results, opts.id, opts.check(t), t.replace(/\n+/g, " | "));
    }
    await ctx.close();
    await sleep(PACE);
  }
}
d1("DELETE FROM rate_limits");
const v = byGroup("valid");
await s10("valid", v.token, { id: "V1", check: (t) => t.includes("Valid member") && t.includes(`${v.name.split(" ")[0]} ${v.name.split(" ")[1][0]}.`) && t.includes("Member since 2026") && t.includes(`WS-${v.memberNo}`) && /Checked \d/.test(t) && /member verification/i.test(t) });
await s10("suspended", byGroup("suspended").token, { id: "V2", check: (t) => t.includes("Not valid") && t.includes("This card is suspended. Ask the member to contact the club.") && !t.includes("Member since") });
await s10("replaced", byGroup("replaced").token, { id: "V3", check: (t) => t.includes("Not valid") && t.includes("This card has been replaced.") && !t.includes("Member since") });
await s10("invalid", byGroup("tampered").token, { id: "V4", check: (t) => t.includes("Not valid") && !t.includes("suspended") && !t.includes("replaced") && !t.includes("Member since") });
await s10("network-error", v.token, { phoneOnly: true, id: "V6", route: (p) => p.route("**/api/v1/verify/**", (r) => r.abort("internetdisconnected")), check: (t) => t.includes("Couldn't check right now. Ask to see the member's photo ID.") });
await s10("camera-denied", v.token, {
  phoneOnly: true,
  id: "V7",
  act: async (page) => {
    const native = await page.evaluate(() => "BarcodeDetector" in window);
    log(`BarcodeDetector native in system Chrome: ${native}`);
    await page.click("#again");
    await page.waitForFunction(() => /camera app/i.test(document.querySelector("#result").innerText), null, { timeout: 10000 });
  },
  check: (t) => t.includes("Camera access is off. Open your phone's camera app and point it at the card's QR code.") || t.includes("Open your phone's camera app and point it at the card's QR code."),
});

// V5 rate limit: 30 quick API checks then the page → 429 text
d1("DELETE FROM rate_limits");
const burst = [];
for (let i = 0; i < 30; i++) burst.push((await http("GET", `/api/v1/verify/${v.token}`)).status);
const p429 = await newPage(browser, "phone");
await p429.goto(`${BASE}/v/${v.token}`, { waitUntil: "domcontentloaded" });
await p429.waitForFunction(() => document.querySelector("#result").innerText.length > 10 && !document.querySelector("#result [aria-busy=true]"), null, { timeout: 15000 });
await shot(p429, dir, "s10-rate-limited-390");
const t429 = await one(p429, "main", (m) => m.innerText);
const api429 = await http("GET", `/api/v1/verify/${v.token}`);
assert(results, "V5", burst.every((s) => s === 200) && t429.includes("Too many checks. Wait a minute.") && api429.status === 429 && Number(api429.headers["retry-after"]) > 0, { burst: burst.length, api: [api429.status, api429.headers["retry-after"], api429.json] });
await p429.context().close();
d1("DELETE FROM rate_limits");

/* ---------- gated pages (Clerk unset) ---------- */
async function gated(path, name, id, expect) {
  for (const vp of Object.keys(VIEWPORTS)) {
    const page = await newPage(browser, vp);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
    await page.waitForFunction((x) => document.body.innerText.includes(x), expect, { timeout: 20000 }).catch(() => {});
    await shot(page, dir, `${name}-${VIEWPORTS[vp].width}`);
    const t = await one(page, "body", (b) => b.innerText);
    if (vp === "phone") {
      a11y[name] = await axe(page);
      targets[name] = await smallTargets(page);
      assert(results, id, t.includes(expect) && !errors.length, { expect, errors });
    }
    await page.context().close();
  }
}
await gated("/apply/", "s7-account", "P1.S7", "Sign-in isn't available right now.");
await gated("/status/", "s8-status", "P1.S8", "Sign-in isn't available right now.");
await gated("/app/card", "spa-s13", "P1.S13", "Sign-in isn't available right now.");
await gated("/admin/applications", "spa-s20", "P1.S20", "Sign-in isn't available right now.");
const apis = [];
for (const [m, p] of [["GET", "/api/v1/applications/me"], ["PUT", "/api/v1/applications/me"], ["POST", "/api/v1/applications/me/submit"], ["GET", "/api/v1/me/card"], ["POST", "/api/v1/me/card/reissue"], ["GET", "/api/v1/admin/applications"], ["POST", "/api/v1/admin/applications/x/decision"]])
  apis.push([m, p, (await http(m, p, m === "GET" ? undefined : {})).status]);
assert(results, "P1.api401", apis.every(([, , s]) => s === 401), apis);

await browser.close();
save(dir, "a11y-axe.json", a11y);
save(dir, "target-sizes.json", targets);
assert(results, "G8.axe", Object.values(a11y).every((x) => !x.length), Object.entries(a11y).filter(([, x]) => x.length));
assert(results, "G8.targets", Object.values(targets).every((x) => !x.length), Object.entries(targets).filter(([, x]) => x.length));
save(dir, "results.json", results);
const failed = results.filter((r) => !r.pass);
log(`RESULT ${results.length - failed.length}/${results.length} pass`);
for (const f of failed) log(`FAIL ${f.id}: ${JSON.stringify(f.detail).slice(0, 500)}`);
