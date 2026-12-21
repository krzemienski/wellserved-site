import { Hono } from "hono";
import { matchedRoutes } from "hono/route";
import type { AppEnv, Env } from "./env";
import { missingSecrets, STARTUP_REQUIRED } from "./env";
import { ApiError } from "./lib/http";
import { publicRoutes } from "./routes/public";
import { eventRoutes } from "./routes/events";
import { runScheduled } from "./cron/index";
import { applicantRoutes } from "./routes/applications";
import { adminApplications } from "./routes/admin/applications";
import { verifyRoutes } from "./routes/verify";
import { memberRoutes } from "./routes/members";
import { adminMembers } from "./routes/admin/members";
import { adminEvents } from "./routes/admin/events";

const app = new Hono<AppEnv>();
/** The handler's route pattern (not the "*" middleware) for request logs (§3.10). */
const routeOf = (c: Parameters<typeof matchedRoutes>[0]) =>
  matchedRoutes(c).filter((r) => r.method !== "ALL" && r.path !== "/*").at(-1)?.path ?? new URL(c.req.url).pathname;
let startupChecked = false;

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

app.use("*", async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set("requestId", requestId);
  const started = Date.now();
  if (!startupChecked) {
    startupChecked = true;
    const missing = STARTUP_REQUIRED.flatMap((g) => missingSecrets(c.env, g));
    if (missing.length) console.log(JSON.stringify({ level: "error", event: "startup_secrets_missing", missing }));
  }
  await next();
  // Responses from env.ASSETS.fetch() carry immutable headers; re-wrap before adding ours.
  c.res = new Response(c.res.body, c.res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) if (!c.res.headers.has(k)) c.res.headers.set(k, v);
  if (!c.env.SEO_INDEXABLE) c.res.headers.set("X-Robots-Tag", "noindex, nofollow");
  c.res.headers.set("X-Request-Id", requestId);
  console.log(
    JSON.stringify({ requestId, method: c.req.method, route: routeOf(c), path: new URL(c.req.url).pathname, status: c.res.status, duration_ms: Date.now() - started }),
  );
});

app.onError((err, c) => {
  const requestId = c.var.requestId;
  if (err instanceof ApiError) {
    if (err.retryAfter) c.header("Retry-After", String(err.retryAfter));
    return c.json(
      { error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } },
      err.status as 400,
    );
  }
  console.log(JSON.stringify({ level: "error", requestId, route: routeOf(c), status: 500, error: err.name, message: err.message.slice(0, 200) }));
  return c.json({ error: { code: "internal", message: `Something went wrong. Reference ${requestId}.` } }, 500);
});

const api = new Hono<AppEnv>();
api.route("/", publicRoutes);
api.route("/", verifyRoutes);
api.route("/", applicantRoutes);
api.route("/", memberRoutes);
api.route("/", eventRoutes);
api.route("/admin/applications", adminApplications);
api.route("/admin/events", adminEvents);
api.route("/admin", adminMembers);
api.notFound((c) => c.json({ error: { code: "not_found", message: "No such endpoint." } }, 404));
app.route("/api/v1", api);

/** S10: /v/<token> serves the static verification page; the page calls /api/v1/verify/:token. */
app.get("/v/:token", (c) => c.env.ASSETS.fetch(new Request(new URL("/v/", c.req.url), c.req.raw)));

/** SPA (S12–S27): real asset files pass through; every other /app/* and /admin/* path gets the SPA shell. */
const spa = async (c: { env: Env; req: { raw: Request; url: string } }) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  if (res.status !== 404) return res;
  return c.env.ASSETS.fetch(new Request(new URL("/app/", c.req.url), c.req.raw));
};
app.get("/app/*", (c) => spa(c));
app.get("/app", (c) => spa(c));
app.get("/admin/*", (c) => spa(c));
app.get("/admin", (c) => spa(c));

app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  scheduled: (controller: ScheduledController, env: Env, ctx: ExecutionContext) => {
    ctx.waitUntil(runScheduled(controller.cron, env));
  },
} satisfies ExportedHandler<Env>;
