import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, Field, Gate, Sheet, ny, toast, useLoad } from "../ui";
import { Markdown } from "../markdown";
import { getClerk } from "../../../shared/clerk";

export type MemberEvent = {
  id: string;
  title: string;
  category: string;
  tags: string[];
  status: "published" | "cancelled";
  startsAt: string;
  endsAt: string;
  when: string;
  venueName: string | null;
  address: string | null;
  neighborhood: string | null;
  capacity: number;
  seatsTaken: number;
  seatsLeft: number;
  maxGuests: number;
  rsvpClosesAt: string;
  rsvpClosed: boolean;
  descriptionMd: string;
  host: string | null;
  cancelNote: string | null;
  myRsvp: { status: "confirmed" | "waitlisted"; guests: number; dietary: string | null; waitlistNumber: number | null; promoted: boolean; checkedInAt: string | null } | null;
};

const NET = "Couldn't reach the club. Check your connection and try again.";
const fmt = (iso: string) => ny(iso, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function S14Events() {
  const [params, setParams] = useSearchParams();
  const seg = params.get("view") === "mine" ? "mine" : "upcoming";
  const openId = params.get("event");
  const { state, reload, setData } = useLoad<{ events: MemberEvent[] }>(
    () => (seg === "mine" ? api<{ rsvps: Array<{ event: MemberEvent }> }>("me/rsvps").then((r) => (r.ok ? { ...r, data: { events: r.data.rsvps.map((x) => x.event) } } : r)) : api<{ events: MemberEvent[] }>("events?scope=member")),
    [seg],
  );
  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p);
  };
  const replace = (e: MemberEvent) => state.status === "ok" && setData({ events: state.data.events.map((x) => (x.id === e.id ? e : x)) });
  return (
    <>
      <h1 className="page-title">Events</h1>
      <div className="tabs" role="tablist" aria-label="Events view">
        <button role="tab" type="button" aria-selected={seg === "upcoming"} onClick={() => setParams({})}>Upcoming</button>
        <button role="tab" type="button" aria-selected={seg === "mine"} onClick={() => setParams({ view: "mine" })}>My RSVPs</button>
      </div>
      <Gate state={state} retry={reload}>
        {({ events }) => (
          <>
            {events.length === 0 ? (
              <p className="state">{seg === "mine" ? "You haven't RSVP'd to anything yet." : "No events scheduled. New dates are announced here first."}</p>
            ) : (
              <div className="list-cards">
                {events.map((e) => (
                  <button key={e.id} type="button" className="card-row" onClick={() => setParam("event", e.id)} aria-haspopup="dialog">
                    <span className="eyebrow">{fmt(e.startsAt)}</span>
                    <span style={{ display: "block", font: "500 24px/1.2 var(--display)", margin: "6px 0" }}>{e.title}</span>
                    <span className="muted">
                      {e.status === "cancelled" ? "Cancelled" : e.myRsvp ? (e.myRsvp.status === "confirmed" ? "You're going" : `Waitlist #${e.myRsvp.waitlistNumber}`) : `${e.seatsLeft} of ${e.capacity} seats left`}
                      {e.neighborhood ? ` · ${e.neighborhood}` : ""}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {openId && (
              <EventSheet
                id={openId}
                initial={events.find((e) => e.id === openId)}
                onClose={() => setParam("event", null)}
                onChange={(e) => {
                  replace(e);
                  if (seg === "mine") void reload(true);
                }}
              />
            )}
          </>
        )}
      </Gate>
    </>
  );
}

function EventSheet({ id, initial, onClose, onChange }: { id: string; initial?: MemberEvent; onClose: () => void; onChange: (e: MemberEvent) => void }) {
  const { state, reload, setData } = useLoad(() => api<{ event: MemberEvent }>(`events/${id}`), [id]);
  const ev = state.status === "ok" ? state.data.event : initial;
  const [guests, setGuests] = useState<number | null>(null);
  const [dietary, setDietary] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seatTaken, setSeatTaken] = useState(false);

  if (!ev) return <Sheet title="Event" onClose={onClose}><Gate state={state} retry={reload}>{() => null}</Gate></Sheet>;
  const g = guests ?? ev.myRsvp?.guests ?? 0;
  const d = dietary ?? ev.myRsvp?.dietary ?? "";
  const update = (e: MemberEvent) => {
    setData({ event: e });
    onChange(e);
    setGuests(null);
    setDietary(null);
  };

  async function rsvp(expect: "seat" | "any") {
    setBusy(true);
    setError("");
    setSeatTaken(false);
    const r = await api<{ event: MemberEvent }>(`events/${id}/rsvp`, { body: { guests: g, dietary: d || null, expect } });
    setBusy(false);
    if (r.ok) {
      update(r.data.event);
      return toast(r.data.event.myRsvp?.status === "confirmed" ? "You're going" : "You're on the waitlist", 2500);
    }
    if (r.error.code === "seat_taken") {
      setSeatTaken(true);
      return void reload(true);
    }
    setError(r.status === 0 ? NET : r.error.message);
    if (r.status === 409) void reload(true);
  }

  async function cancel() {
    setBusy(true);
    setError("");
    const r = await api<{ event: MemberEvent }>(`events/${id}/rsvp`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) return setError(r.status === 0 ? NET : r.error.message);
    update(r.data.event);
    toast(ev!.myRsvp?.status === "waitlisted" ? "You left the waitlist" : "RSVP cancelled");
  }

  async function calendar() {
    const clerk = await getClerk();
    const token = await clerk.session?.getToken();
    const res = await fetch(`/api/v1/events/${id}/ics`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
    if (!res?.ok) return toast("Couldn't create the calendar file.", 3000);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `${ev!.title.replace(/[^\w ]+/g, "")}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const mine = ev.myRsvp;
  const full = ev.seatsLeft < 1 + g;
  return (
    <Sheet title={ev.title} onClose={onClose}>
      {mine?.promoted && mine.status === "confirmed" && <p className="banner" role="status" style={{ marginTop: 12 }}>A seat opened. You're going.</p>}
      {ev.status === "cancelled" ? (
        <div className="banner" role="status" style={{ marginTop: 12 }}>
          <p>This event was cancelled</p>
          {ev.cancelNote && <p className="muted">{ev.cancelNote}</p>}
        </div>
      ) : null}
      <dl className="kv" style={{ marginTop: 14 }}>
        <dt>When</dt><dd>{fmt(ev.startsAt)} – {ny(ev.endsAt, { hour: "numeric", minute: "2-digit" })}</dd>
        <dt>Where</dt><dd>{[ev.venueName, ev.address].filter(Boolean).join(", ") || ev.neighborhood || "—"}</dd>
        {ev.host && (<><dt>Host</dt><dd>{ev.host}</dd></>)}
        <dt>Seats</dt><dd>{ev.seatsLeft} of {ev.capacity} seats left</dd>
        <dt>Guests</dt><dd>{ev.maxGuests ? `You may bring ${ev.maxGuests} guest${ev.maxGuests > 1 ? "s" : ""}` : "Members only, no guests"}</dd>
      </dl>
      <Markdown text={ev.descriptionMd} />
      {ev.status !== "cancelled" && (
        <div style={{ marginTop: 18 }}>
          {ev.maxGuests > 0 && !ev.rsvpClosed && (
            <div className="field">
              <span className="label" id="guests-l">Guests</span>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }} role="group" aria-labelledby="guests-l">
                <button className="btn ghost" type="button" aria-label="Fewer guests" disabled={g <= 0 || busy} onClick={() => setGuests(g - 1)}>−</button>
                <output aria-live="polite" style={{ minWidth: 24, textAlign: "center", fontSize: 20 }}>{g}</output>
                <button className="btn ghost" type="button" aria-label="More guests" disabled={g >= ev.maxGuests || busy} onClick={() => setGuests(g + 1)}>+</button>
              </div>
            </div>
          )}
          {!ev.rsvpClosed && (
            <Field id="dietary" label="Dietary note (optional)">
              <input id="dietary" maxLength={120} value={d} onChange={(e) => setDietary(e.target.value)} />
            </Field>
          )}
          <div className="row-actions">
            {ev.rsvpClosed && !mine ? (
              <button className="btn solid" type="button" disabled>RSVPs closed</button>
            ) : mine?.status === "confirmed" ? (
              <>
                <p style={{ alignSelf: "center" }}>You're going</p>
                {(guests !== null || dietary !== null) && <button className="btn solid" type="button" disabled={busy} onClick={() => void rsvp("any")}>{busy ? "Sending…" : "Save changes"}</button>}
                {!ev.rsvpClosed && <button className="btn ghost" type="button" disabled={busy} onClick={cancel}>Cancel RSVP</button>}
              </>
            ) : mine?.status === "waitlisted" ? (
              <>
                <p style={{ alignSelf: "center" }}>You're #{mine.waitlistNumber} on the waitlist</p>
                <button className="btn ghost" type="button" disabled={busy} onClick={cancel}>Leave waitlist</button>
              </>
            ) : seatTaken ? (
              <>
                <p role="alert" style={{ alignSelf: "center" }}>That last seat was just taken. Join the waitlist?</p>
                <button className="btn solid" type="button" disabled={busy} onClick={() => void rsvp("any")}>{busy ? "Sending…" : "Join waitlist"}</button>
              </>
            ) : full ? (
              <button className="btn solid" type="button" disabled={busy} onClick={() => void rsvp("any")}>{busy ? "Sending…" : "Join waitlist"}</button>
            ) : (
              <button className="btn solid" type="button" disabled={busy} onClick={() => void rsvp("seat")}>{busy ? "Sending…" : "RSVP"}</button>
            )}
            <button className="btn ghost" type="button" onClick={calendar}>Add to calendar</button>
          </div>
          {ev.rsvpClosed && mine && <p className="muted" style={{ marginTop: 8 }}>RSVPs closed</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
      )}
    </Sheet>
  );
}
