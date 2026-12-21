import { Hono } from "hono";
import type { AppEnv, Ctx, UserRow } from "../env";
import { requireRoles, requireUser } from "../auth";
import { ApiError, Check, E164, conflict, notFound, readJson } from "../lib/http";
import { all, nowIso, one, parseJson, stmt, ulid } from "../lib/db";
import { loadSettings, zipInRegion, type Settings } from "../lib/settings";
import { audit } from "../lib/audit";
import { verifyTurnstile } from "../lib/guards";
import { sendEmail } from "../lib/email";
import { bucket, keys, readUpload, uploadTypes } from "../lib/files";

export type ApplicationRow = {
  id: string;
  user_id: string;
  status: "draft" | "submitted" | "needs_info" | "approved" | "declined" | "waitlisted" | "expired";
  step: number;
  answers_json: string;
  protocol_accepted_at: string | null;
  docs_consent_at: string | null;
  submitted_at: string | null;
  decided_at: string | null;
  decided_by: string | null;
  note_to_applicant: string | null;
  internal_note: string | null;
  created_at: string;
  updated_at: string;
};

export type DocRow = {
  id: string;
  application_id: string;
  kind: "release_certificate" | "lone_soldier_certificate" | "other";
  r2_key: string;
  filename: string;
  content_type: string;
  bytes: number;
  uploaded_at: string;
  deleted_at: string | null;
};

export type Answers = {
  fullName?: string;
  preferredName?: string;
  phone?: string;
  city?: string;
  zip?: string;
  instagram?: string;
  releaseYear?: number;
  unit?: string;
  loneSoldier?: boolean;
  honorable?: boolean;
  helps?: string[];
  dietary?: string;
};

export const HELPS = ["community", "mentor", "work", "talk"] as const;
const MIN_YEAR = 1990;

/** Field rules shared by draft saves (partial) and submit (complete). */
function checkAnswers(body: Record<string, unknown>, complete: boolean): { answers: Answers; fields: Record<string, string> } {
  const v = new Check(body);
  const thisYear = new Date().getUTCFullYear();
  const a: Answers = {};
  const has = (k: string) => complete || k in body;
  if (has("fullName")) a.fullName = v.str("fullName", { required: true, max: 120, message: "Enter your full name." }) ?? undefined;
  if (has("preferredName")) a.preferredName = v.str("preferredName", { max: 60 }) ?? undefined;
  if (has("phone")) a.phone = v.str("phone", { max: 16, pattern: E164, message: "Use international format, for example +12125550123." }) ?? undefined;
  if (has("city")) a.city = v.str("city", { required: true, max: 80, message: "Enter your city." }) ?? undefined;
  if (has("zip")) a.zip = v.str("zip", { required: true, pattern: /^\d{5}$/, message: "Enter a 5-digit ZIP code." }) ?? undefined;
  if (has("instagram")) a.instagram = v.str("instagram", { max: 31, pattern: /^@?[A-Za-z0-9._]{1,30}$/, message: "Enter an Instagram handle like @name." }) ?? undefined;
  if (has("releaseYear")) a.releaseYear = v.int("releaseYear", { min: MIN_YEAR, max: thisYear, required: true }) ?? undefined;
  if (has("unit")) a.unit = v.str("unit", { max: 80 }) ?? undefined;
  for (const k of ["loneSoldier", "honorable"] as const) {
    if (!has(k)) continue;
    if (typeof body[k] === "boolean") a[k] = body[k] as boolean;
    else v.fail(k, "Choose yes or no.");
  }
  if (has("helps")) {
    const h = Array.isArray(body.helps) ? (body.helps as unknown[]) : [];
    if (h.some((x) => !(HELPS as readonly unknown[]).includes(x))) v.fail("helps", "Choose from the listed options.");
    else if (complete && !h.length) v.fail("helps", "Choose at least one.");
    else a.helps = h as string[];
  }
  if (has("dietary")) a.dietary = v.str("dietary", { max: 120 }) ?? undefined;
  return { answers: a, fields: v.fields };
}

export type Eligibility = { ok: true } | { ok: false; branch: "outside_region" | "ineligible"; message: string };

export function eligibility(a: Answers, s: Settings): Eligibility {
  if (a.zip && !zipInRegion(a.zip, s["region.zipPrefixes"]))
    return { ok: false, branch: "outside_region", message: "We're launching in New York first. Join the list and we'll reach out when we open near you." };
  if (a.loneSoldier === false && s["eligibility.mode"] === "lone_soldier_only")
    return { ok: false, branch: "ineligible", message: "The founding cohort is open to released lone soldiers." };
  if (a.honorable === false) return { ok: false, branch: "ineligible", message: "Membership is open to soldiers released honorably." };
  return { ok: true };
}

const requiredKinds = (s: Settings): DocRow["kind"][] =>
  s["eligibility.mode"] === "lone_soldier_only" ? ["release_certificate", "lone_soldier_certificate"] : ["release_certificate"];

async function getApp(c: Ctx, userId: string) {
  return one<ApplicationRow>(c.env.DB, "SELECT * FROM applications WHERE user_id = ?", userId);
}

async function ensureDraft(c: Ctx, user: UserRow): Promise<ApplicationRow> {
  const existing = await getApp(c, user.id);
  if (existing) return existing;
  const now = nowIso();
  const id = ulid();
  await c.env.DB.batch([
    stmt(c.env.DB, "INSERT INTO applications (id, user_id, status, step, created_at, updated_at) VALUES (?, ?, 'draft', 1, ?, ?) ON CONFLICT(user_id) DO NOTHING", id, user.id, now, now),
    audit(c, { actorId: user.id, action: "application_created", entity: "application", entityId: id }),
  ]);
  return (await getApp(c, user.id))!;
}

async function view(c: Ctx, user: UserRow, app: ApplicationRow) {
  const [docs, replies, s] = await Promise.all([
    all<DocRow>(c.env.DB, "SELECT * FROM application_documents WHERE application_id = ? ORDER BY uploaded_at", app.id),
    all<{ id: string; author: string; body: string; created_at: string }>(
      c.env.DB,
      "SELECT id, author, body, created_at FROM application_replies WHERE application_id = ? ORDER BY created_at",
      app.id,
    ),
    loadSettings(c.env.DB),
  ]);
  const answers = parseJson<Answers>(app.answers_json, {});
  return {
    application: {
      id: app.id,
      status: app.status,
      step: app.step,
      answers,
      protocolAccepted: !!app.protocol_accepted_at,
      docsConsent: !!app.docs_consent_at,
      createdAt: app.created_at,
      submittedAt: app.submitted_at,
      decidedAt: app.decided_at,
      noteToApplicant: app.note_to_applicant,
      eligibility: eligibility(answers, s),
    },
    documents: docs
      .filter((d) => !d.deleted_at)
      .map((d) => ({ id: d.id, kind: d.kind, filename: d.filename, bytes: d.bytes, contentType: d.content_type, uploadedAt: d.uploaded_at })),
    replies: replies.map((r) => ({ id: r.id, author: r.author, body: r.body, createdAt: r.created_at })),
    email: user.email,
    isMember: parseJson<string[]>(user.roles, []).includes("member"),
    requiredDocuments: requiredKinds(s),
    reviewSlaDays: s["applications.reviewSlaDays"],
    infoRequestExpiryDays: s["applications.infoRequestExpiryDays"],
    regionName: s["region.name"],
  };
}

export const applicantRoutes = new Hono<AppEnv>();
applicantRoutes.use("/applications/me", requireRoles("applicant", "member"));
applicantRoutes.use("/applications/me/*", requireRoles("applicant", "member"));

applicantRoutes.get("/applications/me", async (c) => {
  const { row } = await requireUser(c);
  const app = await ensureDraft(c, row);
  c.header("Cache-Control", "no-store");
  return c.json(await view(c, row, app));
});

applicantRoutes.put("/applications/me", async (c) => {
  const { row } = await requireUser(c);
  const app = await ensureDraft(c, row);
  if (app.status !== "draft") throw conflict("not_draft", "This application has already been submitted.");
  const body = await readJson(c);
  const { answers, fields } = checkAnswers(body, false);
  const step = typeof body.step === "number" && body.step >= 1 && body.step <= 5 ? Math.floor(body.step) : app.step;
  if (Object.keys(fields).length) throw new ApiError(400, "validation_failed", "Some fields need attention.", fields);
  const merged = { ...parseJson<Answers>(app.answers_json, {}), ...answers };
  for (const k of Object.keys(answers) as (keyof Answers)[]) if (answers[k] === undefined) delete merged[k];
  const now = nowIso();
  const protocol = body.protocolAccepted === true ? (app.protocol_accepted_at ?? now) : body.protocolAccepted === false ? null : app.protocol_accepted_at;
  const consent = body.docsConsent === true ? (app.docs_consent_at ?? now) : body.docsConsent === false ? null : app.docs_consent_at;
  await c.env.DB.batch([
    stmt(
      c.env.DB,
      "UPDATE applications SET answers_json = ?, step = ?, protocol_accepted_at = ?, docs_consent_at = ?, updated_at = ? WHERE id = ? AND status = 'draft'",
      JSON.stringify(merged),
      step,
      protocol,
      consent,
      now,
      app.id,
    ),
    stmt(
      c.env.DB,
      `UPDATE users SET full_name = COALESCE(?, full_name), preferred_name = COALESCE(?, preferred_name), phone = COALESCE(?, phone),
        zip = COALESCE(?, zip), instagram = COALESCE(?, instagram), dietary = COALESCE(?, dietary), updated_at = ? WHERE id = ?`,
      merged.fullName ?? null,
      merged.preferredName ?? null,
      merged.phone ?? null,
      merged.zip ?? null,
      merged.instagram ?? null,
      merged.dietary ?? null,
      now,
      row.id,
    ),
    audit(c, { actorId: row.id, action: "application_draft_saved", entity: "application", entityId: app.id, detail: { step } }),
  ]);
  return c.json(await view(c, row, (await getApp(c, row.id))!));
});

const DOC_KINDS = ["release_certificate", "lone_soldier_certificate", "other"] as const;

applicantRoutes.post("/applications/me/documents", async (c) => {
  const { row } = await requireUser(c);
  const app = await ensureDraft(c, row);
  if (app.status !== "draft" && app.status !== "needs_info") throw conflict("not_editable", "Documents can't be changed now.");
  const files = bucket(c.env);
  const { upload, fields } = await readUpload(c, {
    allowed: uploadTypes(c.env),
    maxBytes: c.env.UPLOAD_MAX_BYTES,
    tooBig: "That file is over 10 MB",
    badType: "Upload a PDF, JPEG, PNG or HEIC file",
  });
  const kind = (DOC_KINDS as readonly string[]).includes(fields.kind ?? "") ? (fields.kind as DocRow["kind"]) : null;
  if (!kind) throw new ApiError(400, "validation_failed", "Say which document this is.", { kind: "Choose a document slot." });
  const id = ulid();
  const key = keys.applicationDoc(app.id, id);
  await files.put(key, upload.bytes, { httpMetadata: { contentType: upload.type } });
  const replaced = kind === "other" ? [] : await all<DocRow>(c.env.DB, "SELECT * FROM application_documents WHERE application_id = ? AND kind = ? AND deleted_at IS NULL", app.id, kind);
  const now = nowIso();
  await c.env.DB.batch([
    stmt(
      c.env.DB,
      "INSERT INTO application_documents (id, application_id, kind, r2_key, filename, content_type, bytes, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      app.id,
      kind,
      key,
      upload.filename,
      upload.type,
      upload.size,
      now,
    ),
    ...replaced.map((d) => stmt(c.env.DB, "DELETE FROM application_documents WHERE id = ?", d.id)),
    audit(c, { actorId: row.id, action: "document_uploaded", entity: "application", entityId: app.id, detail: { docId: id, kind, bytes: upload.size } }),
  ]);
  if (replaced.length) await files.delete(replaced.map((d) => d.r2_key));
  return c.json({ document: { id, kind, filename: upload.filename, bytes: upload.size, contentType: upload.type, uploadedAt: now } }, 201);
});

applicantRoutes.delete("/applications/me/documents/:docId", async (c) => {
  const { row } = await requireUser(c);
  const app = await getApp(c, row.id);
  if (!app) throw notFound("Application");
  if (app.status !== "draft" && app.status !== "needs_info") throw conflict("not_editable", "Documents can't be changed now.");
  const doc = await one<DocRow>(c.env.DB, "SELECT * FROM application_documents WHERE id = ? AND application_id = ? AND deleted_at IS NULL", c.req.param("docId"), app.id);
  if (!doc) throw notFound("Document");
  await bucket(c.env).delete(doc.r2_key);
  await c.env.DB.batch([
    stmt(c.env.DB, "DELETE FROM application_documents WHERE id = ?", doc.id),
    audit(c, { actorId: row.id, action: "document_removed", entity: "application", entityId: app.id, detail: { docId: doc.id, kind: doc.kind } }),
  ]);
  return c.json({ ok: true });
});

applicantRoutes.post("/applications/me/submit", async (c) => {
  const { row } = await requireUser(c);
  const app = await getApp(c, row.id);
  if (!app) throw notFound("Application");
  if (app.status !== "draft") throw conflict("already_submitted", "This application was already submitted.");
  const body = await readJson(c);
  const s = await loadSettings(c.env.DB);
  const answersNow = parseJson<Record<string, unknown>>(app.answers_json, {});
  const { answers, fields } = checkAnswers(answersNow, true);
  if (!app.protocol_accepted_at) fields.protocolAccepted = "Agree to the Mission Protocol to continue.";
  if (!app.docs_consent_at) fields.docsConsent = "Consent to document storage to continue.";
  const docs = await all<DocRow>(c.env.DB, "SELECT kind FROM application_documents WHERE application_id = ? AND deleted_at IS NULL", app.id);
  for (const k of requiredKinds(s)) if (!docs.some((d) => d.kind === k)) fields[k] = "Upload this document.";
  if (Object.keys(fields).length) throw new ApiError(400, "validation_failed", "Some steps are incomplete.", fields);
  const elig = eligibility(answers, s);
  if (!elig.ok) throw conflict(elig.branch, elig.message);
  await verifyTurnstile(c, body.turnstileToken);
  const now = nowIso();
  const res = await c.env.DB.batch([
    stmt(c.env.DB, "UPDATE applications SET status = 'submitted', submitted_at = ?, updated_at = ? WHERE id = ? AND status = 'draft'", now, now, app.id),
    audit(c, { actorId: row.id, action: "application_submitted", entity: "application", entityId: app.id }),
  ]);
  if (!res[0].meta.changes) throw conflict("already_submitted", "This application was already submitted.");
  const statusUrl = `https://${c.env.SITE_DOMAIN}/status/`;
  c.executionCtx.waitUntil(
    Promise.all([
      sendEmail(c.env, {
        template: "application_received",
        entityId: app.id,
        to: row.email,
        recipientUserId: row.id,
        data: { name: answers.preferredName || answers.fullName || "there", slaDays: s["applications.reviewSlaDays"], statusUrl },
      }),
      sendEmail(c.env, { template: "staff_new_application", entityId: app.id, to: s["inbox.membership"], data: { url: `https://${c.env.SITE_DOMAIN}/admin/applications` } }),
    ]),
  );
  return c.json({ ok: true, submittedAt: now, email: row.email, reviewSlaDays: s["applications.reviewSlaDays"] });
});

applicantRoutes.post("/applications/me/replies", async (c) => {
  const { row } = await requireUser(c);
  const app = await getApp(c, row.id);
  if (!app) throw notFound("Application");
  if (app.status !== "needs_info") throw conflict("not_waiting", "There's no open question on this application.");
  const v = new Check(await readJson(c));
  const text = v.str("body", { required: true, max: 2000, message: "Write a reply." });
  v.done();
  const now = nowIso();
  await c.env.DB.batch([
    stmt(c.env.DB, "INSERT INTO application_replies (id, application_id, author, body, created_at) VALUES (?, ?, 'applicant', ?, ?)", ulid(), app.id, text, now),
    stmt(c.env.DB, "UPDATE applications SET status = 'submitted', updated_at = ? WHERE id = ? AND status = 'needs_info'", now, app.id),
    audit(c, { actorId: row.id, action: "application_reply", entity: "application", entityId: app.id }),
  ]);
  return c.json(await view(c, row, (await getApp(c, row.id))!));
});

applicantRoutes.post("/applications/me/restart", async (c) => {
  const { row } = await requireUser(c);
  const app = await getApp(c, row.id);
  if (!app) throw notFound("Application");
  if (app.status !== "expired") throw conflict("not_expired", "Only an expired application can be restarted.");
  const now = nowIso();
  await c.env.DB.batch([
    stmt(
      c.env.DB,
      `UPDATE applications SET status = 'draft', step = 1, submitted_at = NULL, decided_at = NULL, decided_by = NULL,
        note_to_applicant = NULL, internal_note = NULL, updated_at = ? WHERE id = ? AND status = 'expired'`,
      now,
      app.id,
    ),
    audit(c, { actorId: row.id, action: "application_restarted", entity: "application", entityId: app.id }),
  ]);
  return c.json(await view(c, row, (await getApp(c, row.id))!));
});

export { requiredKinds };
