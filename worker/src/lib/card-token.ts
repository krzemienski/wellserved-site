/**
 * Member card token (§3.7):
 * base64url(member_no u32 BE ‖ card_version u16 BE ‖ first 12 bytes of HMAC-SHA256(secret, those 6 bytes)) → 24 chars.
 */
const enc = new TextEncoder();

async function hmac(secret: string, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, data));
}

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function encodeCardToken(memberNo: number, version: number, secret: string): Promise<string> {
  const head = new Uint8Array(6);
  const dv = new DataView(head.buffer);
  dv.setUint32(0, memberNo);
  dv.setUint16(4, version);
  const mac = (await hmac(secret, head)).slice(0, 12);
  const out = new Uint8Array(18);
  out.set(head, 0);
  out.set(mac, 6);
  return b64url(out);
}

export async function decodeCardToken(token: string, secret: string): Promise<{ memberNo: number; version: number } | null> {
  if (token.length !== 24) return null;
  const raw = fromB64url(token);
  if (!raw || raw.length !== 18) return null;
  const head = raw.slice(0, 6);
  const expected = (await hmac(secret, head)).slice(0, 12);
  if (!timingSafeEqual(expected, raw.slice(6))) return null;
  const dv = new DataView(head.buffer);
  return { memberNo: dv.getUint32(0), version: dv.getUint16(4) };
}

/** Signed short-lived link token: base64url(JSON{id,exp}) + "." + base64url(HMAC) — used for /r/:token resume links (§3.8). */
export async function signLink(payload: { id: string; exp: number }, secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const mac = await hmac(secret, enc.encode(body));
  return `${body}.${b64url(mac)}`;
}

export async function verifyLink(token: string, secret: string): Promise<{ id: string; exp: number } | null> {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const given = fromB64url(sig);
  if (!given) return null;
  const mac = await hmac(secret, enc.encode(body));
  if (!timingSafeEqual(mac, given)) return null;
  const raw = fromB64url(body);
  if (!raw) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(raw)) as { id: string; exp: number };
    if (typeof p.id !== "string" || typeof p.exp !== "number" || p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

export function formatMemberNo(n: number, prefix: string, padding: number) {
  return `${prefix}${String(n).padStart(padding, "0")}`;
}
