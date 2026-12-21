import type { Ctx, Env, SecretGroup } from "../env";
import { missingSecrets } from "../env";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields?: Record<string, string>,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

export const bad = (message: string, fields?: Record<string, string>) =>
  new ApiError(400, "validation_failed", message, fields);
export const notFound = (what = "That record") => new ApiError(404, "not_found", `${what} was not found.`);
export const conflict = (code: string, message: string) => new ApiError(409, code, message);
export const forbidden = () => new ApiError(403, "forbidden", "You don't have access to this page.");
export const unauthorized = () => new ApiError(401, "unauthorized", "Sign in to continue.");

export function requireConfigured(env: Env, ...groups: SecretGroup[]) {
  for (const g of groups) {
    const missing = missingSecrets(env, g);
    if (missing.length) {
      console.log(JSON.stringify({ level: "error", event: "misconfigured", group: g, missing }));
      throw new ApiError(503, "misconfigured", "This feature isn't available right now.");
    }
  }
}

export function clientIp(c: Ctx): string {
  return c.req.header("cf-connecting-ip") ?? "0.0.0.0";
}

export function ipCountry(c: Ctx): string | null {
  const cf = (c.req.raw as unknown as { cf?: { country?: string } }).cf;
  return cf?.country ?? null;
}

export async function readJson<T = Record<string, unknown>>(c: Ctx): Promise<T> {
  try {
    const v = await c.req.json();
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
    return v as T;
  } catch {
    throw bad("The request body must be a JSON object.");
  }
}

/** Field validator: collects messages per field and throws one 400 with a `fields` map. */
export class Check {
  fields: Record<string, string> = {};
  constructor(private body: Record<string, unknown>) {}

  str(name: string, opts: { required?: boolean; max?: number; min?: number; message?: string; pattern?: RegExp } = {}) {
    const raw = this.body[name];
    const v = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
    if (!v) {
      if (opts.required) this.fields[name] = opts.message ?? "This field is required.";
      return v || null;
    }
    if (opts.max && v.length > opts.max) this.fields[name] = `Keep this under ${opts.max} characters.`;
    else if (opts.min && v.length < opts.min) this.fields[name] = opts.message ?? `Enter at least ${opts.min} characters.`;
    else if (opts.pattern && !opts.pattern.test(v)) this.fields[name] = opts.message ?? "This doesn't look right.";
    return v;
  }

  email(name: string, required = true) {
    return this.str(name, {
      required,
      max: 254,
      pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
      message: "Enter an email address we can reply to.",
    });
  }

  oneOf<T extends string>(name: string, values: readonly T[], required = true): T | null {
    const v = this.body[name];
    if (v == null || v === "") {
      if (required) this.fields[name] = "Choose an option.";
      return null;
    }
    if (!values.includes(v as T)) {
      this.fields[name] = "Choose one of the listed options.";
      return null;
    }
    return v as T;
  }

  int(name: string, opts: { min: number; max: number; required?: boolean }) {
    const v = this.body[name];
    if (v == null || v === "") {
      if (opts.required) this.fields[name] = "This field is required.";
      return null;
    }
    const n = Number(v);
    if (!Number.isInteger(n) || n < opts.min || n > opts.max) {
      this.fields[name] = `Enter a whole number from ${opts.min} to ${opts.max}.`;
      return null;
    }
    return n;
  }

  bool(name: string) {
    return this.body[name] === true;
  }

  fail(name: string, message: string) {
    this.fields[name] = message;
  }

  done() {
    if (Object.keys(this.fields).length) throw bad("Some fields need attention.", this.fields);
  }
}

export const E164 = /^\+[1-9]\d{6,14}$/;
