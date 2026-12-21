import type { Ctx } from "../env";
import { ApiError, clientIp, requireConfigured } from "./http";
import { nowIso } from "./db";

/** Fixed-window counter per `<route>:<ip>` bucket in `rate_limits` (§3.4, §4.8). One upsert statement, so concurrent hits can't race. */
export async function rateLimit(c: Ctx, route: string, limit: number, windowSeconds: number, message: string) {
  const bucket = `${route}:${clientIp(c)}`;
  const now = Date.now();
  const cutoff = new Date(now - windowSeconds * 1000).toISOString();
  const row = await c.env.DB.prepare(
    `INSERT INTO rate_limits (bucket, count, window_start) VALUES (?1, 1, ?2)
     ON CONFLICT(bucket) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start < ?3 THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start < ?3 THEN ?2 ELSE rate_limits.window_start END
     RETURNING count, window_start`,
  )
    .bind(bucket, new Date(now).toISOString(), cutoff)
    .first<{ count: number; window_start: string }>();
  if (row && row.count > limit) {
    const retryAfter = Math.max(1, Math.ceil((Date.parse(row.window_start) + windowSeconds * 1000 - now) / 1000));
    throw new ApiError(429, "rate_limited", message, undefined, retryAfter);
  }
}

export const PUBLIC_FORM_LIMIT_MESSAGE = "Too many messages from this connection. Try again in an hour.";

/** Server-side Turnstile check before any write (§3.4) [S3]. */
export async function verifyTurnstile(c: Ctx, token: unknown) {
  requireConfigured(c.env, "turnstile");
  const fail = () =>
    new ApiError(400, "turnstile_failed", "We couldn't confirm you're human. Refresh the page and try again.");
  if (typeof token !== "string" || !token || token.length > 2048) throw fail();
  const form = new FormData();
  form.append("secret", c.env.TURNSTILE_SECRET_KEY!);
  form.append("response", token);
  form.append("remoteip", clientIp(c));
  let ok = false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const out = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    ok = out.success === true;
    if (!ok) console.log(JSON.stringify({ level: "warn", event: "turnstile_rejected", codes: out["error-codes"] ?? [], at: nowIso() }));
  } catch (e) {
    console.log(JSON.stringify({ level: "error", event: "turnstile_unreachable", message: String(e) }));
  }
  if (!ok) throw fail();
}
