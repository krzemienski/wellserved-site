import { Hono } from "hono";
import type { AppEnv, Ctx, Env } from "../env";
import { requireRoles, requireUser } from "../auth";
import { Check, conflict, notFound, readJson } from "../lib/http";
import { all, nowIso, one, parseJson } from "../lib/db";
import { sendEmail } from "../lib/email";
import { icsFor } from "../lib/ics";
import { EVENT_CATEGORIES, listPublicEvents } from "./public";
import { chipFor, formatWhen, type EventRow } from "./events-shared";

export const eventRoutes = new Hono<AppEnv>();

type RsvpRow = { event_id: string; user_id: string; status: "confirmed" | "waitlisted" | "cancelled"; guests: number; dietary: string | null; waitlist_pos: number | null; checked_in_at: string | null };
type Seated = EventRow & { taken: number };

const SEATS = "(SELECT COALESCE(SUM(1 + guests), 0) FROM rsvps WHERE event_id = e.id AND status = 'confirmed')";

async function waitlistNumber(env: Env, eventId: string, pos: number | null) {
  if (pos == null) return null;
  const r = await one<{ n: number }>(env.DB, "SELECT count(*) n FROM rsvps WHERE event_id = ? AND status = 'waitlisted' AND waitlist_pos <= ?", eventId, pos);
  return r?.n ?? null;
}

async function memberEvent(env: Env, e: Seated, mine: RsvpRow | undefined) {
  const now = nowIso();
  return {
    id: e.id,
    title: e.title,
    category: e.category,
    tags: parseJson<string[]>(e.tags_json, []),
    visibility: e.visibility,
    status: e.status,
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    when: formatWhen(e.starts_at, env.EVENTS_TIMEZONE),
    venueName: e.venue_name,
    address: e.address,
    neighborhood: e.neighborhood,
    capacity: e.capacity,
    seatsTaken: e.taken,
    seatsLeft: Math.max(0, e.capacity - e.taken),
    maxGuests: e.max_guests,
    rsvpClosesAt: e.rsvp_closes_at,
    rsvpClosed: e.rsvp_closes_at < now,
    descriptionMd: e.description_md,
    host: e.host,
    cancelNote: e.cancel_note,
    chip: chipFor(e),
    myRsvp:
      mine && mine.status !== "cancelled"
        ? {
            status: mine.status,
            guests: mine.guests,
            dietary: mine.dietary,
            waitlistNumber: mine.status === "waitlisted" ? await waitlistNumber(env, e.id, mine.waitlist_pos) : null,
            promoted: mine.status === "confirmed" && mine.waitlist_pos != null,
            checkedInAt: mine.checked_in_at,
          }
        : null,
  };
}

/** GET /api/v1/events — public slice without auth (§2.4); member slice for members (§2.12, §2.14). */
eventRoutes.get(
  "/events",
  async (c, next) => (c.req.query("scope") === "public" ? listPublicEvents(c) : next()),
  requireRoles("member"),
  async (c) => {
    const { row } = await requireUser(c);
    const limit = Math.min(Number(c.req.query("limit") ?? 100) || 100, 200);
    const category = c.req.query("category");
    const tag = c.req.query("tag");
    const binds: unknown[] = [nowIso()];
    let where = "e.status IN ('published','cancelled') AND e.ends_at >= ?";
    if (category && (EVENT_CATEGORIES as readonly string[]).includes(category)) {
      where += " AND e.category = ?";
      binds.push(category);
    }
    if (tag) {
      where += " AND EXISTS (SELECT 1 FROM json_each(e.tags_json) WHERE value = ?)";
      binds.push(tag);
    }
    // limit=1 (S12 "next open event") skips cancelled ones
    if (c.req.query("limit") === "1") where += " AND e.status = 'published'";
    const events = await all<Seated>(c.env.DB, `SELECT e.*, ${SEATS} AS taken FROM events e WHERE ${where} ORDER BY e.starts_at LIMIT ?`, ...binds, limit);
    const mine = await all<RsvpRow>(c.env.DB, "SELECT * FROM rsvps WHERE user_id = ?", row.id);
    c.header("Cache-Control", "no-store");
    return c.json({ events: await Promise.all(events.map((e) => memberEvent(c.env, e, mine.find((m) => m.event_id === e.id)))) });
  },
);

eventRoutes.get("/events/:id", requireRoles("member"), async (c) => {
  const { row } = await requireUser(c);
  const e = await one<Seated>(c.env.DB, `SELECT e.*, ${SEATS} AS taken FROM events e WHERE e.id = ? AND e.status != 'draft'`, c.req.param("id"));
  if (!e) throw notFound("Event");
  const mine = await one<RsvpRow>(c.env.DB, "SELECT * FROM rsvps WHERE event_id = ? AND user_id = ?", e.id, row.id);
  return c.json({ event: await memberEvent(c.env, e, mine ?? undefined) });
});

eventRoutes.get("/me/rsvps", requireRoles("member"), async (c) => {
  const { row } = await requireUser(c);
  const upcoming = c.req.query("upcoming") === "1";
  const limit = Math.min(Number(c.req.query("limit") ?? 100) || 100, 200);
  const rows = await all<Seated & { r_status: string; r_guests: number; r_dietary: string | null; r_pos: number | null; r_checked: string | null }>(
    c.env.DB,
    `SELECT e.*, ${SEATS} AS taken, r.status AS r_status, r.guests AS r_guests, r.dietary AS r_dietary, r.waitlist_pos AS r_pos, r.checked_in_at AS r_checked
     FROM rsvps r JOIN events e ON e.id = r.event_id
     WHERE r.user_id = ? AND r.status != 'cancelled' ${upcoming ? "AND e.ends_at >= ? AND e.status = 'published'" : ""}
     ORDER BY e.starts_at LIMIT ?`,
    ...(upcoming ? [row.id, nowIso(), limit] : [row.id, limit]),
  );
  const rsvps = await Promise.all(
    rows.map(async (r) => ({
      status: r.r_status,
      event: await memberEvent(c.env, r, { event_id: r.id, user_id: row.id, status: r.r_status as RsvpRow["status"], guests: r.r_guests, dietary: r.r_dietary, waitlist_pos: r.r_pos, checked_in_at: r.r_checked }),
    })),
  );
  return c.json({ rsvps });
});

/**
 * RSVP capacity rule (§3.3, G5): one batch (a single transaction; D1 runs one query at a time per database) inserts the
 * row as `confirmed` only when confirmed seats + requested seats ≤ capacity, otherwise `waitlisted` with the next
 * waitlist_pos. With `{expect: "seat"}` (the member tapped "RSVP" while seats showed free) nothing is written when the
 * seat is gone, so the sheet can ask "That last seat was just taken. Join the waitlist?" (§2.14).
 */
eventRoutes.post("/events/:id/rsvp", requireRoles("member"), async (c) => {
  const { row } = await requireUser(c);
  const id = c.req.param("id");
  const body = await readJson(c);
  const e = await one<EventRow>(c.env.DB, "SELECT * FROM events WHERE id = ?", id);
  if (!e || e.status === "draft") throw notFound("Event");
  if (e.status === "cancelled") throw conflict("event_cancelled", "This event was cancelled");
  if (e.rsvp_closes_at < nowIso()) throw conflict("rsvp_closed", "RSVPs closed");
  const v = new Check(body);
  const guests = v.int("guests", { min: 0, max: e.max_guests }) ?? 0;
  const dietary = v.str("dietary", { max: 120 });
  v.done();
  const expectSeat = body.expect === "seat";
  const now = nowIso();
  const existing = await one<RsvpRow>(c.env.DB, "SELECT * FROM rsvps WHERE event_id = ? AND user_id = ?", id, row.id);
  const DB = c.env.DB;

  if (existing && existing.status !== "cancelled") {
    // Already going or waitlisted: change guests/dietary in place; a confirmed member can only add guests that fit.
    const res = await DB.prepare(
      `UPDATE rsvps SET guests = ?3, dietary = ?4, updated_at = ?5 WHERE event_id = ?1 AND user_id = ?2 AND (status = 'waitlisted' OR
         (SELECT COALESCE(SUM(1 + guests), 0) FROM rsvps WHERE event_id = ?1 AND status = 'confirmed' AND user_id != ?2) + 1 + ?3 <= (SELECT capacity FROM events WHERE id = ?1))`,
    )
      .bind(id, row.id, guests, dietary, now)
      .run();
    if (!res.meta.changes) throw conflict("no_room_for_guests", "There aren't enough seats left for that many guests.");
  } else {
    const fits = `((SELECT COALESCE(SUM(1 + guests), 0) FROM rsvps WHERE event_id = ?1 AND status = 'confirmed') + 1 + ?3 <= (SELECT capacity FROM events WHERE id = ?1))`;
    const [ins] = await DB.batch([
      DB.prepare(
        `INSERT INTO rsvps (event_id, user_id, status, guests, dietary, waitlist_pos, created_at, updated_at)
         SELECT ?1, ?2, CASE WHEN ${fits} THEN 'confirmed' ELSE 'waitlisted' END, ?3, ?4,
                CASE WHEN ${fits} THEN NULL ELSE (SELECT COALESCE(MAX(waitlist_pos), 0) + 1 FROM rsvps WHERE event_id = ?1) END, ?5, ?5
         WHERE ${fits} OR ?6 = 0
         ON CONFLICT(event_id, user_id) DO UPDATE SET status = excluded.status, guests = excluded.guests, dietary = excluded.dietary,
           waitlist_pos = excluded.waitlist_pos, checked_in_at = NULL, reminded_at = NULL, updated_at = excluded.updated_at`,
      ).bind(id, row.id, guests, dietary, now, expectSeat ? 1 : 0),
    ]);
    if (!ins.meta.changes) throw conflict("seat_taken", "That last seat was just taken. Join the waitlist?");
  }
  const mine = (await one<RsvpRow>(DB, "SELECT * FROM rsvps WHERE event_id = ? AND user_id = ?", id, row.id))!;
  if (!existing || existing.status === "cancelled") {
    const when = formatWhen(e.starts_at, c.env.EVENTS_TIMEZONE);
    c.executionCtx.waitUntil(
      mine.status === "confirmed"
        ? sendEmail(c.env, { template: "rsvp_confirmed", entityId: `${id}:${now}`, to: row.email, recipientUserId: row.id, data: { title: e.title, when, guests } })
        : sendEmail(c.env, { template: "rsvp_waitlisted", entityId: `${id}:${now}`, to: row.email, recipientUserId: row.id, data: { title: e.title, position: (await waitlistNumber(c.env, id, mine.waitlist_pos)) ?? 0 } }),
    );
  }
  const seated = (await one<Seated>(DB, `SELECT e.*, ${SEATS} AS taken FROM events e WHERE e.id = ?`, id))!;
  return c.json({ event: await memberEvent(c.env, seated, mine) }, existing && existing.status !== "cancelled" ? 200 : 201);
});

/** Promote waitlisted rows in waitlist_pos order while seats remain; each promotion is one guarded UPDATE. */
export async function promoteWaitlist(c: Ctx | { env: Env; executionCtx: ExecutionContext }, eventId: string) {
  const e = await one<EventRow>(c.env.DB, "SELECT * FROM events WHERE id = ?", eventId);
  if (!e || e.status !== "published") return [];
  const promoted: string[] = [];
  for (let i = 0; i < 500; i++) {
    const r = await c.env.DB.prepare(
      `UPDATE rsvps SET status = 'confirmed', updated_at = ?2
       WHERE event_id = ?1 AND status = 'waitlisted'
         AND user_id = (SELECT user_id FROM rsvps WHERE event_id = ?1 AND status = 'waitlisted' ORDER BY waitlist_pos LIMIT 1)
         AND (SELECT COALESCE(SUM(1 + guests), 0) FROM rsvps WHERE event_id = ?1 AND status = 'confirmed') + 1 + guests <= (SELECT capacity FROM events WHERE id = ?1)
       RETURNING user_id`,
    )
      .bind(eventId, nowIso())
      .first<{ user_id: string }>();
    if (!r) break;
    promoted.push(r.user_id);
  }
  if (promoted.length) {
    const when = formatWhen(e.starts_at, c.env.EVENTS_TIMEZONE);
    const users = await all<{ id: string; email: string }>(c.env.DB, `SELECT id, email FROM users WHERE id IN (${promoted.map(() => "?").join(",")})`, ...promoted);
    c.executionCtx.waitUntil(
      Promise.all(users.map((u) => sendEmail(c.env, { template: "rsvp_promoted", entityId: eventId, to: u.email, recipientUserId: u.id, data: { title: e.title, when } }))),
    );
  }
  return promoted;
}

eventRoutes.delete("/events/:id/rsvp", requireRoles("member"), async (c) => {
  const { row } = await requireUser(c);
  const id = c.req.param("id");
  const res = await c.env.DB.prepare("UPDATE rsvps SET status = 'cancelled', waitlist_pos = NULL, updated_at = ? WHERE event_id = ? AND user_id = ? AND status != 'cancelled' RETURNING status")
    .bind(nowIso(), id, row.id)
    .first();
  if (!res) throw notFound("RSVP");
  const promoted = await promoteWaitlist(c, id);
  const e = (await one<Seated>(c.env.DB, `SELECT e.*, ${SEATS} AS taken FROM events e WHERE e.id = ?`, id))!;
  return c.json({ event: await memberEvent(c.env, e, undefined), promoted: promoted.length });
});

eventRoutes.get("/events/:id/ics", requireRoles("member"), async (c) => {
  const e = await one<EventRow>(c.env.DB, "SELECT * FROM events WHERE id = ? AND status != 'draft'", c.req.param("id"));
  if (!e) throw notFound("Event");
  return new Response(icsFor(e, c.env.SITE_DOMAIN), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${e.id}.ics"`, "Cache-Control": "no-store" },
  });
});

