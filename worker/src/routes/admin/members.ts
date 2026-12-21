import { Hono } from "hono";
import type { AppEnv, Ctx, Role } from "../../env";
import { ALL_ROLES } from "../../env";
import { parseRoles, requireRoles, requireUser } from "../../auth";
import { ApiError, Check, conflict, notFound, readJson } from "../../lib/http";
import { all, nowIso, one, parseJson, stmt, ulid } from "../../lib/db";
import { describeSettings, loadSettings, saveSetting, validateSetting, type SettingKey } from "../../lib/settings";
import { audit, writeAudit } from "../../lib/audit";
import { sendPaced } from "../../lib/email";
import { formatMemberNo } from "../../lib/card-token";

/** S21 — admin only (§2.21, §3.4). */
export const adminMembers = new Hono<AppEnv>();
adminMembers.use("*", requireRoles("admin"));

type Row = {
  id: string;
  email: string;
  full_name: string | null;
  preferred_name: string | null;
  roles: string;
  deletion_scheduled_at: string | null;
  member_no: number | null;
  since: string | null;
  card_status: string | null;
  last_event: string | null;
  mentor_matched: number;
};

const LIST_SQL = `SELECT u.id, u.email, u.full_name, u.preferred_name, u.roles, u.deletion_scheduled_at, m.member_no, m.since, m.card_status,
  (SELECT e.title || ' · ' || substr(e.starts_at, 1, 10) FROM rsvps r JOIN events e ON e.id = r.event_id
     WHERE r.user_id = u.id AND r.checked_in_at IS NOT NULL ORDER BY e.starts_at DESC LIMIT 1) AS last_event,
  EXISTS (SELECT 1 FROM mentorship_matches mm WHERE mm.user_id = u.id AND mm.ended_at IS NULL) AS mentor_matched
  FROM users u LEFT JOIN members m ON m.user_id = u.id`;

adminMembers.get("/members", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  const digits = q.replace(/^ws-?/i, "").replace(/^0+/, "");
  const like = `%${q.toLowerCase()}%`;
  const rows = await all<Row>(
    c.env.DB,
    `${LIST_SQL} WHERE (m.member_no IS NOT NULL OR EXISTS (SELECT 1 FROM json_each(u.roles) WHERE value != 'applicant'))
     AND (? = '' OR lower(u.email) LIKE ? OR lower(COALESCE(u.full_name, '')) LIKE ? OR lower(COALESCE(u.preferred_name, '')) LIKE ? OR CAST(m.member_no AS TEXT) = ?)
     ORDER BY m.member_no IS NULL, m.member_no LIMIT 200`,
    q,
    like,
    like,
    like,
    digits,
  );
  return c.json({
    members: rows.map((r) => ({
      id: r.id,
      memberNo: r.member_no ? formatMemberNo(r.member_no, c.env.CARD_NUMBER_PREFIX, c.env.CARD_NUMBER_PADDING) : null,
      name: r.full_name ?? r.preferred_name ?? r.email,
      email: r.email,
      since: r.since ? r.since.slice(0, 4) : null,
      status: r.card_status,
      roles: parseRoles(r.roles),
      lastEvent: r.last_event,
      mentorMatched: !!r.mentor_matched,
      deletionScheduledAt: r.deletion_scheduled_at,
    })),
  });
});

adminMembers.get("/members/:id", async (c) => {
  const id = c.req.param("id");
  const u = await one<Row & { phone: string | null; zip: string | null; instagram: string | null; dietary: string | null; suspended_reason: string | null; card_version: number | null }>(
    c.env.DB,
    `SELECT u.*, m.member_no, m.since, m.card_status, m.card_version, m.suspended_reason FROM users u LEFT JOIN members m ON m.user_id = u.id WHERE u.id = ?`,
    id,
  );
  if (!u) throw notFound("Member");
  const [history, rsvps] = await Promise.all([
    all<{ kind: string; reason: string | null; created_at: string; actor: string | null }>(
      c.env.DB,
      "SELECT ce.kind, ce.reason, ce.created_at, a.full_name AS actor FROM card_events ce LEFT JOIN users a ON a.id = ce.actor_id WHERE ce.user_id = ? ORDER BY ce.created_at DESC",
      id,
    ),
    all<{ title: string; starts_at: string; status: string; guests: number; checked_in_at: string | null }>(
      c.env.DB,
      "SELECT e.title, e.starts_at, r.status, r.guests, r.checked_in_at FROM rsvps r JOIN events e ON e.id = r.event_id WHERE r.user_id = ? ORDER BY e.starts_at DESC LIMIT 50",
      id,
    ),
  ]);
  const actor = await requireUser(c);
  await writeAudit(c, { actorId: actor.row.id, action: "member_viewed", entity: "member", entityId: id });
  return c.json({
    member: {
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      preferredName: u.preferred_name,
      phone: u.phone,
      zip: u.zip,
      instagram: u.instagram,
      dietary: u.dietary,
      roles: parseRoles(u.roles),
      memberNo: u.member_no ? formatMemberNo(u.member_no, c.env.CARD_NUMBER_PREFIX, c.env.CARD_NUMBER_PADDING) : null,
      since: u.since,
      cardStatus: u.card_status,
      cardVersion: u.card_version,
      suspendedReason: u.suspended_reason,
      deletionScheduledAt: u.deletion_scheduled_at,
    },
    cardHistory: history.map((h) => ({ kind: h.kind, reason: h.reason, at: h.created_at, by: h.actor })),
    rsvps: rsvps.map((r) => ({ title: r.title, startsAt: r.starts_at, status: r.status, guests: r.guests, checkedInAt: r.checked_in_at })),
  });
});

async function cardAction(c: Ctx, kind: "suspended" | "reinstated" | "reissued") {
  const actor = await requireUser(c);
  const id = c.req.param("id");
  const body = kind === "suspended" ? await readJson(c) : {};
  const v = new Check(body);
  const reason = kind === "suspended" ? v.str("reason", { required: true, max: 200, message: "Give a reason (up to 200 characters)." }) : null;
  v.done();
  const m = await one<{ card_status: string }>(c.env.DB, "SELECT card_status FROM members WHERE user_id = ?", id);
  if (!m) throw notFound("Member card");
  if (kind === "suspended" && m.card_status === "suspended") throw conflict("already_suspended", "This card is already suspended.");
  if (kind === "reinstated" && m.card_status === "active") throw conflict("already_active", "This card is already active.");
  const update = {
    suspended: stmt(c.env.DB, "UPDATE members SET card_status = 'suspended', suspended_reason = ? WHERE user_id = ?", reason, id),
    reinstated: stmt(c.env.DB, "UPDATE members SET card_status = 'active', suspended_reason = NULL WHERE user_id = ?", id),
    reissued: stmt(c.env.DB, "UPDATE members SET card_version = card_version + 1 WHERE user_id = ?", id),
  }[kind];
  await c.env.DB.batch([
    update,
    stmt(c.env.DB, "INSERT INTO card_events (id, user_id, kind, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)", ulid(), id, kind, reason, actor.row.id, nowIso()),
    audit(c, { actorId: actor.row.id, action: `card_${kind}`, entity: "member", entityId: id, detail: reason ? { reason } : undefined }),
  ]);
  const after = await one<{ card_status: string; card_version: number }>(c.env.DB, "SELECT card_status, card_version FROM members WHERE user_id = ?", id);
  return c.json({ cardStatus: after?.card_status, cardVersion: after?.card_version });
}

adminMembers.post("/members/:id/card/suspend", (c) => cardAction(c, "suspended"));
adminMembers.post("/members/:id/card/reinstate", (c) => cardAction(c, "reinstated"));
adminMembers.post("/members/:id/card/reissue", (c) => cardAction(c, "reissued"));

adminMembers.put("/members/:id/roles", async (c) => {
  const actor = await requireUser(c);
  const id = c.req.param("id");
  const body = await readJson<{ roles?: unknown }>(c);
  const roles = Array.isArray(body.roles) ? (body.roles as unknown[]) : null;
  if (!roles || roles.some((r) => !(ALL_ROLES as unknown[]).includes(r))) throw new ApiError(400, "validation_failed", "Choose roles from the list.", { roles: "Choose roles from the list." });
  const target = await one<{ roles: string }>(c.env.DB, "SELECT roles FROM users WHERE id = ?", id);
  if (!target) throw notFound("Member");
  const next = [...new Set(roles as Role[])];
  if (id === actor.row.id && !next.includes("admin")) throw conflict("self_demotion", "You can't remove your own admin role.");
  if (!next.length) throw new ApiError(400, "validation_failed", "A person needs at least one role.", { roles: "A person needs at least one role." });
  await c.env.DB.batch([
    stmt(c.env.DB, "UPDATE users SET roles = ?, updated_at = ? WHERE id = ?", JSON.stringify(next), nowIso(), id),
    audit(c, { actorId: actor.row.id, action: "roles_changed", entity: "user", entityId: id, detail: { from: parseRoles(target.roles), to: next } }),
  ]);
  return c.json({ roles: next });
});

adminMembers.get("/settings", async (c) => {
  return c.json({ settings: describeSettings(await loadSettings(c.env.DB)) });
});

adminMembers.put("/settings/:key", async (c) => {
  const actor = await requireUser(c);
  const key = c.req.param("key");
  const body = await readJson<{ value?: unknown }>(c);
  const res = validateSetting(key, body.value);
  if (!res.ok) throw new ApiError(400, "validation_failed", res.message, { value: res.message });
  await saveSetting(c.env.DB, key as SettingKey, res.value, actor.row.id);
  await writeAudit(c, { actorId: actor.row.id, action: "setting_changed", entity: "setting", entityId: key, detail: { value: res.value } });
  return c.json({ key, value: res.value });
});

adminMembers.get("/announcements", async (c) => {
  const rows = await all<{ id: string; title: string; body_md: string; published_at: string; author: string | null }>(
    c.env.DB,
    "SELECT a.id, a.title, a.body_md, a.published_at, u.full_name AS author FROM announcements a LEFT JOIN users u ON u.id = a.author_id ORDER BY a.published_at DESC",
  );
  return c.json({ announcements: rows.map((a) => ({ id: a.id, title: a.title, bodyMd: a.body_md, publishedAt: a.published_at, author: a.author })) });
});

adminMembers.post("/announcements", async (c) => {
  const actor = await requireUser(c);
  const v = new Check(await readJson(c));
  const title = v.str("title", { required: true, max: 80, message: "Give it a title (up to 80 characters)." });
  const body = v.str("bodyMd", { required: true, max: 2000, message: "Write the announcement (up to 2,000 characters)." });
  v.done();
  const id = ulid();
  await c.env.DB.batch([
    stmt(c.env.DB, "INSERT INTO announcements (id, title, body_md, published_at, author_id) VALUES (?, ?, ?, ?, ?)", id, title, body, nowIso(), actor.row.id),
    audit(c, { actorId: actor.row.id, action: "announcement_published", entity: "announcement", entityId: id }),
  ]);
  const recipients = await all<{ id: string; email: string; notify_json: string }>(
    c.env.DB,
    "SELECT u.id, u.email, u.notify_json FROM users u JOIN members m ON m.user_id = u.id WHERE m.card_status = 'active'",
  );
  const optedIn = recipients.filter((r) => parseJson<{ news?: boolean }>(r.notify_json, {}).news !== false);
  c.executionCtx.waitUntil(
    sendPaced(
      c.env,
      optedIn.map((r) => ({
        template: "announcement_published" as const,
        entityId: id,
        to: r.email,
        recipientUserId: r.id,
        data: { title: title!, body: body!, url: `https://${c.env.SITE_DOMAIN}/app` },
      })),
    ),
  );
  return c.json({ id, recipients: optedIn.length }, 201);
});

adminMembers.delete("/announcements/:id", async (c) => {
  const actor = await requireUser(c);
  const res = await c.env.DB.batch([
    stmt(c.env.DB, "DELETE FROM announcements WHERE id = ?", c.req.param("id")),
    audit(c, { actorId: actor.row.id, action: "announcement_deleted", entity: "announcement", entityId: c.req.param("id") }),
  ]);
  if (!res[0].meta.changes) throw notFound("Announcement");
  return c.json({ ok: true });
});
