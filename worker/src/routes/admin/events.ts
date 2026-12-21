import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { requireRoles, requireUser } from "../../auth";
import { ApiError, Check, conflict, notFound, readJson, requireConfigured } from "../../lib/http";
import { all, nowIso, one, parseJson, stmt, ulid } from "../../lib/db";
import { loadSettings } from "../../lib/settings";
import { writeAudit } from "../../lib/audit";
import { sendPaced } from "../../lib/email";
import { decodeCardToken, formatMemberNo } from "../../lib/card-token";
import { formatWhen, type EventRow } from "../events-shared";
import { promoteWaitlist } from "../events";
import { EVENT_CATEGORIES } from "../public";

/** S22 — events or admin (§2.22, §3.4). */
export const adminEvents = new Hono<AppEnv>();
adminEvents.use("*", requireRoles("events", "admin"));

const SEATS = "(SELECT COALESCE(SUM(1 + guests), 0) FROM rsvps WHERE event_id = e.id AND status = 'confirmed')";
const shape = (e: EventRow & { taken?: number; waitlisted?: number }) => ({
  id: e.id,
  title: e.title,
  category: e.category,
  tags: parseJson<string[]>(e.tags_json, []),
  visibility: e.visibility,
  status: e.status,
  startsAt: e.starts_at,
  endsAt: e.ends_at,
  venueName: e.venue_name,
  address: e.address,
  neighborhood: e.neighborhood,
  capacity: e.capacity,
  maxGuests: e.max_guests,
  rsvpClosesAt: e.rsvp_closes_at,
  descriptionMd: e.description_md,
  host: e.host,
  cancelNote: e.cancel_note,
  seatsTaken: e.taken ?? 0,
  waitlisted: e.waitlisted ?? 0,
});

adminEvents.get("/", async (c) => {
  const filter = c.req.query("filter") ?? "upcoming";
  const now = nowIso();
  const where =
    filter === "past" ? "e.status != 'draft' AND e.ends_at < ?" : filter === "drafts" ? "e.status = 'draft' AND ? IS NOT NULL" : "e.status != 'draft' AND e.ends_at >= ?";
  const rows = await all<EventRow & { taken: number; waitlisted: number }>(
    c.env.DB,
    `SELECT e.*, ${SEATS} AS taken, (SELECT count(*) FROM rsvps WHERE event_id = e.id AND status = 'waitlisted') AS waitlisted
     FROM events e WHERE ${where} ORDER BY e.starts_at ${filter === "past" ? "DESC" : "ASC"} LIMIT 200`,
    now,
  );
  const s = await loadSettings(c.env.DB);
  return c.json({ events: rows.map(shape), defaults: { capacity: s["events.defaultCapacity"], maxGuests: s["events.defaultMaxGuests"], rsvpClosesHoursBefore: s["events.rsvpClosesHoursBefore"] } });
});

type EditorInput = Partial<{
  title: string;
  category: string;
  tags: string[];
  visibility: string;
  startsAt: string;
  endsAt: string;
  venueName: string;
  address: string;
  neighborhood: string;
  capacity: number;
  maxGuests: number;
  rsvpClosesAt: string;
  descriptionMd: string;
  host: string;
}>;

const isIso = (s: unknown) => typeof s === "string" && !Number.isNaN(Date.parse(s));

async function validateEditor(body: Record<string, unknown>, partial: boolean) {
  const v = new Check(body);
  const has = (k: string) => !partial || k in body;
  const out: EditorInput = {};
  if (has("title")) out.title = v.str("title", { required: true, max: 120, message: "Give the event a title." }) ?? undefined;
  if (has("category")) out.category = v.oneOf("category", EVENT_CATEGORIES) ?? undefined;
  if (has("visibility")) out.visibility = v.oneOf("visibility", ["public", "members"] as const) ?? undefined;
  if (has("tags")) {
    const t = Array.isArray(body.tags) ? (body.tags as unknown[]).map((x) => String(x).trim().toLowerCase()).filter(Boolean) : [];
    if (t.length > 10 || t.some((x) => !/^[a-z0-9-]{1,24}$/.test(x))) v.fail("tags", "Use up to 10 short tags (letters, numbers, dashes).");
    else out.tags = [...new Set(t)];
  }
  for (const k of ["startsAt", "endsAt", "rsvpClosesAt"] as const) {
    if (!has(k)) continue;
    if (!isIso(body[k])) v.fail(k, "Enter a date and time.");
    else out[k] = new Date(body[k] as string).toISOString();
  }
  if (has("venueName")) out.venueName = v.str("venueName", { max: 120 }) ?? undefined;
  if (has("address")) out.address = v.str("address", { max: 200 }) ?? undefined;
  if (has("neighborhood")) out.neighborhood = v.str("neighborhood", { max: 60 }) ?? undefined;
  if (has("capacity")) out.capacity = v.int("capacity", { min: 1, max: 1000, required: true }) ?? undefined;
  if (has("maxGuests")) out.maxGuests = v.int("maxGuests", { min: 0, max: 3, required: true }) ?? undefined;
  if (has("descriptionMd")) out.descriptionMd = v.str("descriptionMd", { required: true, max: 5000, message: "Describe the event." }) ?? undefined;
  if (has("host")) out.host = v.str("host", { max: 120 }) ?? undefined;
  if (out.startsAt && out.endsAt && out.endsAt <= out.startsAt) v.fail("endsAt", "End after the start.");
  if (out.startsAt && out.rsvpClosesAt && out.rsvpClosesAt > out.startsAt) v.fail("rsvpClosesAt", "RSVPs must close before the event starts.");
  v.done();
  return out;
}

adminEvents.post("/", async (c) => {
  const actor = await requireUser(c);
  const body = await readJson(c);
  const s = await loadSettings(c.env.DB);
  const input = await validateEditor(
    { capacity: s["events.defaultCapacity"], maxGuests: s["events.defaultMaxGuests"], ...body },
    false,
  );
  const id = ulid();
  const now = nowIso();
  const closes = input.rsvpClosesAt ?? new Date(Date.parse(input.startsAt!) - s["events.rsvpClosesHoursBefore"] * 3_600_000).toISOString();
  await stmt(
    c.env.DB,
    `INSERT INTO events (id, title, category, tags_json, visibility, status, starts_at, ends_at, venue_name, address, neighborhood, capacity, max_guests, rsvp_closes_at, description_md, host, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.title,
    input.category,
    JSON.stringify(input.tags ?? []),
    input.visibility,
    input.startsAt,
    input.endsAt,
    input.venueName ?? null,
    input.address ?? null,
    input.neighborhood ?? null,
    input.capacity,
    input.maxGuests,
    closes,
    input.descriptionMd,
    input.host ?? null,
    now,
    now,
  ).run();
  await writeAudit(c, { actorId: actor.row.id, action: "event_created", entity: "event", entityId: id });
  return c.json({ event: shape((await one<EventRow>(c.env.DB, "SELECT * FROM events WHERE id = ?", id))!) }, 201);
});

adminEvents.get("/:id", async (c) => {
  const e = await one<EventRow & { taken: number; waitlisted: number }>(
    c.env.DB,
    `SELECT e.*, ${SEATS} AS taken, (SELECT count(*) FROM rsvps WHERE event_id = e.id AND status = 'waitlisted') AS waitlisted FROM events e WHERE e.id = ?`,
    c.req.param("id"),
  );
  if (!e) throw notFound("Event");
  return c.json({ event: shape(e) });
});

/** PATCH: field edits, and `status` transitions draft→published (emails members-visible publishes) and →cancelled (note required, emails everyone with an RSVP). */
adminEvents.patch("/:id", async (c) => {
  const actor = await requireUser(c);
  const id = c.req.param("id");
  const body = await readJson(c);
  const e = await one<EventRow & { taken: number }>(c.env.DB, `SELECT e.*, ${SEATS} AS taken FROM events e WHERE e.id = ?`, id);
  if (!e) throw notFound("Event");
  if (e.status === "cancelled") throw conflict("cancelled", "A cancelled event can't be edited.");
  const input = await validateEditor(body, true);
  if (input.capacity !== undefined && input.capacity < e.taken)
    throw new ApiError(400, "validation_failed", `Capacity can't go below the ${e.taken} people already confirmed`, { capacity: `Capacity can't go below the ${e.taken} people already confirmed` });
  const status = body.status as string | undefined;
  if (status && !["draft", "published", "cancelled"].includes(status)) throw new ApiError(400, "validation_failed", "Unknown status.", { status: "Unknown status." });
  const v = new Check(body);
  const cancelNote = status === "cancelled" ? v.str("cancelNote", { required: true, max: 500, message: "Write a note for everyone who RSVP'd." }) : null;
  v.done();
  if (status === "draft" && e.status === "published") throw conflict("published", "A published event can't go back to draft; cancel it instead.");
  const cols: Record<string, unknown> = {
    title: input.title,
    category: input.category,
    tags_json: input.tags ? JSON.stringify(input.tags) : undefined,
    visibility: input.visibility,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    venue_name: input.venueName,
    address: input.address,
    neighborhood: input.neighborhood,
    capacity: input.capacity,
    max_guests: input.maxGuests,
    rsvp_closes_at: input.rsvpClosesAt,
    description_md: input.descriptionMd,
    host: input.host,
    status,
    cancel_note: cancelNote ?? undefined,
  };
  const set = Object.entries(cols).filter(([, val]) => val !== undefined);
  if (!set.length) return c.json({ event: shape(e) });
  await stmt(c.env.DB, `UPDATE events SET ${set.map(([k]) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...set.map(([, val]) => val), nowIso(), id).run();
  await writeAudit(c, { actorId: actor.row.id, action: status ? `event_${status}` : "event_updated", entity: "event", entityId: id });
  const after = (await one<EventRow & { taken: number }>(c.env.DB, `SELECT e.*, ${SEATS} AS taken FROM events e WHERE e.id = ?`, id))!;
  if (input.capacity !== undefined && input.capacity > e.capacity) await promoteWaitlist(c, id);
  if (status === "published" && e.status === "draft" && after.visibility === "members") {
    const recipients = await all<{ id: string; email: string; notify_json: string }>(
      c.env.DB,
      "SELECT u.id, u.email, u.notify_json FROM users u JOIN members m ON m.user_id = u.id WHERE m.card_status = 'active'",
    );
    const when = formatWhen(after.starts_at, c.env.EVENTS_TIMEZONE);
    c.executionCtx.waitUntil(
      sendPaced(
        c.env,
        recipients
          .filter((r) => parseJson<{ events?: boolean }>(r.notify_json, {}).events !== false)
          .map((r) => ({ template: "event_published" as const, entityId: id, to: r.email, recipientUserId: r.id, data: { title: after.title, when, url: `https://${c.env.SITE_DOMAIN}/app/events?event=${id}` } })),
      ),
    );
  }
  if (status === "cancelled") {
    const people = await all<{ id: string; email: string }>(
      c.env.DB,
      "SELECT u.id, u.email FROM rsvps r JOIN users u ON u.id = r.user_id WHERE r.event_id = ? AND r.status != 'cancelled'",
      id,
    );
    c.executionCtx.waitUntil(
      sendPaced(c.env, people.map((p) => ({ template: "event_cancelled" as const, entityId: id, to: p.email, recipientUserId: p.id, data: { title: after.title, note: cancelNote! } }))),
    );
  }
  return c.json({ event: shape(after) });
});

adminEvents.delete("/:id", async (c) => {
  const actor = await requireUser(c);
  const id = c.req.param("id");
  const e = await one<EventRow>(c.env.DB, "SELECT * FROM events WHERE id = ?", id);
  if (!e) throw notFound("Event");
  if (e.status !== "draft") throw conflict("not_draft", "Only drafts can be deleted; cancel a published event instead.");
  await stmt(c.env.DB, "DELETE FROM events WHERE id = ? AND status = 'draft'", id).run();
  await writeAudit(c, { actorId: actor.row.id, action: "event_deleted", entity: "event", entityId: id });
  return c.json({ ok: true });
});

adminEvents.post("/:id/duplicate", async (c) => {
  const actor = await requireUser(c);
  const src = await one<EventRow>(c.env.DB, "SELECT * FROM events WHERE id = ?", c.req.param("id"));
  if (!src) throw notFound("Event");
  const id = ulid();
  const now = nowIso();
  await stmt(
    c.env.DB,
    `INSERT INTO events (id, title, category, tags_json, visibility, status, starts_at, ends_at, venue_name, address, neighborhood, capacity, max_guests, rsvp_closes_at, description_md, host, created_at, updated_at)
     SELECT ?, title || ' (copy)', category, tags_json, visibility, 'draft', starts_at, ends_at, venue_name, address, neighborhood, capacity, max_guests, rsvp_closes_at, description_md, host, ?, ? FROM events WHERE id = ?`,
    id,
    now,
    now,
    src.id,
  ).run();
  await writeAudit(c, { actorId: actor.row.id, action: "event_duplicated", entity: "event", entityId: id, detail: { from: src.id } });
  return c.json({ event: shape((await one<EventRow>(c.env.DB, "SELECT * FROM events WHERE id = ?", id))!) }, 201);
});

type Attendee = { user_id: string; status: string; guests: number; dietary: string | null; waitlist_pos: number | null; checked_in_at: string | null; full_name: string | null; preferred_name: string | null; email: string; member_no: number | null };
const ATTENDEES = `SELECT r.user_id, r.status, r.guests, r.dietary, r.waitlist_pos, r.checked_in_at, u.full_name, u.preferred_name, u.email, m.member_no
  FROM rsvps r JOIN users u ON u.id = r.user_id LEFT JOIN members m ON m.user_id = r.user_id WHERE r.event_id = ? AND r.status != 'cancelled'`;

adminEvents.get("/:id/attendees", async (c) => {
  const q = (c.req.query("q") ?? "").trim().toLowerCase();
  const num = q.replace(/^ws-?/, "").replace(/^0+/, "");
  const rows = await all<Attendee>(
    c.env.DB,
    `${ATTENDEES} AND (? = '' OR lower(COALESCE(u.full_name,'')) LIKE ? OR lower(COALESCE(u.preferred_name,'')) LIKE ? OR CAST(m.member_no AS TEXT) = ?)
     ORDER BY r.status, r.waitlist_pos, u.full_name`,
    c.req.param("id"),
    q,
    `%${q}%`,
    `%${q}%`,
    num,
  );
  return c.json({
    attendees: rows.map((a) => ({
      userId: a.user_id,
      name: a.full_name ?? a.preferred_name ?? a.email,
      memberNo: a.member_no ? formatMemberNo(a.member_no, c.env.CARD_NUMBER_PREFIX, c.env.CARD_NUMBER_PADDING) : null,
      status: a.status,
      guests: a.guests,
      dietary: a.dietary,
      waitlistPos: a.waitlist_pos,
      checkedInAt: a.checked_in_at,
    })),
  });
});

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // spreadsheet formula injection guard
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

adminEvents.get("/:id/attendees.csv", async (c) => {
  const e = await one<EventRow>(c.env.DB, "SELECT * FROM events WHERE id = ?", c.req.param("id"));
  if (!e) throw notFound("Event");
  const rows = await all<Attendee>(c.env.DB, `${ATTENDEES} ORDER BY r.status, r.waitlist_pos, u.full_name`, e.id);
  const header = ["member_no", "name", "email", "status", "guests", "dietary", "waitlist_pos", "checked_in_at"];
  const lines = rows.map((a) =>
    [a.member_no ? formatMemberNo(a.member_no, c.env.CARD_NUMBER_PREFIX, c.env.CARD_NUMBER_PADDING) : "", a.full_name ?? a.preferred_name ?? "", a.email, a.status, a.guests, a.dietary, a.waitlist_pos, a.checked_in_at]
      .map(csvCell)
      .join(","),
  );
  const actor = await requireUser(c);
  await writeAudit(c, { actorId: actor.row.id, action: "attendees_exported", entity: "event", entityId: e.id });
  return new Response([header.join(","), ...lines].join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="attendees-${e.id}.csv"`, "Cache-Control": "no-store" },
  });
});

/** Door check-in by scanned card token or by member id from the manual search (§2.22). */
adminEvents.post("/:id/checkins", async (c) => {
  const actor = await requireUser(c);
  const id = c.req.param("id");
  const body = await readJson<{ token?: string; memberId?: string; at?: string }>(c);
  let userId = typeof body.memberId === "string" ? body.memberId : null;
  if (!userId && typeof body.token === "string") {
    requireConfigured(c.env, "card");
    const raw = body.token.match(/([A-Za-z0-9_-]{24})$/)?.[1] ?? "";
    const decoded = await decodeCardToken(raw, c.env.CARD_TOKEN_SECRET!);
    const m = decoded ? await one<{ user_id: string; card_status: string; card_version: number }>(c.env.DB, "SELECT user_id, card_status, card_version FROM members WHERE member_no = ?", decoded.memberNo) : null;
    if (!decoded || !m || m.card_status !== "active" || m.card_version !== decoded.version) return c.json({ result: "card_not_valid" }, 200);
    userId = m.user_id;
  }
  if (!userId) throw new ApiError(400, "validation_failed", "Scan a card or choose a member.");
  const r = await one<Attendee>(c.env.DB, `${ATTENDEES} AND r.user_id = ?`, id, userId);
  if (!r || r.status !== "confirmed") return c.json({ result: "not_on_list" });
  if (r.checked_in_at) return c.json({ result: "already", checkedInAt: r.checked_in_at, name: r.full_name ?? r.preferred_name, guests: r.guests });
  // Offline-queued scans carry the time they happened.
  const at = typeof body.at === "string" && isIso(body.at) && Date.parse(body.at) <= Date.now() ? new Date(body.at).toISOString() : nowIso();
  await stmt(c.env.DB, "UPDATE rsvps SET checked_in_at = ?, updated_at = ? WHERE event_id = ? AND user_id = ? AND checked_in_at IS NULL", at, nowIso(), id, userId).run();
  await writeAudit(c, { actorId: actor.row.id, action: "checked_in", entity: "event", entityId: id, detail: { userId } });
  return c.json({ result: "checked_in", name: r.full_name ?? r.preferred_name, guests: r.guests, checkedInAt: at });
});

