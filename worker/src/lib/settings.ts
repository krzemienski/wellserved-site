import { all, nowIso, run } from "./db";

type Spec =
  | { type: "number"; default: number; min: number; max: number }
  | { type: "boolean"; default: boolean }
  | { type: "string"; default: string; max: number; email?: boolean; optional?: boolean }
  | { type: "enum"; default: string; values: string[] }
  | { type: "list"; default: string[]; pattern?: RegExp; maxItems: number };

/** Every §4 value whose "Set in" column is `settings`. */
export const SETTINGS = {
  "eligibility.mode": { type: "enum", default: "lone_soldier_only", values: ["lone_soldier_only", "all_idf_veterans"] },
  "region.name": { type: "string", default: "New York City", max: 80 },
  "region.zipPrefixes": { type: "list", default: ["100-119", "070-079", "068-069"], pattern: /^\d{3}(-\d{3})?$/, maxItems: 50 },
  "faq.structureAnswer": { type: "string", default: "", max: 1000, optional: true },
  "inbox.membership": { type: "string", default: "club@wellservednyc.com", max: 254, email: true },
  "inbox.partnerships": { type: "string", default: "club@wellservednyc.com", max: 254, email: true },
  "sla.replyBusinessDays": { type: "number", default: 3, min: 1, max: 30 },
  "inbox.care": { type: "string", default: "", max: 254, email: true, optional: true },
  "inbox.admin": { type: "string", default: "club@wellservednyc.com", max: 254, email: true },
  "applications.reviewSlaDays": { type: "number", default: 7, min: 1, max: 60 },
  "applications.maxDraftAgeDays": { type: "number", default: 90, min: 1, max: 365 },
  "documents.retentionDaysAfterDecision": { type: "number", default: 30, min: 1, max: 365 },
  "applications.infoRequestExpiryDays": { type: "number", default: 30, min: 1, max: 365 },
  "resumes.retentionDays": { type: "number", default: 90, min: 1, max: 730 },
  "links.resumeExpiryDays": { type: "number", default: 7, min: 1, max: 30 },
  "exports.linkExpiryDays": { type: "number", default: 7, min: 1, max: 30 },
  "events.defaultCapacity": { type: "number", default: 12, min: 1, max: 1000 },
  "events.defaultMaxGuests": { type: "number", default: 1, min: 0, max: 3 },
  "events.reminderHoursBefore": { type: "number", default: 24, min: 1, max: 168 },
  "events.rsvpClosesHoursBefore": { type: "number", default: 24, min: 0, max: 168 },
  "care.enabled": { type: "boolean", default: false },
  "care.ackBusinessDays": { type: "number", default: 1, min: 1, max: 10 },
  "care.closedRetentionDays": { type: "number", default: 30, min: 1, max: 365 },
  "care.referralPartners": {
    type: "list",
    default: ["Nevut", "FIDF–Nefesh B'Nefesh Lone Soldiers Program Resilience Center"],
    maxItems: 30,
  },
  "care.languages": { type: "list", default: ["English", "Hebrew", "Russian", "French", "Spanish", "Other"], maxItems: 20 },
  "calendar.closedDates": { type: "list", default: [], pattern: /^\d{4}-\d{2}-\d{2}$/, maxItems: 100 },
  "mentorship.matchSlaDays": { type: "number", default: 14, min: 1, max: 90 },
  "account.deletionGraceDays": { type: "number", default: 14, min: 1, max: 60 },
  "audit.retentionDays": { type: "number", default: 730, min: 30, max: 3650 },
} satisfies Record<string, Spec>;

export type SettingKey = keyof typeof SETTINGS;
type ValueOf<K extends SettingKey> = (typeof SETTINGS)[K]["default"];
export type Settings = { [K in SettingKey]: ValueOf<K> extends readonly string[] ? string[] : ValueOf<K> extends boolean ? boolean : ValueOf<K> extends number ? number : string };

export async function loadSettings(db: D1Database): Promise<Settings> {
  const rows = await all<{ key: string; value_json: string }>(db, "SELECT key, value_json FROM settings");
  const out: Record<string, unknown> = {};
  for (const [k, spec] of Object.entries(SETTINGS)) out[k] = spec.default;
  for (const r of rows) {
    if (r.key in SETTINGS) {
      try {
        out[r.key] = JSON.parse(r.value_json);
      } catch {
        /* keep default */
      }
    }
  }
  return out as Settings;
}

export function validateSetting(key: string, value: unknown): { ok: true; value: unknown } | { ok: false; message: string } {
  const spec = (SETTINGS as Record<string, Spec>)[key];
  if (!spec) return { ok: false, message: `${key} is not a setting.` };
  switch (spec.type) {
    case "number": {
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < spec.min || n > spec.max)
        return { ok: false, message: `${key} must be a number between ${spec.min} and ${spec.max}` };
      return { ok: true, value: n };
    }
    case "boolean":
      if (typeof value !== "boolean") return { ok: false, message: `${key} must be true or false` };
      return { ok: true, value };
    case "enum":
      if (typeof value !== "string" || !spec.values.includes(value))
        return { ok: false, message: `${key} must be one of ${spec.values.join(", ")}` };
      return { ok: true, value };
    case "string": {
      if (typeof value !== "string") return { ok: false, message: `${key} must be text` };
      const v = value.trim();
      if (!v && !spec.optional) return { ok: false, message: `${key} can't be empty` };
      if (v.length > spec.max) return { ok: false, message: `${key} must be at most ${spec.max} characters` };
      if (v && spec.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { ok: false, message: `${key} must be an email address` };
      return { ok: true, value: v };
    }
    case "list": {
      const arr = Array.isArray(value)
        ? value
        : typeof value === "string"
          ? value.split(/[\n,]/)
          : null;
      if (!arr) return { ok: false, message: `${key} must be a list` };
      const items = arr.map((x) => String(x).trim()).filter(Boolean);
      if (items.length > spec.maxItems) return { ok: false, message: `${key} can have at most ${spec.maxItems} items` };
      if (spec.pattern && items.some((i) => !spec.pattern!.test(i)))
        return { ok: false, message: `${key} has an item in the wrong format` };
      return { ok: true, value: items };
    }
  }
}

export async function saveSetting(db: D1Database, key: SettingKey, value: unknown, actorId: string) {
  await run(
    db,
    `INSERT INTO settings (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
    key,
    JSON.stringify(value),
    actorId,
    nowIso(),
  );
}

export function describeSettings(current: Settings) {
  return Object.entries(SETTINGS).map(([key, spec]) => ({
    key,
    type: spec.type,
    default: spec.default,
    current: current[key as SettingKey],
    ...(spec.type === "number" ? { min: spec.min, max: spec.max } : {}),
    ...(spec.type === "enum" ? { values: spec.values } : {}),
  }));
}

export function zipInRegion(zip: string, prefixes: string[]): boolean {
  const p = Number(zip.slice(0, 3));
  if (!/^\d{5}$/.test(zip)) return false;
  return prefixes.some((range) => {
    const [a, b] = range.split("-").map(Number);
    return p >= a && p <= (b ?? a);
  });
}

export const careInbox = (s: Settings) => s["inbox.care"] || s["inbox.membership"];
