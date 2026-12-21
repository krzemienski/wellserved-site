import "../../shared/theme.css";
import "../css/site.css";
import { api, NETWORK_ERROR, publicConfig, RATE_LIMIT_FORM, TURNSTILE_FAILED, type ApiResult } from "../../shared/client";

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T | null;
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll(sel)] as T[];

export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

/** Phone menu sheet + signed-in swap of the nav "Apply" button (§2.1). */
export function initNav() {
  const btn = $<HTMLButtonElement>("#menu-btn");
  const sheet = $<HTMLElement>("#menu-sheet");
  const close = $<HTMLButtonElement>("#menu-close");
  if (btn && sheet && close) {
    const open = (v: boolean) => {
      sheet.hidden = !v;
      btn.setAttribute("aria-expanded", String(v));
      document.body.style.overflow = v ? "hidden" : "";
      (v ? close : btn).focus();
    };
    btn.addEventListener("click", () => open(true));
    close.addEventListener("click", () => open(false));
    sheet.addEventListener("keydown", (e) => {
      if (e.key === "Escape") open(false);
      if (e.key === "Tab") {
        const f = $$<HTMLElement>("a,button", sheet);
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
    $$<HTMLAnchorElement>("a", sheet).forEach((a) => a.addEventListener("click", () => open(false)));
  }
  const here = location.pathname;
  $$<HTMLAnchorElement>("nav.primary a").forEach((a) => {
    if (a.getAttribute("href") === here) a.setAttribute("aria-current", "page");
  });
  void swapNavForSession();
}

export type Session = { signedIn: boolean; role: "member" | "applicant" | "staff" | null; home?: string };
let sessionPromise: Promise<Session> | null = null;
export function session(): Promise<Session> {
  sessionPromise ??= api<Session>("session").then((r) => (r.ok ? r.data : { signedIn: false, role: null }));
  return sessionPromise;
}

async function swapNavForSession() {
  const s = await session();
  if (!s.signedIn) return;
  const apply = $<HTMLAnchorElement>("#nav-apply");
  if (apply && s.role === "member") {
    apply.textContent = "Member home";
    apply.href = "/app";
  } else if (apply && s.home) {
    apply.textContent = s.role === "staff" ? "Staff" : "My application";
    apply.href = s.home;
  }
  $$<HTMLAnchorElement>("[data-signin-link]").forEach((a) => {
    a.textContent = "Account";
    a.href = s.home ?? "/app";
  });
}

/* ---------- Turnstile (explicit render) [S3] ---------- */
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}
let tsLoad: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  tsLoad ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    s.onerror = () => reject(new Error("turnstile failed to load"));
    document.head.appendChild(s);
  });
  return tsLoad;
}

export type TurnstileHandle = { token: () => string | null; reset: () => void; failed: () => boolean };

export async function mountTurnstile(el: HTMLElement, onChange?: () => void): Promise<TurnstileHandle> {
  let token: string | null = null;
  let failed = false;
  let id: string | null = null;
  const cfg = await publicConfig();
  try {
    const ts = await loadTurnstile();
    id = ts.render(el, {
      sitekey: cfg.turnstileSiteKey,
      theme: "dark",
      callback: (t: string) => {
        token = t;
        failed = false;
        onChange?.();
      },
      "expired-callback": () => {
        token = null;
        onChange?.();
      },
      "error-callback": () => {
        token = null;
        failed = true;
        onChange?.();
      },
    });
  } catch {
    failed = true;
    onChange?.();
  }
  return {
    token: () => token,
    failed: () => failed,
    reset: () => {
      token = null;
      if (id && window.turnstile) window.turnstile.reset(id);
    },
  };
}

/* ---------- forms ---------- */
export function setFieldErrors(form: HTMLFormElement, fields: Record<string, string> = {}) {
  clearOnInput(form);
  $$<HTMLElement>("[aria-invalid]", form).forEach((e) => {
    if (!(e.getAttribute("name")! in fields)) clearError(e);
  });
  let first: HTMLElement | null = null;
  for (const [name, msg] of Object.entries(fields)) {
    const input = form.elements.namedItem(name) as HTMLElement | null;
    if (!input) continue;
    showError(input, msg);
    first ??= input;
  }
  first?.focus();
}

export function formValues(form: HTMLFormElement): Record<string, string> {
  const out: Record<string, string> = {};
  new FormData(form).forEach((v, k) => {
    if (typeof v === "string") out[k] = v;
  });
  return out;
}

/** Shared submit flow for S5/S9-style forms: loading label, network error keeps values, Turnstile + 429 texts. */
export function wireForm<T>(opts: {
  form: HTMLFormElement;
  turnstile: TurnstileHandle | null;
  validate?: (v: Record<string, string>) => Record<string, string>;
  submit: (v: Record<string, string>, token: string | null) => Promise<ApiResult<T>>;
  onSuccess: (data: T) => void;
}) {
  const { form } = opts;
  const button = $<HTMLButtonElement>("button[type=submit]", form)!;
  const label = button.textContent;
  const errorBox = $<HTMLElement>(".form-error", form)!;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.textContent = "";
    const values = formValues(form);
    const local = opts.validate?.(values) ?? {};
    setFieldErrors(form, local);
    if (Object.keys(local).length) return;
    const token = opts.turnstile?.token() ?? null;
    if (opts.turnstile && !token) {
      errorBox.textContent = opts.turnstile.failed() ? TURNSTILE_FAILED : "Please complete the check above, then send.";
      return;
    }
    button.disabled = true;
    button.textContent = "Sending…";
    const res = await opts.submit(values, token);
    button.disabled = false;
    button.textContent = label;
    if (res.ok) return opts.onSuccess(res.data);
    opts.turnstile?.reset();
    if (res.status === 429) errorBox.textContent = RATE_LIMIT_FORM;
    else if (res.error.code === "turnstile_failed") errorBox.textContent = TURNSTILE_FAILED;
    else if (res.status === 400 && res.error.fields) setFieldErrors(form, res.error.fields);
    else errorBox.textContent = res.status === 0 ? NETWORK_ERROR : res.error.message;
  });
}

export const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

type Rule = (v: string) => string | null;
const formRules = new WeakMap<HTMLFormElement, Record<string, Rule>>();

function showError(el: HTMLElement, msg: string) {
  const field = el.closest(".field");
  let p = field?.querySelector<HTMLElement>(".err") ?? null;
  if (!p) {
    p = document.createElement("p");
    p.className = "err";
    p.id = `${el.id}-err`;
    field?.appendChild(p);
  }
  p.textContent = msg;
  el.setAttribute("aria-invalid", "true");
  el.setAttribute("aria-describedby", p.id);
}

function clearError(el: HTMLElement) {
  el.closest(".field")?.querySelector(".err")?.remove();
  el.removeAttribute("aria-invalid");
  el.removeAttribute("aria-describedby");
}

/**
 * Errors appear on blur (§2.7) and disappear while typing once the value is valid — never on blur, because removing
 * a message on mousedown shifts the layout and the user's tap on "Send" lands on empty space.
 */
function clearOnInput(form: HTMLFormElement) {
  if (formRules.has(form)) return;
  formRules.set(form, {});
  form.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.getAttribute("aria-invalid") !== "true") return;
    const rule = formRules.get(form)![el.name];
    if (!rule || !rule(el.value)) clearError(el);
  });
}

export function validateOnBlur(form: HTMLFormElement, rules: Record<string, Rule>) {
  clearOnInput(form);
  Object.assign(formRules.get(form)!, rules);
  for (const [name, rule] of Object.entries(rules)) {
    const el = form.elements.namedItem(name) as HTMLInputElement | null;
    el?.addEventListener("blur", () => {
      const msg = rule(el.value);
      if (msg) showError(el, msg);
    });
  }
}
