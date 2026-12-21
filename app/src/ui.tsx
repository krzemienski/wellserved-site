import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, type ApiResult } from "../../shared/client";
import { useSession } from "./session";

export type Loaded<T> =
  | { status: "loading" }
  | { status: "ok"; data: T }
  | { status: "error"; message: string }
  | { status: "forbidden" };

/** Runs every request of a screen; "Retry" repeats them (§2 conventions: load error + forbidden states). */
export function useLoad<T>(fn: () => Promise<ApiResult<T>>, deps: unknown[] = []) {
  const [state, setState] = useState<Loaded<T>>({ status: "loading" });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async (quiet = false) => {
    if (!quiet) setState({ status: "loading" });
    const r = await fnRef.current();
    if (r.ok) setState({ status: "ok", data: r.data });
    else if (r.status === 403) setState({ status: "forbidden" });
    else setState({ status: "error", message: r.error.message });
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void reload(), deps);
  return { state, reload, setData: (d: T) => setState({ status: "ok", data: d }) };
}

/** Combine several requests into one load (all must succeed). */
export async function both<A, B>(a: Promise<ApiResult<A>>, b: Promise<ApiResult<B>>): Promise<ApiResult<[A, B]>> {
  const [ra, rb] = await Promise.all([a, b]);
  if (!ra.ok) return ra;
  if (!rb.ok) return rb;
  return { ok: true, status: 200, data: [ra.data, rb.data] };
}

export function Forbidden() {
  const s = useSession();
  return (
    <div className="state" role="alert">
      <p>You don't have access to this page</p>
      <a className="btn ghost" href={s.home}>Go to my home screen</a>
    </div>
  );
}

export function LoadError({ retry, message = "Couldn't load this page." }: { retry: () => void; message?: string }) {
  return (
    <div className="state" role="alert">
      <p>{message}</p>
      <button className="btn ghost" type="button" onClick={retry}>Retry</button>
    </div>
  );
}

export function Loading({ label = "Loading…", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div aria-busy="true" aria-label={label} style={{ display: "grid", gap: 10 }}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height: i === 0 ? 160 : 72 }} />)}
    </div>
  );
}

export function Gate<T>({ state, retry, children, loading }: { state: Loaded<T>; retry: () => void; children: (d: T) => ReactNode; loading?: ReactNode }) {
  if (state.status === "loading") return <>{loading ?? <Loading />}</>;
  if (state.status === "forbidden") return <Forbidden />;
  if (state.status === "error") return <LoadError retry={retry} />;
  return <>{children(state.data)}</>;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string, ms = 2000) {
  let el = document.getElementById("toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el!.hidden = true), ms);
}

export function Field(props: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={props.id}>{props.label}</label>
      {props.children}
      {props.hint && <p className="hint">{props.hint}</p>}
      {props.error && <p className="err" id={`${props.id}-err`}>{props.error}</p>}
    </div>
  );
}

export function SubmitButton({ busy, children, ...rest }: { busy: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className="btn solid" type="submit" disabled={busy || rest.disabled} {...rest}>
      {busy ? "Sending…" : children}
    </button>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button, a, input, select, textarea")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-panel" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <h2 style={{ fontSize: 30, margin: 0 }}>{title}</h2>
          <button className="menu-btn" type="button" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export { api };
export const ny = (iso: string, o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...o }).format(new Date(iso));
