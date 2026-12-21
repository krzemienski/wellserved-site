import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "../../shared/client";
import { getClerk, clerkMessage } from "../../shared/clerk";

export type Role = "applicant" | "member" | "verifier" | "events" | "partners" | "mentorship" | "jobs" | "care_coordinator" | "admin";
export type SessionInfo = { signedIn: true; role: string; roles: Role[]; home: string };

const Ctx = createContext<SessionInfo | null>(null);
export const useSession = () => useContext(Ctx)!;
export const hasRole = (s: SessionInfo, ...r: Role[]) => s.roles.some((x) => r.includes(x));

/** Loads Clerk (token getter for api()), then /api/v1/session; signed-out visitors go to S11 with ?next. */
export function SessionGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ s?: SessionInfo; error?: string }>({});
  const load = () => {
    setState({});
    getClerk()
      .then(async (clerk) => {
        if (!clerk.isSignedIn) {
          location.assign(`/sign-in/?next=${encodeURIComponent(location.pathname + location.search)}`);
          return;
        }
        const r = await api<SessionInfo | { signedIn: false }>("session");
        if (!r.ok) return setState({ error: "Couldn't load this page." });
        if (!r.data.signedIn) return location.assign(`/sign-in/?next=${encodeURIComponent(location.pathname)}`);
        setState({ s: r.data });
      })
      .catch((e) => setState({ error: clerkMessage(e).text }));
  };
  useEffect(load, []);
  if (state.error)
    return (
      <main id="main" className="shell-main">
        <div className="state" role="alert">
          <a href="/" aria-label="Well Served home"><span className="badge" aria-hidden="true" style={{ color: "var(--ink)", marginBottom: 24 }} /></a>
          <p>{state.error}</p>
          <div className="row-actions">
            <button className="btn ghost" type="button" onClick={load}>Retry</button>
            <a className="btn ghost" href="/">Public site</a>
          </div>
        </div>
      </main>
    );
  if (!state.s)
    return (
      <main id="main" className="shell-main">
        <div className="state" aria-busy="true"><p className="muted">Loading…</p></div>
      </main>
    );
  return <Ctx.Provider value={state.s}>{children}</Ctx.Provider>;
}
