import { strToU8, zipSync } from "fflate";
import type { Env } from "../env";
import { missingSecrets } from "../env";
import { all, daysAheadIso, nowIso, one } from "../lib/db";
import { loadSettings } from "../lib/settings";
import { auditStmt } from "../lib/audit";
import { sendEmail } from "../lib/email";
import { keys } from "../lib/files";
import { clerkFor } from "../auth";

/** Every row the member owns, as JSON files inside a zip. Audit entries about them are excluded (§3.8). */
async function collect(env: Env, userId: string) {
  const q = (sql: string, ...b: unknown[]) => all<Record<string, unknown>>(env.DB, sql, ...b);
  const user = await one<Record<string, unknown>>(env.DB, "SELECT id, email, full_name, preferred_name, phone, zip, instagram, dietary, roles, notify_json, created_at FROM users WHERE id = ?", userId);
  return {
    "profile.json": user,
    "application.json": await q("SELECT id, status, answers_json, protocol_accepted_at, docs_consent_at, submitted_at, decided_at, note_to_applicant, created_at FROM applications WHERE user_id = ?", userId),
    "application_replies.json": await q("SELECT r.author, r.body, r.created_at FROM application_replies r JOIN applications a ON a.id = r.application_id WHERE a.user_id = ?", userId),
    "application_documents.json": await q("SELECT d.kind, d.filename, d.bytes, d.uploaded_at, d.deleted_at FROM application_documents d JOIN applications a ON a.id = d.application_id WHERE a.user_id = ?", userId),
    "membership.json": await q("SELECT member_no, since, card_status FROM members WHERE user_id = ?", userId),
    "card_events.json": await q("SELECT kind, reason, created_at FROM card_events WHERE user_id = ?", userId),
    "rsvps.json": await q("SELECT r.status, r.guests, r.dietary, r.checked_in_at, r.created_at, e.title, e.starts_at FROM rsvps r JOIN events e ON e.id = r.event_id WHERE r.user_id = ?", userId),
    "mentorship_requests.json": await q("SELECT industry, goal, note, format, status, created_at FROM mentorship_requests WHERE user_id = ?", userId),
    "mentorship_matches.json": await q("SELECT m.started_at, m.ended_at, m.end_reason, t.name AS mentor FROM mentorship_matches m JOIN mentors t ON t.id = m.mentor_id WHERE m.user_id = ?", userId),
    "intro_requests.json": await q("SELECT i.note, i.status, i.created_at, i.acted_at, j.title AS job FROM intro_requests i JOIN jobs j ON j.id = i.job_id WHERE i.user_id = ?", userId),
    "care_requests.json": await q("SELECT language, format, urgency, contact_method, contact_value, note, status, created_at, closed_at FROM care_requests WHERE user_id = ?", userId),
  };
}

/** Every-15-minutes cron: build pending exports and email data_export_ready (§3.8). */
export async function buildExports(env: Env) {
  const pending = await all<{ id: string; user_id: string; email: string }>(
    env.DB,
    "SELECT x.id, x.user_id, u.email FROM exports x JOIN users u ON u.id = x.user_id WHERE x.status = 'pending' ORDER BY x.requested_at LIMIT 20",
  );
  if (!pending.length) return { job: "buildExports", built: 0 };
  if (!env.FILES) return { job: "buildExports", built: 0, waiting: pending.length, skipped: "FILES binding missing" };
  const s = await loadSettings(env.DB);
  let built = 0;
  for (const x of pending) {
    const data = await collect(env, x.user_id);
    const files = Object.fromEntries(Object.entries(data).map(([name, rows]) => [name, strToU8(JSON.stringify(rows, null, 2))]));
    files["README.txt"] = strToU8("Your Well Served data. Each .json file holds the rows stored about you. Documents and audit entries are not included.\n");
    const key = keys.export(x.user_id, x.id);
    await env.FILES.put(key, zipSync(files), { httpMetadata: { contentType: "application/zip" } });
    const now = nowIso();
    const expires = daysAheadIso(s["exports.linkExpiryDays"]);
    await env.DB.batch([
      env.DB.prepare("UPDATE exports SET status = 'ready', r2_key = ?, ready_at = ?, expires_at = ? WHERE id = ? AND status = 'pending'").bind(key, now, expires, x.id),
      auditStmt(env.DB, { actorId: null, action: "export_ready", entity: "export", entityId: x.id }),
    ]);
    await sendEmail(env, {
      template: "data_export_ready",
      entityId: x.id,
      to: x.email,
      recipientUserId: x.user_id,
      data: { url: `https://${env.SITE_DOMAIN}/app/profile?export=${x.id}`, days: s["exports.linkExpiryDays"] },
    });
    built++;
  }
  const expired = await env.DB.prepare("UPDATE exports SET status = 'expired' WHERE status = 'ready' AND expires_at < ?").bind(nowIso()).run();
  return { job: "buildExports", built, expired: expired.meta.changes };
}

/**
 * Daily: run account deletions whose date has come (§3.9 rule 9). Removes the user, member, RSVPs, requests and R2
 * objects; keeps audit rows with the actor id nulled. The Clerk user is deleted first [S6]; if that call fails the
 * account stays scheduled and is retried the next day, so a deleted member can't sign back into a half-deleted account.
 */
export async function runDeletions(env: Env) {
  const due = await all<{ id: string; clerk_user_id: string }>(env.DB, "SELECT id, clerk_user_id FROM users WHERE deletion_scheduled_at IS NOT NULL AND deletion_scheduled_at <= ?", nowIso());
  const done: string[] = [];
  const failed: string[] = [];
  const clerkReady = missingSecrets(env, "clerk").length === 0;
  for (const u of due) {
    if (clerkReady) {
      try {
        await clerkFor(env).users.deleteUser(u.clerk_user_id);
      } catch (e) {
        const status = (e as { status?: number }).status;
        if (status !== 404) {
          failed.push(u.id);
          console.log(JSON.stringify({ level: "error", event: "clerk_delete_failed", userId: u.id, status }));
          continue;
        }
      }
    }
    const r2 = [
      ...(await all<{ k: string }>(env.DB, "SELECT d.r2_key AS k FROM application_documents d JOIN applications a ON a.id = d.application_id WHERE a.user_id = ? AND d.deleted_at IS NULL", u.id)),
      ...(await all<{ k: string }>(env.DB, "SELECT resume_r2_key AS k FROM intro_requests WHERE user_id = ? AND resume_r2_key IS NOT NULL", u.id)),
      ...(await all<{ k: string }>(env.DB, "SELECT r2_key AS k FROM exports WHERE user_id = ? AND r2_key IS NOT NULL", u.id)),
    ].map((r) => r.k);
    if (r2.length && env.FILES) await env.FILES.delete(r2);
    const m = await one<{ member_no: number }>(env.DB, "SELECT member_no FROM members WHERE user_id = ?", u.id);
    const id = u.id;
    const p = (sql: string, ...b: unknown[]) => env.DB.prepare(sql).bind(...b);
    await env.DB.batch([
      p("DELETE FROM application_documents WHERE application_id IN (SELECT id FROM applications WHERE user_id = ?)", id),
      p("DELETE FROM application_replies WHERE application_id IN (SELECT id FROM applications WHERE user_id = ?)", id),
      p("DELETE FROM applications WHERE user_id = ?", id),
      p("UPDATE applications SET decided_by = NULL WHERE decided_by = ?", id),
      p("DELETE FROM card_checks WHERE member_no = ?", m?.member_no ?? -1),
      p("DELETE FROM card_events WHERE user_id = ?", id),
      p("DELETE FROM members WHERE user_id = ?", id),
      p("DELETE FROM rsvps WHERE user_id = ?", id),
      p("DELETE FROM mentorship_matches WHERE user_id = ?", id),
      p("DELETE FROM mentorship_requests WHERE user_id = ?", id),
      p("DELETE FROM intro_requests WHERE user_id = ?", id),
      p("DELETE FROM care_requests WHERE user_id = ?", id),
      p("DELETE FROM exports WHERE user_id = ?", id),
      p("UPDATE announcements SET author_id = NULL WHERE author_id = ?", id),
      p("UPDATE settings SET updated_by = NULL WHERE updated_by = ?", id),
      p("UPDATE audit_log SET actor_id = NULL WHERE actor_id = ?", id),
      p("DELETE FROM users WHERE id = ?", id),
      auditStmt(env.DB, { actorId: null, action: "account_deleted", entity: "user", entityId: id, detail: { r2Objects: r2.length } }),
    ]);
    done.push(id);
  }
  return { job: "runDeletions", deleted: done.length, failed: failed.length, clerkChecked: clerkReady };
}
