import { createClerkClient } from "@clerk/backend";
import type { MiddlewareHandler } from "hono";
import type { AppEnv, AuthedUser, Ctx, Env, Role, UserRow } from "./env";
import { ALL_ROLES } from "./env";
import { forbidden, requireConfigured, unauthorized } from "./lib/http";
import { nowIso, one, parseJson, ulid } from "./lib/db";
import { auditStmt } from "./lib/audit";

export const clerkFor = (env: Env) =>
  createClerkClient({
    secretKey: env.CLERK_SECRET_KEY,
    publishableKey: env.CLERK_PUBLISHABLE_KEY,
    jwtKey: env.CLERK_JWT_KEY,
  });

export function parseRoles(json: string): Role[] {
  return parseJson<string[]>(json, []).filter((r): r is Role => (ALL_ROLES as string[]).includes(r));
}

/**
 * Verify the Clerk session (Authorization: Bearer <token> or the __session cookie) networklessly with the
 * instance jwtKey [S6], then load the users row by clerk_user_id, creating it with ["applicant"] on first sight (§3.4).
 * Returns null when there is no valid session.
 */
export const hasSessionHint = (c: Ctx) =>
  !!c.req.header("authorization")?.startsWith("Bearer ") || /(?:^|;\s*)__session=/.test(c.req.header("cookie") ?? "");

export async function loadUser(c: Ctx): Promise<AuthedUser | null> {
  if (c.var.user !== undefined) return c.var.user;
  if (!hasSessionHint(c)) {
    c.set("user", null);
    return null;
  }
  requireConfigured(c.env, "clerk");
  const clerk = clerkFor(c.env);
  const state = await clerk.authenticateRequest(c.req.raw, {
    jwtKey: c.env.CLERK_JWT_KEY,
    authorizedParties: [`https://${c.env.SITE_DOMAIN}`],
  });
  const auth = state.isAuthenticated ? state.toAuth() : null;
  const clerkUserId = auth && "userId" in auth ? (auth.userId as string | null) : null;
  if (!clerkUserId) {
    c.set("user", null);
    return null;
  }
  let row = await one<UserRow>(c.env.DB, "SELECT * FROM users WHERE clerk_user_id = ?", clerkUserId);
  if (!row) row = await createUserRow(c, clerkUserId);
  const user: AuthedUser = { row, roles: parseRoles(row.roles) };
  c.set("user", user);
  return user;
}

async function createUserRow(c: Ctx, clerkUserId: string): Promise<UserRow> {
  const clerkUser = await clerkFor(c.env).users.getUser(clerkUserId);
  const email =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    "";
  const id = ulid();
  const now = nowIso();
  const isBootstrap =
    !!c.env.BOOTSTRAP_ADMIN_CLERK_ID &&
    c.env.BOOTSTRAP_ADMIN_CLERK_ID === clerkUserId &&
    !(await one(c.env.DB, `SELECT 1 FROM users WHERE EXISTS (SELECT 1 FROM json_each(users.roles) WHERE value = 'admin') LIMIT 1`));
  const roles = isBootstrap ? ["admin"] : ["applicant"];
  const stmts = [
    c.env.DB.prepare(
      "INSERT INTO users (id, clerk_user_id, email, roles, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(clerk_user_id) DO NOTHING",
    ).bind(id, clerkUserId, email, JSON.stringify(roles), now, now),
  ];
  if (isBootstrap) stmts.push(auditStmt(c.env.DB, { actorId: id, action: "bootstrap_admin", entity: "user", entityId: id }));
  await c.env.DB.batch(stmts);
  return (await one<UserRow>(c.env.DB, "SELECT * FROM users WHERE clerk_user_id = ?", clerkUserId))!;
}

/** Route guard: 401 without a session, 403 without one of the accepted roles (§3.4). Roles are re-read from D1 every request (§3.9 rule 10). */
export const requireRoles =
  (...accepted: Role[]): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const user = await loadUser(c);
    if (!user) throw unauthorized();
    if (!user.roles.some((r) => accepted.includes(r))) throw forbidden();
    await next();
  };

export const requireUser = async (c: Ctx): Promise<AuthedUser> => {
  const u = await loadUser(c);
  if (!u) throw unauthorized();
  return u;
};

/** Staff screens in rail order (§2.11): the first one the roles allow. */
export const STAFF_RAIL: Array<{ screen: string; path: string; roles: Role[] }> = [
  { screen: "S20", path: "/admin/applications", roles: ["verifier", "admin"] },
  { screen: "S21", path: "/admin/members", roles: ["admin"] },
  { screen: "S22", path: "/admin/events", roles: ["events", "admin"] },
  { screen: "S23", path: "/admin/partners", roles: ["partners", "admin"] },
  { screen: "S24", path: "/admin/mentors", roles: ["mentorship", "admin"] },
  { screen: "S25", path: "/admin/jobs", roles: ["jobs", "admin"] },
  { screen: "S26", path: "/admin/care", roles: ["care_coordinator"] },
  { screen: "S27", path: "/admin/audit", roles: ["admin"] },
];

/** Members land on S12 (§2.11; S13 was the landing screen until delivery step 3 shipped S12). Mirrors shared/client.ts MEMBER_HOME. */
export const MEMBER_HOME = "/app";

export function homeFor(roles: Role[]): string {
  const staff = STAFF_RAIL.find((s) => s.roles.some((r) => roles.includes(r)));
  if (staff) return staff.path;
  if (roles.includes("member")) return MEMBER_HOME;
  return "/status/";
}

export function primaryRole(roles: Role[]): string {
  if (STAFF_RAIL.some((s) => s.roles.some((r) => roles.includes(r)))) return "staff";
  if (roles.includes("member")) return "member";
  return "applicant";
}
