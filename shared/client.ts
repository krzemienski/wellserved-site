/** Browser client for /api/v1 used by public pages and the SPA (§2 conventions, §3.4). */
export const NETWORK_ERROR = "Couldn't reach the club. Check your connection and try again.";
export const TIMEOUT_MS = 10_000;

export type ApiErrorBody = { code: string; message: string; fields?: Record<string, string> };
export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: ApiErrorBody; retryAfter?: number };

type TokenGetter = () => Promise<string | null>;
let tokenGetter: TokenGetter | null = null;
export const setTokenGetter = (fn: TokenGetter | null) => {
  tokenGetter = fn;
};

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal; onUploadProgress?: (pct: number) => void } = {},
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = tokenGetter ? await tokenGetter().catch(() => null) : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (init.form) body = init.form;
  else if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const url = path.startsWith("/") ? path : `/api/v1/${path}`;
  if (init.onUploadProgress && init.form) return xhrUpload<T>(url, init.form, headers, init.onUploadProgress);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  init.signal?.addEventListener("abort", () => ctl.abort());
  try {
    const res = await fetch(url, { method: init.method ?? (body ? "POST" : "GET"), headers, body, signal: ctl.signal, credentials: "same-origin" });
    return await toResult<T>(res.status, res.headers.get("Retry-After"), () => res.json());
  } catch {
    return { ok: false, status: 0, error: { code: "network", message: NETWORK_ERROR } };
  } finally {
    clearTimeout(timer);
  }
}

async function toResult<T>(status: number, retryAfter: string | null, json: () => Promise<unknown>): Promise<ApiResult<T>> {
  const data = (await json().catch(() => null)) as (T & { error?: ApiErrorBody }) | null;
  if (status >= 200 && status < 300) return { ok: true, status, data: data as T };
  const error = data?.error ?? { code: "http_" + status, message: status === 403 ? "You don't have access to this page" : NETWORK_ERROR };
  return { ok: false, status, error, retryAfter: retryAfter ? Number(retryAfter) : undefined };
}

function xhrUpload<T>(url: string, form: FormData, headers: Record<string, string>, onProgress: (pct: number) => void): Promise<ApiResult<T>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => resolve(toResult<T>(xhr.status, xhr.getResponseHeader("Retry-After"), async () => JSON.parse(xhr.responseText)) as unknown as ApiResult<T>);
    const fail = () => resolve({ ok: false, status: 0, error: { code: "network", message: NETWORK_ERROR } });
    xhr.onerror = fail;
    xhr.ontimeout = fail;
    xhr.send(form);
  }).then((r) => r as ApiResult<T>);
}

export type PublicConfig = {
  eligibilityMode: "lone_soldier_only" | "all_idf_veterans";
  duesEnabled: boolean;
  faqStructureAnswer: string;
  walletEnabled: boolean;
  careEnabled: boolean;
  turnstileSiteKey: string;
};

/** §4 defaults, shown when /public-config fails. */
export const DEFAULT_PUBLIC_CONFIG: PublicConfig = {
  eligibilityMode: "lone_soldier_only",
  duesEnabled: false,
  faqStructureAnswer: "",
  walletEnabled: false,
  careEnabled: false,
  turnstileSiteKey: "",
};

let configPromise: Promise<PublicConfig> | null = null;
export function publicConfig(): Promise<PublicConfig> {
  configPromise ??= api<PublicConfig>("public-config").then((r) => (r.ok ? r.data : DEFAULT_PUBLIC_CONFIG));
  return configPromise;
}

export const RATE_LIMIT_FORM = "Too many messages from this connection. Try again in an hour.";
export const TURNSTILE_FAILED = "We couldn't confirm you're human. Refresh the page and try again.";

export function formatNy(iso: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...opts }).format(new Date(iso));
}

/** Where members land: S12 (§2.11; S13 was the landing screen until delivery step 3 shipped S12). Mirrors worker/src/auth.ts MEMBER_HOME. */
export const MEMBER_HOME = "/app";
