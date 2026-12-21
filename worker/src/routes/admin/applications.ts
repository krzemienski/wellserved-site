import { Hono } from "hono";
import type { AppEnv, Role } from "../../env";
import { requireRoles, requireUser, parseRoles } from "../../auth";
import { ApiError, Check, conflict, notFound, readJson } from "../../lib/http";
import { all, nowIso, one, parseJson, stmt, ulid } from "../../lib/db";
import { loadSettings, zipInRegion } from "../../lib/settings";
import { writeAudit } from "../../lib/audit";
import { sendEmail } from "../../lib/email";
import { bucket, streamObject } from "../../lib/files";
import { formatMemberNo } from "../../lib/card-token";
import type { Answers, ApplicationRow, DocRow } from "../applications";

export const adminApplications = new Hono<AppEnv>();
adminApplications.use("*", requireRoles("verifier", "admin"));

const STATUSES = ["submitted", "needs_info", "approved", "declined", "waitlisted", "expired"] as const;

adminApplications.get("/", async (c) => {
  const status = (STATUSES as readonly string[]).includes(c.req.query("status") ?? "") ? c.req.query("status")! : "submitted";
  const s = await loadSettings(c.env.DB);
  const rows = await all<ApplicationRow & { email: string; doc_count: number }>(
    c.env.DB,
    `SELECT a.*, u.email, (SELECT count(*) FROM application_documents d WHERE d.application_id = a.id AND d.deleted_at IS NULL) AS doc_count
     FROM applications a JOIN users u ON u.id = a.user_id WHERE a.status = ? ORDER BY COALESCE(a.submitted_at, a.updated_at) LIMIT 500`,
    status,
  );
  const counts = await all<{ status: string; n: number }>(c.env.DB, "SELECT status, count(*) n FROM applications WHERE status != 'draft' GROUP BY status");
  // G2: share of submitted applications decided within 7 calendar days (pending ones older than 7 days count as misses).
  const g2 = await one<{ within: number; total: number }>(
    c.env.DB,
    `SELECT
       SUM(CASE WHEN decided_at IS NOT NULL AND julianday(decided_at) - julianday(submitted_at) <= 7 THEN 1 ELSE 0 END) AS within,
       SUM(CASE WHEN decided_at IS NOT NULL OR julianday('now') - julianday(submitted_at) > 7 THEN 1 ELSE 0 END) AS total
     FROM applications WHERE submitted_at IS NOT NULL`,
  );
  const now = Date.now();
  return c.json({
    status,
    counts: Object.fromEntries(counts.map((r) => [r.status, r.n])),
    g2: { decidedWithin7Days: g2?.within ?? 0, total: g2?.total ?? 0, pct: g2?.total ? Math.round(((g2.within ?? 0) / g2.total) * 100) : null },
    applications: rows.map((a) => {
      const ans = parseJson<Answers>(a.answers_json, {});
      return {
        id: a.id,
        applicant: ans.fullName ?? a.email,
        email: a.email,
        submittedAt: a.submitted_at,
        daysWaiting: a.submitted_at && !a.decided_at ? Math.floor((now - Date.parse(a.submitted_at)) / 86_400_000) : null,
        region: ans.zip ? `${ans.city ?? ""} ${ans.zip}`.trim() : null,
        inRegion: ans.zip ? zipInRegion(ans.zip, s["region.zipPrefixes"]) : null,
        loneSoldier: ans.loneSoldier ?? null,
        honorable: ans.honorable ?? null,
        releaseYear: ans.releaseYear ?? null,
        documents: a.doc_count,
        status: a.status,
      };
    }),
  });
});

adminApplications.get("/:id", async (c) => {
  const app = await one<ApplicationRow & { email: string; decider: string | null }>(
    c.env.DB,
    `SELECT a.*, u.email, d.full_name AS decider FROM applications a JOIN users u ON u.id = a.user_id
     LEFT JOIN users d ON d.id = a.decided_by WHERE a.id = ?`,
    c.req.param("id"),
  );
  if (!app) throw notFound("Application");
  const [docs, replies] = await Promise.all([
    all<DocRow>(c.env.DB, "SELECT * FROM application_documents WHERE application_id = ? ORDER BY uploaded_at", app.id),
    all<{ id: string; author: string; body: string; created_at: string }>(c.env.DB, "SELECT * FROM application_replies WHERE application_id = ? ORDER BY created_at", app.id),
  ]);
  const user = await requireUser(c);
  await writeAudit(c, { actorId: user.row.id, action: "application_viewed", entity: "application", entityId: app.id });
  return c.json({
    application: {
      id: app.id,
      status: app.status,
      email: app.email,
      answers: parseJson<Answers>(app.answers_json, {}),
      protocolAcceptedAt: app.protocol_accepted_at,
      docsConsentAt: app.docs_consent_at,
      submittedAt: app.submitted_at,
      decidedAt: app.decided_at,
      decidedBy: app.decider,
      noteToApplicant: app.note_to_applicant,
      internalNote: app.internal_note,
    },
    documents: docs.map((d) => ({ id: d.id, kind: d.kind, filename: d.filename, contentType: d.content_type, bytes: d.bytes, uploadedAt: d.uploaded_at, deletedAt: d.deleted_at })),
    replies: replies.map((r) => ({ id: r.id, author: r.author, body: r.body, createdAt: r.created_at })),
  });
});

adminApplications.get("/:id/documents/:docId", async (c) => {
  const doc = await one<DocRow>(c.env.DB, "SELECT * FROM application_documents WHERE id = ? AND application_id = ?", c.req.param("docId"), c.req.param("id"));
  if (!doc) throw notFound("Document");
  if (doc.deleted_at) throw new ApiError(410, "deleted_by_retention", `Deleted on ${doc.deleted_at.slice(0, 10)} per retention policy`);
  const obj = await bucket(c.env).get(doc.r2_key);
  if (!obj) throw notFound("Document file");
  const user = await requireUser(c);
  await writeAudit(c, { actorId: user.row.id, action: "document_viewed", entity: "application", entityId: doc.application_id, detail: { docId: doc.id, kind: doc.kind } });
  return streamObject(obj, doc.filename, doc.content_type, "no-store");
});

const DECISIONS = ["approve", "request_info", "decline", "waitlist"] as const;

adminApplications.post("/:id/decision", async (c) => {
  const staff = await requireUser(c);
  const body = await readJson(c);
  const v = new Check(body);
  const decision = v.oneOf("decision", DECISIONS);
  const note = v.str("noteToApplicant", { max: 500, required: decision === "request_info", message: "Write what you need from the applicant." });
  const internal = v.str("internalNote", { max: 1000 });
  v.done();
  const id = c.req.param("id");
  const app = await one<ApplicationRow & { email: string }>(c.env.DB, "SELECT a.*, u.email FROM applications a JOIN users u ON u.id = a.user_id WHERE a.id = ?", id);
  if (!app) throw notFound("Application");
  const stamp = nowIso();
  const DB = c.env.DB;
  const mine = `EXISTS (SELECT 1 FROM applications WHERE id = ? AND decided_by = ? AND updated_at = ?)`;
  const newStatus = { approve: "approved", request_info: "needs_info", decline: "declined", waitlist: "waitlisted" }[decision!];
  const decides = decision !== "request_info";
  const stmts = [
    stmt(
      DB,
      `UPDATE applications SET status = ?, decided_at = CASE WHEN ? THEN ? ELSE decided_at END, decided_by = ?, note_to_applicant = ?,
        internal_note = COALESCE(?, internal_note), updated_at = ? WHERE id = ? AND status = 'submitted'`,
      newStatus,
      decides ? 1 : 0,
      stamp,
      staff.row.id,
      note,
      internal,
      stamp,
      id,
    ),
  ];
  const owner = await one<{ roles: string }>(DB, "SELECT roles FROM users WHERE id = ?", app.user_id);
  if (decision === "approve") {
    const roles = [...new Set([...parseRoles(owner?.roles ?? "[]").filter((r) => r !== "applicant"), "member" as Role])];
    stmts.push(
      stmt(
        DB,
        `INSERT INTO members (user_id, member_no, since, card_status, card_version)
         SELECT ?, (SELECT COALESCE(MAX(member_no), 0) + 1 FROM members), ?, 'active', 1
         WHERE ${mine} AND NOT EXISTS (SELECT 1 FROM members WHERE user_id = ?)`,
        app.user_id,
        stamp,
        id,
        staff.row.id,
        stamp,
        app.user_id,
      ),
      stmt(DB, `INSERT INTO card_events (id, user_id, kind, actor_id, created_at) SELECT ?, ?, 'issued', ?, ? WHERE ${mine}`, ulid(), app.user_id, staff.row.id, stamp, id, staff.row.id, stamp),
      stmt(DB, `UPDATE users SET roles = ?, updated_at = ? WHERE id = ? AND ${mine}`, JSON.stringify(roles), stamp, app.user_id, id, staff.row.id, stamp),
    );
  }
  if (decision === "request_info")
    stmts.push(stmt(DB, `INSERT INTO application_replies (id, application_id, author, body, created_at) SELECT ?, ?, 'staff', ?, ? WHERE ${mine}`, ulid(), id, note, stamp, id, staff.row.id, stamp));
  const res = await DB.batch(stmts);
  if (!res[0].meta.changes) {
    const now = await one<{ status: string; decided_at: string | null; updated_at: string; name: string | null; email: string | null }>(
      DB,
      "SELECT a.status, a.decided_at, a.updated_at, u.full_name AS name, u.email FROM applications a LEFT JOIN users u ON u.id = a.decided_by WHERE a.id = ?",
      id,
    );
    const at = new Intl.DateTimeFormat("en-US", { timeZone: c.env.EVENTS_TIMEZONE, dateStyle: "medium", timeStyle: "short" }).format(new Date(now?.decided_at ?? now?.updated_at ?? stamp));
    throw conflict("already_decided", `Already decided by ${now?.name ?? now?.email ?? "another reviewer"} at ${at}`);
  }
  await writeAudit(c, { actorId: staff.row.id, action: `application_${decision}`, entity: "application", entityId: id, detail: { status: newStatus } });
  let memberNo: string | null = null;
  if (decision === "approve") {
    const m = await one<{ member_no: number }>(DB, "SELECT member_no FROM members WHERE user_id = ?", app.user_id);
    memberNo = m ? formatMemberNo(m.member_no, c.env.CARD_NUMBER_PREFIX, c.env.CARD_NUMBER_PADDING) : null;
    await writeAudit(c, { actorId: staff.row.id, action: "card_issued", entity: "member", entityId: app.user_id, detail: { memberNo } });
  }
  const ans = parseJson<Answers>(app.answers_json, {});
  const name = ans.preferredName || ans.fullName || "there";
  const statusUrl = `https://${c.env.SITE_DOMAIN}/status/`;
  const mail =
    decision === "approve"
      ? sendEmail(c.env, { template: "application_approved", entityId: id, to: app.email, recipientUserId: app.user_id, data: { name, memberNo: memberNo ?? "", statusUrl } })
      : decision === "request_info"
        ? sendEmail(c.env, { template: "application_needs_info", entityId: `${id}:${stamp}`, to: app.email, recipientUserId: app.user_id, data: { name, message: note!, statusUrl } })
        : decision === "decline"
          ? sendEmail(c.env, { template: "application_declined", entityId: id, to: app.email, recipientUserId: app.user_id, data: { name, note, contactUrl: `https://${c.env.SITE_DOMAIN}/contact/` } })
          : sendEmail(c.env, { template: "waitlist_joined", entityId: id, to: app.email, recipientUserId: app.user_id, data: { city: ans.city ?? null } });
  if (mail) c.executionCtx.waitUntil(mail);
  return c.json({ ok: true, status: newStatus, memberNo });
});

