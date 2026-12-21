// Shared drive helpers: real staging URL, real D1 (wrangler --remote), system Chrome via Playwright.
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const BASE = process.env.BASE_URL ?? "https://wellserved-staging.krzemienski.workers.dev";
export const SESSION = "d29ad1e0-38b5-4527-958a-c6576cc373d0";
export const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };

export function runDir(step) {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = join(".claude/evidence", SESSION, `build-step-${step}`, `run-${ts}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function makeLog(dir) {
  const file = join(dir, "drive-log.md");
  writeFileSync(file, `# Drive log — ${new Date().toISOString()} — ${BASE}\n\n`);
  return (line) => {
    const l = `- ${new Date().toISOString().slice(11, 19)} ${line}\n`;
    appendFileSync(file, l);
    process.stdout.write(l);
  };
}

export function d1(sql) {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "wellserved-staging", "--env", "staging", "--remote", "--json", "--command", sql], {
    encoding: "utf8",
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const parsed = JSON.parse(out);
  return parsed[0]?.results ?? [];
}

export function d1File(file) {
  execFileSync("npx", ["wrangler", "d1", "execute", "wellserved-staging", "--env", "staging", "--remote", "--file", file], {
    encoding: "utf8",
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export async function launch() {
  return chromium.launch({ channel: "chrome", headless: true });
}

export async function newPage(browser, vp = "phone") {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[vp], deviceScaleFactor: 1, reducedMotion: "reduce" });
  return ctx.newPage();
}

export async function shot(page, dir, name) {
  const file = join(dir, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  const size = statSync(file).size;
  if (size < 4000) throw new Error(`screenshot too small: ${file} ${size}B`);
  return file;
}

/** axe-core: returns serious/critical violations only. */
export async function axe(page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 5) }));
}

/** Every visible interactive element's box; returns those smaller than min×min CSS px. */
export async function smallTargets(page, min = 24) {
  return page.evaluate((min) => {
    const sel = "a[href], button, input:not([type=hidden]), select, textarea, [role=button], summary, [tabindex]:not([tabindex='-1'])";
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.closest("[hidden]")) continue;
      if (el.classList.contains("skip") && r.left < 0) continue; // off-screen skip link (shown on focus at 44px)
      if (r.width < min || r.height < min)
        out.push({ tag: el.tagName.toLowerCase(), text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) });
    }
    return out;
  }, min);
}

export async function http(method, path, body, headers = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: Object.fromEntries(res.headers), json, text };
}

export function save(dir, name, data) {
  const file = join(dir, name);
  writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data, null, 2));
  return file;
}

export function assert(results, id, pass, detail) {
  results.push({ id, pass: !!pass, detail });
  return pass;
}

/** Run fn on the first element matching sel / on all matches (locator-based). */
export const one = (page, sel, fn) => page.locator(sel).first().evaluate(fn);
export const many = (page, sel, fn) => page.locator(sel).evaluateAll(fn);
export const has = async (page, sel) => (await page.locator(sel).count()) > 0;

/** Card tokens minted with the deployed CARD_TOKEN_SECRET (read from gitignored .dev.vars.staging, never printed). */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
export function cardSecret() {
  const line = readFileSync(".dev.vars.staging", "utf8").split("\n").find((l) => l.startsWith("CARD_TOKEN_SECRET="));
  if (!line) throw new Error("CARD_TOKEN_SECRET missing from .dev.vars.staging");
  return line.slice("CARD_TOKEN_SECRET=".length);
}
export function mintCardToken(memberNo, version, secret = cardSecret()) {
  const head = Buffer.alloc(6);
  head.writeUInt32BE(memberNo, 0);
  head.writeUInt16BE(version, 4);
  const mac = createHmac("sha256", secret).update(head).digest().subarray(0, 12);
  return Buffer.concat([head, mac]).toString("base64url");
}
