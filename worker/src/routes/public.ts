import { Hono } from "hono";
import type { AppEnv, Ctx } from "../env";
import { hasSessionHint, homeFor, loadUser, primaryRole } from "../auth";
import { Check, E164, readJson } from "../lib/http";
import { all, nowIso, one, run, ulid } from "../lib/db";
import { loadSettings } from "../lib/settings";
import { PUBLIC_FORM_LIMIT_MESSAGE, rateLimit, verifyTurnstile } from "../lib/guards";
import { sendEmail } from "../lib/email";
import { publicEvent, type EventRow } from "./events-shared";

export const publicRoutes = new Hono<AppEnv>();

publicRoutes.get("/session", async (c) => {
  c.header("Cache-Control", "no-store");
  const user = await loadUser(c);
  if (!user) return c.json({ signedIn: false, role: null });
  return c.json({ signedIn: true, role: primaryRole(user.roles), roles: user.roles, home: homeFor(user.roles) });
});

publicRoutes.get("/public-config", async (c) => {
  const s = await loadSettings(c.env.DB);
  c.header("Cache-Control", "public, max-age=60");
  return c.json({
    eligibilityMode: s["eligibility.mode"],
    duesEnabled: c.env.DUES_ENABLED === true,
    faqStructureAnswer: s["faq.structureAnswer"],
    walletEnabled: c.env.WALLET_ENABLED === true,
    careEnabled: s["care.enabled"],
    turnstileSiteKey: c.env.TURNSTILE_SITE_KEY,
  });
});

/** Clerk publishable key for the browser (public by design); kept off /public-config, whose shape §3.4 fixes. */
publicRoutes.get("/auth-config", (c) => {
  c.header("Cache-Control", "public, max-age=300");
  return c.json({ clerkPublishableKey: c.env.CLERK_PUBLISHABLE_KEY ?? null });
});

publicRoutes.get("/partners", async (c) => {
  if (c.req.query("scope") !== "public") return c.json({ error: { code: "bad_scope", message: "Use scope=public." } }, 400);
  const rows = await all<{ id: string; name: string; type: string; category: string | null; neighborhood: string | null; logo_r2_key: string | null }>(
    c.env.DB,
    "SELECT id, name, type, category, neighborhood, logo_r2_key FROM partners WHERE is_public = 1 ORDER BY created_at LIMIT 100",
  );
  c.header("Cache-Control", "public, max-age=60");
  return c.json({
    partners: rows.map((p) => ({
      id: p.id,
      name: p.name,
      type: p.type,
      category: p.category,
      neighborhood: p.neighborhood,
      logoUrl: p.logo_r2_key ? `/media/partners/${p.id}` : null,
    })),
  });
});

export const EVENT_CATEGORIES = ["dinners", "career", "remembrance", "community"] as const;

/** Public slice of GET /api/v1/events; the member slice lives in routes/events.ts. */
export async function listPublicEvents(c: Ctx) {
  const category = c.req.query("category");
  const limit = Math.min(Number(c.req.query("limit") ?? 50) || 50, 100);
  const binds: unknown[] = [nowIso()];
  let where = "status = 'published' AND visibility = 'public' AND starts_at >= ?";
  if (category && (EVENT_CATEGORIES as readonly string[]).includes(category)) {
    where += " AND category = ?";
    binds.push(category);
  }
  const rows = await all<EventRow>(c.env.DB, `SELECT * FROM events WHERE ${where} ORDER BY starts_at LIMIT ?`, ...binds, limit);
  c.header("Cache-Control", "public, max-age=30");
  return c.json({ events: rows.map((e) => publicEvent(e, c.env.EVENTS_TIMEZONE)) });
}

const CONTACT_TOPICS = ["General", "Press", "Membership", "Partnerships", "Other"] as const;

publicRoutes.post("/contact", async (c) => {
  const body = await readJson(c);
  const v = new Check(body);
  const name = v.str("name", { required: true, max: 120, message: "Tell us your name." });
  const email = v.email("email");
  const topic = v.oneOf("topic", CONTACT_TOPICS);
  const message = v.str("message", { required: true, max: 2000, message: "Write a message." });
  v.done();
  await verifyTurnstile(c, body.turnstileToken);
  await rateLimit(c, "contact", c.env.RATE_PUBLIC_FORMS_PER_HOUR, 3600, PUBLIC_FORM_LIMIT_MESSAGE);
  const id = ulid();
  await run(
    c.env.DB,
    "INSERT INTO contact_messages (id, name, email, topic, message, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    id,
    name,
    email,
    topic,
    message,
    nowIso(),
  );
  const s = await loadSettings(c.env.DB);
  const inbox = topic === "Partnerships" ? s["inbox.partnerships"] : s["inbox.membership"];
  c.executionCtx.waitUntil(
    sendEmail(c.env, { template: "staff_new_contact", entityId: id, to: inbox, data: { topic: topic!, name: name!, email: email!, message: message! } }),
  );
  return c.json({ ok: true, id, replyBusinessDays: s["sla.replyBusinessDays"] }, 201);
});

const PARTNER_TYPES = ["venue", "employer", "clinician", "patron", "mentor"] as const;

publicRoutes.post("/partner-inquiries", async (c) => {
  const body = await readJson(c);
  const v = new Check(body);
  const org = v.str("org", { required: true, max: 120, message: "Enter your organization's name." });
  const contactName = v.str("contactName", { required: true, max: 120, message: "Enter a contact name." });
  const email = v.email("email");
  const phone = v.str("phone", { max: 16, pattern: E164, message: "Use international format, for example +12125550123." });
  const type = v.oneOf("type", PARTNER_TYPES);
  const message = v.str("message", { max: 1000 });
  v.done();
  await verifyTurnstile(c, body.turnstileToken);
  await rateLimit(c, "partner-inquiries", c.env.RATE_PUBLIC_FORMS_PER_HOUR, 3600, PUBLIC_FORM_LIMIT_MESSAGE);
  const id = ulid();
  await run(
    c.env.DB,
    "INSERT INTO partner_inquiries (id, org, contact_name, email, phone, type, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)",
    id,
    org,
    contactName,
    email,
    phone,
    type,
    message,
    nowIso(),
  );
  const s = await loadSettings(c.env.DB);
  c.executionCtx.waitUntil(
    sendEmail(c.env, {
      template: "staff_new_inquiry",
      entityId: id,
      to: s["inbox.partnerships"],
      data: { org: org!, type: type!, url: `https://${c.env.SITE_DOMAIN}/admin/partners?tab=inquiries` },
    }),
  );
  return c.json({ ok: true, id, replyBusinessDays: s["sla.replyBusinessDays"] }, 201);
});

publicRoutes.post("/waitlist", async (c) => {
  const body = await readJson(c);
  const user = await (async () => {
    try {
      return hasSessionHint(c) ? await loadUser(c) : null;
    } catch {
      return null;
    }
  })();
  const v = new Check(body);
  const email = user ? user.row.email : v.email("email");
  const city = v.str("city", { max: 80 });
  const reason = v.oneOf("reason", ["outside_region", "ineligible"] as const);
  v.done();
  await verifyTurnstile(c, body.turnstileToken);
  await rateLimit(c, "waitlist", c.env.RATE_PUBLIC_FORMS_PER_HOUR, 3600, PUBLIC_FORM_LIMIT_MESSAGE);
  const now = nowIso();
  const existing = await one<{ id: string }>(c.env.DB, "SELECT id FROM waitlist WHERE email = ?", email);
  const id = existing?.id ?? ulid();
  await run(
    c.env.DB,
    `INSERT INTO waitlist (id, email, city, reason, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET city = excluded.city, reason = excluded.reason`,
    id,
    email,
    city,
    reason,
    now,
  );
  if (user) {
    await run(
      c.env.DB,
      "UPDATE applications SET status = 'waitlisted', updated_at = ? WHERE user_id = ? AND status = 'draft'",
      now,
      user.row.id,
    );
  }
  c.executionCtx.waitUntil(
    sendEmail(c.env, { template: "waitlist_joined", entityId: id, to: email!, recipientUserId: user?.row.id, data: { city } }),
  );
  return c.json({ ok: true }, existing ? 200 : 201);
});

