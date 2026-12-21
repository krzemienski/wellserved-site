import type { Env } from "../env";
import { all, daysAgoIso, nowIso } from "../lib/db";
import { loadSettings } from "../lib/settings";
import { auditStmt } from "../lib/audit";

const DECIDED = "('approved','declined','waitlisted')";

async function deleteObjects(env: Env, keys: string[]) {
  if (!keys.length || !env.FILES) return;
  for (let i = 0; i < keys.length; i += 1000) await env.FILES.delete(keys.slice(i, i + 1000));
}

/** Documents of applications decided more than documents.retentionDaysAfterDecision days ago (§3.8, G6). */
export async function purgeDecidedDocuments(env: Env) {
  const s = await loadSettings(env.DB);
  const cutoff = daysAgoIso(s["documents.retentionDaysAfterDecision"]);
  const docs = await all<{ id: string; r2_key: string; application_id: string }>(
    env.DB,
    `SELECT d.id, d.r2_key, d.application_id FROM application_documents d JOIN applications a ON a.id = d.application_id
     WHERE d.deleted_at IS NULL AND a.status IN ${DECIDED} AND a.decided_at < ?`,
    cutoff,
  );
  await deleteObjects(env, docs.map((d) => d.r2_key));
  const now = nowIso();
  if (docs.length)
    await env.DB.batch([
      ...docs.map((d) => env.DB.prepare("UPDATE application_documents SET deleted_at = ? WHERE id = ?").bind(now, d.id)),
      auditStmt(env.DB, { actorId: null, action: "retention_documents_deleted", entity: "application_document", detail: { count: docs.length } }),
    ]);
  return { job: "purgeDecidedDocuments", deleted: docs.length };
}

/** needs_info applications with no applicant reply for applications.infoRequestExpiryDays → expired; their documents are deleted. */
export async function expireInfoRequests(env: Env) {
  const s = await loadSettings(env.DB);
  const cutoff = daysAgoIso(s["applications.infoRequestExpiryDays"]);
  const apps = await all<{ id: string }>(
    env.DB,
    `SELECT a.id FROM applications a WHERE a.status = 'needs_info'
     AND COALESCE((SELECT MAX(created_at) FROM application_replies r WHERE r.application_id = a.id AND r.author = 'staff'), a.updated_at) < ?`,
    cutoff,
  );
  if (!apps.length) return { job: "expireInfoRequests", expired: 0 };
  const ids = apps.map((a) => a.id);
  const ph = ids.map(() => "?").join(",");
  const docs = await all<{ id: string; r2_key: string }>(env.DB, `SELECT id, r2_key FROM application_documents WHERE deleted_at IS NULL AND application_id IN (${ph})`, ...ids);
  await deleteObjects(env, docs.map((d) => d.r2_key));
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(`UPDATE applications SET status = 'expired', updated_at = ? WHERE status = 'needs_info' AND id IN (${ph})`).bind(now, ...ids),
    env.DB.prepare(`UPDATE application_documents SET deleted_at = ? WHERE deleted_at IS NULL AND application_id IN (${ph})`).bind(now, ...ids),
    ...ids.map((id) => auditStmt(env.DB, { actorId: null, action: "application_expired", entity: "application", entityId: id })),
  ]);
  return { job: "expireInfoRequests", expired: ids.length, documentsDeleted: docs.length };
}

/** Drafts untouched for applications.maxDraftAgeDays are removed with their documents (the account stays). */
export async function deleteStaleDrafts(env: Env) {
  const s = await loadSettings(env.DB);
  const cutoff = daysAgoIso(s["applications.maxDraftAgeDays"]);
  const apps = await all<{ id: string }>(env.DB, "SELECT id FROM applications WHERE status = 'draft' AND updated_at < ?", cutoff);
  if (!apps.length) return { job: "deleteStaleDrafts", deleted: 0 };
  const ids = apps.map((a) => a.id);
  const ph = ids.map(() => "?").join(",");
  const docs = await all<{ r2_key: string }>(env.DB, `SELECT r2_key FROM application_documents WHERE application_id IN (${ph})`, ...ids);
  await deleteObjects(env, docs.map((d) => d.r2_key));
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM application_documents WHERE application_id IN (${ph})`).bind(...ids),
    env.DB.prepare(`DELETE FROM application_replies WHERE application_id IN (${ph})`).bind(...ids),
    env.DB.prepare(`DELETE FROM applications WHERE status = 'draft' AND id IN (${ph})`).bind(...ids),
    auditStmt(env.DB, { actorId: null, action: "retention_drafts_deleted", entity: "application", detail: { count: ids.length } }),
  ]);
  return { job: "deleteStaleDrafts", deleted: ids.length };
}

/**
 * G6 check, logged with the job: R2 objects under applications/ whose application was decided more than the
 * retention window ago (must be 0), plus the D1 view of the same set.
 */
export async function g6Check(env: Env) {
  const s = await loadSettings(env.DB);
  const cutoff = daysAgoIso(s["documents.retentionDaysAfterDecision"]);
  const stale = await all<{ id: string }>(env.DB, `SELECT id FROM applications WHERE status IN ${DECIDED} AND decided_at < ?`, cutoff);
  const staleIds = new Set(stale.map((a) => a.id));
  const d1Rows = await all<{ n: number }>(
    env.DB,
    `SELECT count(*) AS n FROM application_documents d JOIN applications a ON a.id = d.application_id
     WHERE d.deleted_at IS NULL AND a.status IN ${DECIDED} AND a.decided_at < ?`,
    cutoff,
  );
  let r2Objects: number | null = null;
  if (env.FILES) {
    r2Objects = 0;
    let cursor: string | undefined;
    do {
      const page = await env.FILES.list({ prefix: "applications/", cursor, limit: 1000 });
      for (const o of page.objects) if (staleIds.has(o.key.split("/")[1])) r2Objects++;
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return { job: "g6Check", staleR2Objects: r2Objects, staleD1Rows: d1Rows[0]?.n ?? 0, pass: (r2Objects ?? 0) === 0 && (d1Rows[0]?.n ?? 0) === 0, r2Checked: !!env.FILES };
}
