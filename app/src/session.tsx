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
      <main id="main" className="shell-main state">
        <p>{state.error}</p>
        <button className="btn ghost" onClick={load}>Retry</button>
      </main>
    );
  if (!state.s) return <main id="main" className="shell-main state" aria-busy="true"><p className="faint">Loading…</p></main>;
  return <Ctx.Provider value={state.s}>{children}</Ctx.Provider>;
}
