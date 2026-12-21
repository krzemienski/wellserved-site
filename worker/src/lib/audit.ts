import type { Ctx } from "../env";
import { ipCountry } from "./http";
import { nowIso, stmt, ulid } from "./db";

export type AuditEntry = {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  detail?: Record<string, unknown>;
};

/** Returns a prepared statement so callers can put the audit row in the same batch as the write it describes. */
export function auditStmt(db: D1Database, e: AuditEntry, country: string | null = null) {
  return stmt(
    db,
    "INSERT INTO audit_log (id, at, actor_id, action, entity, entity_id, ip_country, detail_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ulid(),
    nowIso(),
    e.actorId,
    e.action,
    e.entity,
    e.entityId ?? null,
    country,
    e.detail ? JSON.stringify(e.detail) : null,
  );
}

export function audit(c: Ctx, e: AuditEntry) {
  return auditStmt(c.env.DB, e, ipCountry(c));
}

export async function writeAudit(c: Ctx, e: AuditEntry) {
  await audit(c, e).run();
}
