import { Hono } from "hono";
import type { AppEnv, Ctx, UserRow } from "../env";
import { requireRoles, requireUser } from "../auth";
import { ApiError, Check, E164, conflict, notFound, readJson, requireConfigured } from "../lib/http";
import { all, daysAheadIso, nowIso, one, parseJson, stmt, ulid } from "../lib/db";
import { loadSettings } from "../lib/settings";
import { sendEmail } from "../lib/email";
import { bucket } from "../lib/files";
import { audit } from "../lib/audit";
import { encodeCardToken, formatMemberNo } from "../lib/card-token";

export type MemberRow = { user_id: string; member_no: number; since: string; card_status: "active" | "suspended"; card_version: number; suspended_reason: string | null };

export const memberRoutes = new Hono<AppEnv>();
memberRoutes.use("/me/*", requireRoles("member"));
memberRoutes.use("/me", requireRoles("member"));

export async function cardView(c: Ctx, userId: string) {
  requireConfigured(c.env, "card");
  const row = await one<MemberRow & { full_name: string | null; preferred_name: string | null }>(
    c.env.DB,
    "SELECT m.*, u.full_name, u.preferred_name FROM members m JOIN users u ON u.id = m.user_id WHERE m.user_id = ?",
    userId,
  );
  if (!row) throw notFound("Member card");
  const token = await encodeCardToken(row.member_no, row.card_version, c.env.CARD_TOKEN_SECRET!);
  const active = row.card_status === "active";
  return {
    memberNo: formatMemberNo(row.member_no, c.env.CARD_NUMBER_PREFIX, c.env.CARD_NUMBER_PADDING),
    name: row.full_name ?? row.preferred_name ?? "",
    since: Number(row.since.slice(0, 4)),
    status: row.card_status,
    // The QR (and its token) is withheld while suspended (§2.13).
    qrUrl: active ? `https://${c.env.SITE_DOMAIN}/v/${token}` : null,
    qrSizePx: c.env.CARD_QR_SIZE_PX,
    walletEnabled: c.env.WALLET_ENABLED === true,
  };
}

memberRoutes.get("/me/card", async (c) => {
  const { row } = await requireUser(c);
  c.header("Cache-Control", "no-store");
  return c.json(await cardView(c, row.id));
});

/** "Report lost card": bump card_version so the old QR stops verifying immediately (§2.13, §3.7). */
memberRoutes.post("/me/card/reissue", async (c) => {
  const { row } = await requireUser(c);
  const now = nowIso();
  const res = await c.env.DB.batch([
    stmt(c.env.DB, "UPDATE members SET card_version = card_version + 1 WHERE user_id = ?", row.id),
    stmt(c.env.DB, "INSERT INTO card_events (id, user_id, kind, reason, actor_id, created_at) VALUES (?, ?, 'reissued', 'reported lost by member', ?, ?)", ulid(), row.id, row.id, now),
    audit(c, { actorId: row.id, action: "card_reissued", entity: "member", entityId: row.id, detail: { by: "member" } }),
  ]);
  if (!res[0].meta.changes) throw notFound("Member card");
  return c.json(await cardView(c, row.id));
});

/* ---------- step 3: profile, notifications, export, deletion, announcements ---------- */

export type Notify = { events: boolean; reminders: boolean; jobs: boolean; news: boolean };
const NOTIFY_KEYS = ["events", "reminders", "jobs", "news"] as const;

function profile(u: UserRow) {
  return {
    email: u.email,
    fullName: u.full_name,
    preferredName: u.preferred_name,
    phone: u.phone,
    zip: u.zip,
    instagram: u.instagram,
    dietary: u.dietary,
    notify: parseJson<Notify>(u.notify_json, { events: true, reminders: true, jobs: true, news: true }),
    deletionScheduledAt: u.deletion_scheduled_at,
    roles: parseJson<string[]>(u.roles, []),
  };
}

memberRoutes.get("/me", async (c) => {
  const { row } = await requireUser(c);
  const [s, latest] = await Promise.all([
    loadSettings(c.env.DB),
    one<{ id: string; status: string; requested_at: string; expires_at: string | null }>(
      c.env.DB,
      "SELECT id, status, requested_at, expires_at FROM exports WHERE user_id = ? ORDER BY requested_at DESC LIMIT 1",
      row.id,
    ),
  ]);
  c.header("Cache-Control", "no-store");
  return c.json({
    ...profile(row),
    careEnabled: s["care.enabled"],
    latestExport: latest ? { id: latest.id, status: latest.status, requestedAt: latest.requested_at, expiresAt: latest.expires_at } : null,
  });
});

memberRoutes.patch("/me", async (c) => {
  const { row } = await requireUser(c);
  const body = await readJson(c);
  const v = new Check(body);
  const preferred = "preferredName" in body ? v.str("preferredName", { max: 60 }) : row.preferred_name;
  const phone = "phone" in body ? v.str("phone", { max: 16, pattern: E164, message: "Use international format, for example +12125550123." }) : row.phone;
  const zip = "zip" in body ? v.str("zip", { required: true, pattern: /^\d{5}$/, message: "Enter a 5-digit ZIP code." }) : row.zip;
  const dietary = "dietary" in body ? v.str("dietary", { max: 120 }) : row.dietary;
  const instagram = "instagram" in body ? v.str("instagram", { max: 31, pattern: /^@?[A-Za-z0-9._]{1,30}$/, message: "Enter an Instagram handle like @name." }) : row.instagram;
  v.done();
  await stmt(
    c.env.DB,
    "UPDATE users SET preferred_name = ?, phone = ?, zip = ?, dietary = ?, instagram = ?, updated_at = ? WHERE id = ?",
    preferred,
    phone,
    zip,
    dietary,
    instagram,
    nowIso(),
    row.id,
  ).run();
  const fresh = (await one<UserRow>(c.env.DB, "SELECT * FROM users WHERE id = ?", row.id))!;
  return c.json(profile(fresh));
});

memberRoutes.patch("/me/notifications", async (c) => {
  const { row } = await requireUser(c);
  const body = await readJson(c);
  const current = parseJson<Notify>(row.notify_json, { events: true, reminders: true, jobs: true, news: true });
  const v = new Check(body);
  for (const k of NOTIFY_KEYS) {
    if (!(k in body)) continue;
    if (typeof body[k] !== "boolean") v.fail(k, "Use true or false.");
    else current[k] = body[k] as boolean;
  }
  v.done();
  await stmt(c.env.DB, "UPDATE users SET notify_json = ?, updated_at = ? WHERE id = ?", JSON.stringify(current), nowIso(), row.id).run();
  return c.json({ notify: current });
});

memberRoutes.post("/me/export", async (c) => {
  const { row } = await requireUser(c);
  const pending = await one<{ id: string }>(c.env.DB, "SELECT id FROM exports WHERE user_id = ? AND status = 'pending'", row.id);
  if (pending) return c.json({ id: pending.id, status: "pending" }, 202);
  const id = ulid();
  await c.env.DB.batch([
    stmt(c.env.DB, "INSERT INTO exports (id, user_id, status, requested_at) VALUES (?, ?, 'pending', ?)", id, row.id, nowIso()),
    audit(c, { actorId: row.id, action: "export_requested", entity: "export", entityId: id }),
  ]);
  return c.json({ id, status: "pending" }, 202);
});

memberRoutes.get("/me/export/:id", async (c) => {
  const { row } = await requireUser(c);
  const ex = await one<{ id: string; status: string; r2_key: string | null; expires_at: string | null }>(
    c.env.DB,
    "SELECT * FROM exports WHERE id = ? AND user_id = ?",
    c.req.param("id"),
    row.id,
  );
  if (!ex || ex.status !== "ready" || !ex.r2_key) throw notFound("Export");
  if (ex.expires_at && ex.expires_at < nowIso()) throw new ApiError(410, "expired", "This link has expired. Request a new export from your profile.");
  const obj = await bucket(c.env).get(ex.r2_key);
  if (!obj) throw notFound("Export file");
  return new Response(obj.body, {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="wellserved-export-${ex.id}.zip"`, "Cache-Control": "no-store" },
  });
});

memberRoutes.post("/me/deletion", async (c) => {
  const { row } = await requireUser(c);
  const v = new Check(await readJson(c));
  const confirm = v.str("confirm", { required: true, message: "Type DELETE to confirm." });
  if (confirm && confirm !== "DELETE") v.fail("confirm", "Type DELETE to confirm.");
  v.done();
  if (row.deletion_scheduled_at) throw conflict("already_scheduled", "Deletion is already scheduled.");
  const s = await loadSettings(c.env.DB);
  const when = daysAheadIso(s["account.deletionGraceDays"]);
  await c.env.DB.batch([
    stmt(c.env.DB, "UPDATE users SET deletion_scheduled_at = ?, updated_at = ? WHERE id = ?", when, nowIso(), row.id),
    audit(c, { actorId: row.id, action: "deletion_scheduled", entity: "user", entityId: row.id, detail: { at: when } }),
  ]);
  const date = new Intl.DateTimeFormat("en-US", { timeZone: c.env.EVENTS_TIMEZONE, dateStyle: "long" }).format(new Date(when));
  c.executionCtx.waitUntil(
    sendEmail(c.env, { template: "account_deletion_scheduled", entityId: `${row.id}:${when}`, to: row.email, recipientUserId: row.id, data: { date, url: `https://${c.env.SITE_DOMAIN}/app/profile` } }),
  );
  return c.json({ deletionScheduledAt: when });
});

memberRoutes.delete("/me/deletion", async (c) => {
  const { row } = await requireUser(c);
  await c.env.DB.batch([
    stmt(c.env.DB, "UPDATE users SET deletion_scheduled_at = NULL, updated_at = ? WHERE id = ?", nowIso(), row.id),
    audit(c, { actorId: row.id, action: "deletion_cancelled", entity: "user", entityId: row.id }),
  ]);
  return c.json({ deletionScheduledAt: null });
});

memberRoutes.get("/announcements", requireRoles("member"), async (c) => {
  const limit = Math.min(Number(c.req.query("limit") ?? 3) || 3, 20);
  const rows = await all<{ id: string; title: string; body_md: string; published_at: string }>(
    c.env.DB,
    "SELECT id, title, body_md, published_at FROM announcements ORDER BY published_at DESC LIMIT ?",
    limit,
  );
  return c.json({ announcements: rows.map((a) => ({ id: a.id, title: a.title, bodyMd: a.body_md, publishedAt: a.published_at })) });
});
