import { Hono } from "hono";
import type { AppEnv } from "../env";
import { ApiError, clientIp, requireConfigured } from "../lib/http";
import { decodeCardToken, formatMemberNo } from "../lib/card-token";

export const verifyRoutes = new Hono<AppEnv>();

type MemberHit = { member_no: number; since: string; card_status: string; card_version: number; full_name: string | null; preferred_name: string | null };

export function displayName(full: string | null, preferred: string | null) {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  const first = preferred?.trim() || parts[0] || "Member";
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

/**
 * GET /api/v1/verify/:token — no auth (§2.10, §3.7). Rate limit and member lookup share one D1 round trip;
 * the per-day check counter is written after the response (counts only: no IP or venue stored).
 */
verifyRoutes.get("/verify/:token", async (c) => {
  requireConfigured(c.env, "card");
  c.header("Cache-Control", "no-store");
  const decoded = await decodeCardToken(c.req.param("token"), c.env.CARD_TOKEN_SECRET!);
  const now = Date.now();
  const windowStart = new Date(now - 60_000).toISOString();
  const bucket = `verify:${clientIp(c)}`;
  const DB = c.env.DB;
  const [rl, hit] = await DB.batch([
    DB.prepare(
      `INSERT INTO rate_limits (bucket, count, window_start) VALUES (?1, 1, ?2)
       ON CONFLICT(bucket) DO UPDATE SET
         count = CASE WHEN rate_limits.window_start < ?3 THEN 1 ELSE rate_limits.count + 1 END,
         window_start = CASE WHEN rate_limits.window_start < ?3 THEN ?2 ELSE rate_limits.window_start END
       RETURNING count, window_start`,
    ).bind(bucket, new Date(now).toISOString(), windowStart),
    DB.prepare(
      `SELECT m.member_no, m.since, m.card_status, m.card_version, u.full_name, u.preferred_name
       FROM members m JOIN users u ON u.id = m.user_id WHERE m.member_no = ?`,
    ).bind(decoded?.memberNo ?? -1),
  ]);
  const limit = (rl.results[0] as { count: number; window_start: string } | undefined) ?? { count: 0, window_start: "" };
  if (limit.count > c.env.RATE_VERIFY_PER_MINUTE) {
    const retry = Math.max(1, Math.ceil((Date.parse(limit.window_start) + 60_000 - now) / 1000));
    throw new ApiError(429, "rate_limited", "Too many checks. Wait a minute.", undefined, retry);
  }
  const m = hit.results[0] as MemberHit | undefined;
  const checkedAt = new Date(now).toISOString();
  if (!decoded || !m) return c.json({ result: "invalid", checkedAt });
  c.executionCtx.waitUntil(
    DB.prepare(
      "INSERT INTO card_checks (member_no, day, count) VALUES (?, ?, 1) ON CONFLICT(member_no, day) DO UPDATE SET count = count + 1",
    )
      .bind(m.member_no, checkedAt.slice(0, 10))
      .run(),
  );
  const base = {
    displayName: displayName(m.full_name, m.preferred_name),
    memberSince: Number(m.since.slice(0, 4)),
    memberNo: formatMemberNo(m.member_no, c.env.CARD_NUMBER_PREFIX, c.env.CARD_NUMBER_PADDING),
    checkedAt,
  };
  if (decoded.version !== m.card_version) return c.json({ result: "replaced", checkedAt });
  if (m.card_status !== "active") return c.json({ result: "suspended", checkedAt });
  return c.json({ result: "valid", ...base });
});
