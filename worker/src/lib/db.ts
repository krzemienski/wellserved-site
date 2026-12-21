import { ulid as makeUlid } from "ulidx";

export const ulid = () => makeUlid();
export const nowIso = () => new Date().toISOString();

export async function one<T>(db: D1Database, sql: string, ...binds: unknown[]): Promise<T | null> {
  return (await db.prepare(sql).bind(...binds).first<T>()) ?? null;
}

export async function all<T>(db: D1Database, sql: string, ...binds: unknown[]): Promise<T[]> {
  const r = await db.prepare(sql).bind(...binds).all<T>();
  return r.results ?? [];
}

export async function run(db: D1Database, sql: string, ...binds: unknown[]) {
  return db.prepare(sql).bind(...binds).run();
}

export const stmt = (db: D1Database, sql: string, ...binds: unknown[]) => db.prepare(sql).bind(...binds);

export function parseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export const daysAgoIso = (days: number, from = Date.now()) => new Date(from - days * 86_400_000).toISOString();
export const daysAheadIso = (days: number, from = Date.now()) => new Date(from + days * 86_400_000).toISOString();
