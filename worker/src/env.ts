import type { Context } from "hono";

export type Env = {
  DB: D1Database;
  FILES?: R2Bucket;
  ASSETS: Fetcher;

  SITE_DOMAIN: string;
  THEME_NAME: string;
  SEO_INDEXABLE: boolean;
  EMAIL_FROM: string;
  EMAIL_REPLY_TO: string;
  EMAIL_RECIPIENT_ALLOW: string;
  TURNSTILE_SITE_KEY: string;
  UPLOAD_TYPES: string;
  UPLOAD_MAX_BYTES: number;
  UPLOAD_RESUME_MAX_BYTES: number;
  UPLOAD_LOGO_MAX_BYTES: number;
  CARD_NUMBER_PREFIX: string;
  CARD_NUMBER_PADDING: number;
  CARD_VERIFY_DISPLAY: string;
  CARD_QR_SIZE_PX: number;
  WALLET_ENABLED: boolean;
  DUES_ENABLED: boolean;
  EVENTS_TIMEZONE: string;
  CALENDAR_BUSINESS_DAYS: string;
  CARE_NOTE_MAX_CHARS: number;
  RATE_PUBLIC_FORMS_PER_HOUR: number;
  RATE_VERIFY_PER_MINUTE: number;

  CLERK_SECRET_KEY?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  CLERK_JWT_KEY?: string;
  RESEND_API_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  CARD_TOKEN_SECRET?: string;
  LINK_SIGNING_SECRET?: string;
  BOOTSTRAP_ADMIN_CLERK_ID?: string;
  APPLE_PASS_CERT?: string;
  APPLE_PASS_KEY?: string;
  APPLE_WWDR_CERT?: string;
  APPLE_PASS_TYPE_ID?: string;
  APPLE_TEAM_ID?: string;
  GOOGLE_WALLET_SA_KEY?: string;
  GOOGLE_WALLET_ISSUER_ID?: string;
};

export type Role =
  | "applicant"
  | "member"
  | "verifier"
  | "events"
  | "partners"
  | "mentorship"
  | "jobs"
  | "care_coordinator"
  | "admin";

export const ALL_ROLES: Role[] = [
  "applicant",
  "member",
  "verifier",
  "events",
  "partners",
  "mentorship",
  "jobs",
  "care_coordinator",
  "admin",
];

export type UserRow = {
  id: string;
  clerk_user_id: string;
  email: string;
  full_name: string | null;
  preferred_name: string | null;
  phone: string | null;
  zip: string | null;
  instagram: string | null;
  dietary: string | null;
  roles: string;
  notify_json: string;
  deletion_scheduled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AuthedUser = { row: UserRow; roles: Role[] };

export type Vars = {
  requestId: string;
  user?: AuthedUser | null;
};

export type AppEnv = { Bindings: Env; Variables: Vars };
export type Ctx = Context<AppEnv>;

/** Secret groups: a route that needs a capability fails 503 `misconfigured` when its group is missing (§3.9 rule 3, see DEVIATIONS.md). */
export const SECRET_GROUPS = {
  clerk: ["CLERK_SECRET_KEY", "CLERK_PUBLISHABLE_KEY", "CLERK_JWT_KEY"],
  turnstile: ["TURNSTILE_SECRET_KEY"],
  card: ["CARD_TOKEN_SECRET"],
  links: ["LINK_SIGNING_SECRET"],
  email: ["RESEND_API_KEY"],
  files: [],
  appleWallet: ["APPLE_PASS_CERT", "APPLE_PASS_KEY", "APPLE_WWDR_CERT", "APPLE_PASS_TYPE_ID", "APPLE_TEAM_ID"],
  googleWallet: ["GOOGLE_WALLET_SA_KEY", "GOOGLE_WALLET_ISSUER_ID"],
} as const satisfies Record<string, readonly (keyof Env)[]>;

export type SecretGroup = keyof typeof SECRET_GROUPS;

export function missingSecrets(env: Env, group: SecretGroup): string[] {
  const names = SECRET_GROUPS[group] as readonly (keyof Env)[];
  const missing = names.filter((n) => !env[n]);
  if (group === "files" && !env.FILES) missing.push("FILES" as keyof Env);
  return missing as string[];
}

export const STARTUP_REQUIRED: SecretGroup[] = ["clerk", "email", "turnstile", "card", "links"];
