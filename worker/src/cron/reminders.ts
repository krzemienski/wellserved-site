import type { Env } from "../env";
import { all, nowIso, parseJson } from "../lib/db";
import { loadSettings } from "../lib/settings";
import { sendPaced } from "../lib/email";
import { formatWhen } from "../routes/events-shared";

/** 0 14 * * * — event_reminder for confirmed RSVPs starting within events.reminderHoursBefore (§3.8). */
export async function sendReminders(env: Env) {
  const s = await loadSettings(env.DB);
  const now = nowIso();
  const until = new Date(Date.now() + s["events.reminderHoursBefore"] * 3_600_000).toISOString();
  const due = await all<{ event_id: string; user_id: string; email: string; notify_json: string; title: string; starts_at: string; venue_name: string | null }>(
    env.DB,
    `SELECT r.event_id, r.user_id, u.email, u.notify_json, e.title, e.starts_at, e.venue_name
     FROM rsvps r JOIN events e ON e.id = r.event_id JOIN users u ON u.id = r.user_id
     WHERE r.status = 'confirmed' AND r.reminded_at IS NULL AND e.status = 'published' AND e.starts_at > ? AND e.starts_at <= ?`,
    now,
    until,
  );
  const send = due.filter((d) => parseJson<{ reminders?: boolean }>(d.notify_json, {}).reminders !== false);
  const results = await sendPaced(
    env,
    send.map((d) => ({
      template: "event_reminder" as const,
      entityId: d.event_id,
      to: d.email,
      recipientUserId: d.user_id,
      data: { title: d.title, when: formatWhen(d.starts_at, env.EVENTS_TIMEZONE), venue: d.venue_name ?? "" },
    })),
  );
  // Every RSVP checked is marked, opted-out ones included, so each is considered once.
  if (due.length)
    await env.DB.batch(due.map((d) => env.DB.prepare("UPDATE rsvps SET reminded_at = ? WHERE event_id = ? AND user_id = ?").bind(now, d.event_id, d.user_id)));
  return { job: "sendReminders", checked: due.length, eligible: send.length, sent: results.filter((r) => r.status === "sent").length, skipped: results.filter((r) => r.status !== "sent").length };
}
