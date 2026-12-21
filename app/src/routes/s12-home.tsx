import { Link } from "react-router-dom";
import { api, Gate, ny, useLoad } from "../ui";
import { MemberCard, type Card } from "./s13-card";
import { Markdown } from "../markdown";

export type Me = {
  email: string;
  fullName: string | null;
  preferredName: string | null;
  phone: string | null;
  zip: string | null;
  instagram: string | null;
  dietary: string | null;
  notify: { events: boolean; reminders: boolean; jobs: boolean; news: boolean };
  deletionScheduledAt: string | null;
  careEnabled: boolean;
  latestExport: { id: string; status: string; requestedAt: string; expiresAt: string | null } | null;
};
type EventLite = { id: string; title: string; startsAt: string; venueName: string | null; neighborhood: string | null };
type Rsvp = { event: EventLite; status: string };
type Announcement = { id: string; title: string; bodyMd: string; publishedAt: string };
type Home = { me: Me; card: Card; next: Rsvp | null; open: EventLite | null; news: Announcement[] };

async function loadHome() {
  const [me, card, rsvps, events, news] = await Promise.all([
    api<Me>("me"),
    api<Card>("me/card"),
    api<{ rsvps: Rsvp[] }>("me/rsvps?upcoming=1&limit=1"),
    api<{ events: EventLite[] }>("events?scope=member&limit=1"),
    api<{ announcements: Announcement[] }>("announcements?limit=3"),
  ]);
  for (const r of [me, card, rsvps, events, news]) if (!r.ok) return r as Exclude<typeof r, { ok: true }>;
  const ok = <T,>(r: { ok: boolean; data?: T }) => (r as { data: T }).data;
  const data: Home = {
    me: ok<Me>(me),
    card: ok<Card>(card),
    next: ok<{ rsvps: Rsvp[] }>(rsvps).rsvps[0] ?? null,
    open: ok<{ events: EventLite[] }>(events).events[0] ?? null,
    news: ok<{ announcements: Announcement[] }>(news).announcements,
  };
  return { ok: true as const, status: 200, data };
}

const TILES: Array<[string, string]> = [
  ["/app/events", "Events"],
  ["/app/perks", "Perks"],
  ["/app/mentorship", "Mentorship"],
  ["/app/jobs", "Jobs"],
];

export default function S12Home() {
  const { state, reload } = useLoad(loadHome);
  if (state.status === "error")
    return (
      <div className="state" role="alert">
        <p>Something went wrong loading your home. Pull to refresh.</p>
        <button className="btn ghost" type="button" onClick={() => void reload()}>Retry</button>
      </div>
    );
  return (
    <Gate
      state={state}
      retry={reload}
      loading={
        <div aria-busy="true" aria-label="Loading your home" style={{ display: "grid", gap: 12 }}>
          <div className="skeleton" style={{ height: 40, maxWidth: 260 }} />
          <div className="skeleton" style={{ height: 200, maxWidth: 340 }} />
          <div className="skeleton" style={{ height: 96 }} />
        </div>
      }
    >
      {(h) => {
        const name = h.me.preferredName || h.me.fullName?.split(" ")[0] || "";
        const up = h.next?.event ?? h.open;
        return (
          <>
            <h1 className="page-title">Shalom, {name}</h1>
            {h.card.status === "suspended" && <p className="banner" role="status" style={{ marginBottom: 16 }}>Your card is suspended. Contact the club.</p>}
            <div className="cols-2">
              <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
                <Link to="/app/card" aria-label="Open my card" style={{ textDecoration: "none", color: "inherit" }}>
                  <MemberCard card={h.card} compact />
                </Link>
                <section className="panel" aria-labelledby="next-h">
                  <p className="eyebrow" id="next-h">Next up</p>
                  {up ? (
                    <>
                      <h2 style={{ fontSize: 28, margin: "8px 0 4px" }}>{up.title}</h2>
                      <p className="muted">{ny(up.startsAt, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{up.neighborhood ? ` · ${up.neighborhood}` : ""}</p>
                      <p style={{ marginTop: 12 }}>
                        <Link className={`btn ${h.next ? "ghost" : "solid"}`} to={`/app/events?event=${up.id}`}>{h.next ? (h.next.status === "waitlisted" ? "On the waitlist" : "You're going") : "RSVP"}</Link>
                      </p>
                    </>
                  ) : (
                    <p className="muted" style={{ marginTop: 8 }}>No events scheduled. New dates are announced here first.</p>
                  )}
                </section>
              </div>
              <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
                <nav aria-label="Quick actions" className="list-cards" style={{ gridTemplateColumns: "1fr 1fr" }}>
                  {TILES.map(([to, label]) => (
                    <Link key={to} to={to} className="card-row" style={{ textDecoration: "none", padding: "26px 16px", fontFamily: "var(--display)", fontSize: 24 }}>{label}</Link>
                  ))}
                </nav>
                {h.me.careEnabled && (
                  <Link to="/app/care" className="card-row" style={{ textDecoration: "none", border: "1px solid var(--line)", padding: "22px 16px", fontFamily: "var(--display)", fontSize: 24 }}>Someone to talk to</Link>
                )}
                {h.news.length > 0 && (
                  <section aria-labelledby="news-h">
                    <p className="eyebrow" id="news-h">Announcements</p>
                    {h.news.map((a) => (
                      <article key={a.id} style={{ borderBottom: "1px solid var(--line)", padding: "14px 0" }}>
                        <h3 style={{ fontSize: 22 }}>{a.title}</h3>
                        <p className="muted" style={{ fontSize: 14 }}>{ny(a.publishedAt)}</p>
                        <Markdown text={a.bodyMd} />
                      </article>
                    ))}
                  </section>
                )}
              </div>
            </div>
          </>
        );
      }}
    </Gate>
  );
}
