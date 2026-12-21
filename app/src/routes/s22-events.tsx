import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, Field, Gate, LoadError, Loading, ny, toast, useLoad } from "../ui";
import { getClerk } from "../../../shared/clerk";

type AdminEvent = {
  id: string;
  title: string;
  category: string;
  tags: string[];
  visibility: "public" | "members";
  status: "draft" | "published" | "cancelled";
  startsAt: string;
  endsAt: string;
  venueName: string | null;
  address: string | null;
  neighborhood: string | null;
  capacity: number;
  maxGuests: number;
  rsvpClosesAt: string;
  descriptionMd: string;
  host: string | null;
  cancelNote: string | null;
  seatsTaken: number;
  waitlisted: number;
};
type Attendee = { userId: string; name: string; memberNo: string | null; status: string; guests: number; dietary: string | null; waitlistPos: number | null; checkedInAt: string | null };
type Defaults = { capacity: number; maxGuests: number; rsvpClosesHoursBefore: number };
const NET = "Couldn't reach the club. Check your connection and try again.";
const CATS = ["dinners", "career", "remembrance", "community"];

/** datetime-local (America/New_York wall time) ↔ ISO. */
function toLocal(iso: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
function fromLocal(local: string) {
  if (!local) return "";
  const guess = new Date(`${local}:00Z`);
  const offset = toLocal(guess.toISOString()) === local ? 0 : (Date.parse(`${toLocal(guess.toISOString())}:00Z`) - guess.getTime()) / 60000;
  return new Date(guess.getTime() - offset * 60000).toISOString();
}

export default function S22Events() {
  const [params, setParams] = useSearchParams();
  const filter = params.get("filter") ?? "upcoming";
  const editing = params.get("id");
  const mode = params.get("mode");
  const { state, reload } = useLoad(() => api<{ events: AdminEvent[]; defaults: Defaults }>(`admin/events?filter=${filter}`), [filter]);
  const set = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v ? p.set(k, v) : p.delete(k));
    setParams(p);
  };
  if (mode === "checkin" && editing) return <CheckIn id={editing} onExit={() => set({ mode: null })} />;
  return (
    <>
      <h1 className="page-title">Events</h1>
      <div className="tabs" role="tablist" aria-label="Event filter">
        {[["upcoming", "Upcoming"], ["past", "Past"], ["drafts", "Drafts"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => set({ filter: k, id: null })}>{l}</button>
        ))}
        <button type="button" className="btn solid" onClick={() => set({ id: "new" })}>New event</button>
      </div>
      <Gate state={state} retry={reload}>
        {(d) => (
          <div className={editing ? "cols-2" : ""}>
            <div className={editing ? "hide-phone" : ""}>
              {d.events.length === 0 ? (
                <p className="state">No events here.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Event</th><th>Starts</th><th>Status</th><th>Seats</th><th>Waitlist</th></tr></thead>
                    <tbody>
                      {d.events.map((e) => (
                        <tr key={e.id}>
                          <td><button className="linkbtn" type="button" onClick={() => set({ id: e.id })}>{e.title}</button></td>
                          <td>{ny(e.startsAt, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
                          <td><span className="chip">{e.status}</span> <span className="muted">{e.visibility}</span></td>
                          <td>{e.seatsTaken}/{e.capacity}</td>
                          <td>{e.waitlisted}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            {editing && (
              <Editor
                key={editing}
                id={editing === "new" ? null : editing}
                defaults={d.defaults}
                onSaved={(e) => {
                  set({ id: e.id });
                  void reload(true);
                }}
                onClose={() => set({ id: null })}
                onCheckIn={() => set({ mode: "checkin" })}
              />
            )}
          </div>
        )}
      </Gate>
    </>
  );
}

function blank(d: Defaults) {
  const start = new Date(Date.now() + 14 * 86_400_000);
  start.setUTCHours(23, 0, 0, 0);
  return {
    title: "",
    category: "dinners",
    tags: "",
    visibility: "members",
    startsAt: toLocal(start.toISOString()),
    endsAt: toLocal(new Date(start.getTime() + 3 * 3_600_000).toISOString()),
    venueName: "",
    address: "",
    neighborhood: "",
    capacity: String(d.capacity),
    maxGuests: String(d.maxGuests),
    rsvpClosesAt: toLocal(new Date(start.getTime() - d.rsvpClosesHoursBefore * 3_600_000).toISOString()),
    descriptionMd: "",
    host: "",
  };
}

function Editor({ id, defaults, onSaved, onClose, onCheckIn }: { id: string | null; defaults: Defaults; onSaved: (e: AdminEvent) => void; onClose: () => void; onCheckIn: () => void }) {
  const loaded = useLoad(() => (id ? api<{ event: AdminEvent }>(`admin/events/${id}`) : Promise.resolve({ ok: true as const, status: 200, data: { event: null as unknown as AdminEvent } })), [id]);
  const [form, setForm] = useState<ReturnType<typeof blank> | null>(id ? null : blank(defaults));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelNote, setCancelNote] = useState("");
  const [tab, setTab] = useState<"edit" | "attendees">("edit");
  const ev = loaded.state.status === "ok" ? loaded.state.data.event : null;
  useEffect(() => {
    if (ev && !form)
      setForm({
        title: ev.title,
        category: ev.category,
        tags: ev.tags.join(", "),
        visibility: ev.visibility,
        startsAt: toLocal(ev.startsAt),
        endsAt: toLocal(ev.endsAt),
        venueName: ev.venueName ?? "",
        address: ev.address ?? "",
        neighborhood: ev.neighborhood ?? "",
        capacity: String(ev.capacity),
        maxGuests: String(ev.maxGuests),
        rsvpClosesAt: toLocal(ev.rsvpClosesAt),
        descriptionMd: ev.descriptionMd,
        host: ev.host ?? "",
      });
  }, [ev, form]);
  if (loaded.state.status === "loading" || !form) return <Loading rows={2} />;
  if (loaded.state.status !== "ok") return <LoadError retry={loaded.reload} />;
  const body = () => ({
    ...form,
    tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
    startsAt: fromLocal(form.startsAt),
    endsAt: fromLocal(form.endsAt),
    rsvpClosesAt: fromLocal(form.rsvpClosesAt),
    capacity: Number(form.capacity),
    maxGuests: Number(form.maxGuests),
  });
  async function save(status?: "published" | "cancelled") {
    setBusy(status ?? "save");
    setErrors({});
    const payload = status === "cancelled" ? { status, cancelNote } : { ...body(), ...(status ? { status } : {}) };
    const r = id ? await api<{ event: AdminEvent }>(`admin/events/${id}`, { method: "PATCH", body: payload }) : await api<{ event: AdminEvent }>("admin/events", { body: payload });
    if (r.ok && !id && status === "published") {
      const p = await api<{ event: AdminEvent }>(`admin/events/${r.data.event.id}`, { method: "PATCH", body: { status: "published" } });
      setBusy(null);
      if (!p.ok) return setErrors({ form: p.error.message });
      toast("Published");
      return onSaved(p.data.event);
    }
    setBusy(null);
    if (!r.ok) return setErrors(r.error.fields ? { ...r.error.fields, form: r.error.message } : { form: r.status === 0 ? NET : r.error.message });
    toast(status === "published" ? "Published" : status === "cancelled" ? "Cancelled; everyone with an RSVP is being emailed" : "Draft saved", 3000);
    onSaved(r.data.event);
  }
  async function duplicate() {
    const r = await api<{ event: AdminEvent }>(`admin/events/${id}/duplicate`, { method: "POST" });
    if (!r.ok) return toast(r.status === 0 ? NET : r.error.message, 3000);
    toast("Duplicated as a draft");
    onSaved(r.data.event);
  }
  async function remove() {
    const r = await api(`admin/events/${id}`, { method: "DELETE" });
    if (!r.ok) return toast(r.status === 0 ? NET : r.error.message, 3000);
    toast("Draft deleted");
    onClose();
  }
  const f = (k: keyof typeof form) => ({ id: `ev-${k}`, value: form[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value }), "aria-invalid": !!errors[k] });
  const status = ev?.status ?? "draft";
  return (
    <section className="panel" aria-label="Event editor">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ fontSize: 28, margin: 0 }}>{id ? ev?.title : "New event"} {id && <span className="chip">{status}</span>}</h2>
        <button className="btn ghost" type="button" onClick={onClose}>Close</button>
      </div>
      {id && (
        <div className="tabs" role="tablist" style={{ marginTop: 12 }}>
          <button type="button" role="tab" aria-selected={tab === "edit"} onClick={() => setTab("edit")}>Details</button>
          <button type="button" role="tab" aria-selected={tab === "attendees"} onClick={() => setTab("attendees")}>Attendees</button>
        </div>
      )}
      {tab === "attendees" && id ? (
        <Attendees id={id} onCheckIn={onCheckIn} />
      ) : status === "cancelled" ? (
        <p className="banner" style={{ marginTop: 12 }}>Cancelled. {ev?.cancelNote}</p>
      ) : (
        <form noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Field id="ev-title" label="Title" error={errors.title}><input {...f("title")} maxLength={120} /></Field>
          <div className="cols-2" style={{ gap: "0 16px" }}>
            <Field id="ev-category" label="Category" error={errors.category}><select {...f("category")}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field id="ev-visibility" label="Visibility" error={errors.visibility}><select {...f("visibility")}><option value="members">members</option><option value="public">public</option></select></Field>
            <Field id="ev-startsAt" label="Starts (New York)" error={errors.startsAt}><input type="datetime-local" {...f("startsAt")} /></Field>
            <Field id="ev-endsAt" label="Ends (New York)" error={errors.endsAt}><input type="datetime-local" {...f("endsAt")} /></Field>
            <Field id="ev-capacity" label="Capacity" error={errors.capacity}><input type="number" min={1} {...f("capacity")} /></Field>
            <Field id="ev-maxGuests" label="Max guests per member (0–3)" error={errors.maxGuests}><input type="number" min={0} max={3} {...f("maxGuests")} /></Field>
            <Field id="ev-rsvpClosesAt" label="RSVP closes (New York)" error={errors.rsvpClosesAt}><input type="datetime-local" {...f("rsvpClosesAt")} /></Field>
            <Field id="ev-tags" label="Tags (comma separated)" hint="Use welcome for welcome dinners." error={errors.tags}><input {...f("tags")} /></Field>
            <Field id="ev-venueName" label="Venue name" error={errors.venueName}><input {...f("venueName")} /></Field>
            <Field id="ev-neighborhood" label="Neighborhood (shown publicly)" error={errors.neighborhood}><input {...f("neighborhood")} /></Field>
          </div>
          <Field id="ev-address" label="Address (members only)" error={errors.address}><input {...f("address")} /></Field>
          <Field id="ev-host" label="Host" error={errors.host}><input {...f("host")} /></Field>
          <Field id="ev-descriptionMd" label="Description (Markdown)" error={errors.descriptionMd}><textarea {...f("descriptionMd")} /></Field>
          <div className="row-actions">
            <button className="btn ghost" type="submit" disabled={!!busy}>{busy === "save" ? "Sending…" : status === "draft" ? "Save draft" : "Save"}</button>
            {status === "draft" && <button className="btn solid" type="button" disabled={!!busy} onClick={() => void save("published")}>{busy === "published" ? "Sending…" : "Publish"}</button>}
            {id && <button className="btn ghost" type="button" onClick={duplicate}>Duplicate</button>}
            {id && status === "draft" && <button className="btn ghost" type="button" onClick={remove}>Delete draft</button>}
          </div>
          {errors.form && <p className="form-error" role="alert">{errors.form}</p>}
          {status === "published" && (
            <div style={{ marginTop: 18, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <Field id="cancel-note" label="Cancellation note (sent to everyone who RSVP'd)" error={errors.cancelNote}>
                <textarea id="cancel-note" maxLength={500} value={cancelNote} onChange={(e) => setCancelNote(e.target.value)} />
              </Field>
              <button className="btn ghost" type="button" disabled={!!busy} onClick={() => void save("cancelled")}>{busy === "cancelled" ? "Sending…" : "Cancel event"}</button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}

async function downloadCsv(id: string) {
  const clerk = await getClerk();
  const token = await clerk.session?.getToken();
  const res = await fetch(`/api/v1/admin/events/${id}/attendees.csv`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
  if (!res?.ok) return toast("Couldn't export the list.", 3000);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `attendees-${id}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Attendees({ id, onCheckIn }: { id: string; onCheckIn: () => void }) {
  const { state, reload } = useLoad(() => api<{ attendees: Attendee[] }>(`admin/events/${id}/attendees`), [id]);
  async function checkIn(userId: string) {
    const r = await api<{ result: string; checkedInAt?: string }>(`admin/events/${id}/checkins`, { body: { memberId: userId } });
    if (!r.ok) return toast(r.status === 0 ? NET : r.error.message, 3000);
    toast(r.data.result === "already" ? `Already checked in at ${ny(r.data.checkedInAt!, { hour: "numeric", minute: "2-digit" })}` : "Checked in");
    void reload(true);
  }
  return (
    <>
      <div className="row-actions">
        <button className="btn ghost" type="button" onClick={() => void downloadCsv(id)}>Export CSV</button>
        <button className="btn solid" type="button" onClick={onCheckIn}>Check-in mode</button>
      </div>
      <Gate state={state} retry={reload}>
        {(d) =>
          d.attendees.length === 0 ? (
            <p className="state">No RSVPs yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Member</th><th>Status</th><th>Guests</th><th>Dietary</th><th>Checked in</th></tr></thead>
                <tbody>
                  {d.attendees.map((a) => (
                    <tr key={a.userId}>
                      <td>{a.name} <span className="muted">{a.memberNo}</span></td>
                      <td>{a.status}{a.status === "waitlisted" ? ` #${a.waitlistPos}` : ""}</td>
                      <td>{a.guests}</td>
                      <td>{a.dietary ?? "—"}</td>
                      <td>{a.checkedInAt ? ny(a.checkedInAt, { hour: "numeric", minute: "2-digit" }) : a.status === "confirmed" ? <button className="linkbtn" type="button" onClick={() => void checkIn(a.userId)}>Check in</button> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Gate>
    </>
  );
}

/* ---------- check-in mode (phone) ---------- */
type Result = { result: "checked_in" | "already" | "not_on_list" | "card_not_valid"; name?: string; guests?: number; checkedInAt?: string };
const QUEUE = (id: string) => `ws-checkin-queue-${id}`;
const readQueue = (id: string): Array<{ token?: string; memberId?: string; at: string }> => {
  try {
    return JSON.parse(localStorage.getItem(QUEUE(id)) ?? "[]");
  } catch {
    return [];
  }
};
const writeQueue = (id: string, q: unknown[]) => {
  try {
    localStorage.setItem(QUEUE(id), JSON.stringify(q));
  } catch {
    /* storage unavailable: scans stay in memory for this tab */
  }
};

function banner(r: Result) {
  if (r.result === "checked_in") return `Checked in: ${r.name}${r.guests ? ` (+${r.guests})` : ""}`;
  if (r.result === "already") return `Already checked in at ${ny(r.checkedInAt!, { hour: "numeric", minute: "2-digit" })}`;
  if (r.result === "not_on_list") return "Not on the list";
  return "Card not valid";
}

function CheckIn({ id, onExit }: { id: string; onExit: () => void }) {
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [camera, setCamera] = useState<"off" | "on" | "denied" | "unsupported">("off");
  const [queued, setQueued] = useState(readQueue(id).length);
  const [q, setQ] = useState("");
  const [matches, setMatches] = useState<Attendee[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastRef = useRef<string>("");

  const submit = useCallback(
    async (payload: { token?: string; memberId?: string }) => {
      const at = new Date().toISOString();
      const r = await api<Result>(`admin/events/${id}/checkins`, { body: { ...payload, at } });
      if (r.ok) return setMsg({ text: banner(r.data), ok: r.data.result === "checked_in" });
      if (r.status === 0) {
        const next = [...readQueue(id), { ...payload, at }];
        writeQueue(id, next);
        setQueued(next.length);
        return setMsg({ text: `Offline — saved. ${next.length} waiting to send.`, ok: true });
      }
      setMsg({ text: r.error.message, ok: false });
    },
    [id],
  );

  const flush = useCallback(async () => {
    const pending = readQueue(id);
    const left: typeof pending = [];
    for (const p of pending) {
      const r = await api<Result>(`admin/events/${id}/checkins`, { body: p });
      if (!r.ok && r.status === 0) left.push(p);
    }
    writeQueue(id, left);
    setQueued(left.length);
  }, [id]);

  useEffect(() => {
    window.addEventListener("online", flush);
    void flush();
    return () => window.removeEventListener("online", flush);
  }, [flush]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  async function startCamera() {
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
    if (!BD || !navigator.mediaDevices?.getUserMedia) return setCamera("unsupported");
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
    } catch {
      return setCamera("denied");
    }
    setCamera("on");
    const video = videoRef.current!;
    video.srcObject = streamRef.current;
    await video.play();
    const detector = new BD({ formats: ["qr_code"] });
    const tick = async () => {
      if (!streamRef.current) return;
      const codes = await detector.detect(video).catch(() => []);
      const raw = codes.map((c) => c.rawValue).find((v) => /\/v\/[A-Za-z0-9_-]{24}/.test(v));
      if (raw && raw !== lastRef.current) {
        lastRef.current = raw;
        await submit({ token: raw });
        setTimeout(() => (lastRef.current = ""), 3000);
      }
      requestAnimationFrame(() => void tick());
    };
    void tick();
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const r = await api<{ attendees: Attendee[] }>(`admin/events/${id}/attendees?q=${encodeURIComponent(q)}`);
    setMatches(r.ok ? r.data.attendees.filter((a) => a.status === "confirmed") : []);
  }

  return (
    <section aria-label="Check-in mode">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h1 className="page-title" style={{ margin: 0 }}>Check-in</h1>
        <button className="btn ghost" type="button" onClick={onExit}>Done</button>
      </div>
      {msg && <p className="banner" role="status" style={{ marginTop: 12, borderLeftColor: msg.ok ? "var(--accent)" : "var(--ink)", fontSize: 20 }}>{msg.text}</p>}
      {queued > 0 && <p className="chip" style={{ marginTop: 8 }}>{queued} check-in{queued > 1 ? "s" : ""} waiting to send</p>}
      <div style={{ marginTop: 14 }}>
        <video ref={videoRef} playsInline muted aria-label="Camera preview" style={{ width: "100%", maxWidth: 480, display: camera === "on" ? "block" : "none", border: "1px solid var(--line)" }} />
        {camera === "off" && <button className="btn solid" type="button" onClick={startCamera}>Scan cards</button>}
        {camera === "denied" && <p role="alert">Allow camera access to scan cards, or search by name</p>}
        {camera === "unsupported" && <p role="alert">This browser can't scan here. Search by name below.</p>}
      </div>
      <form role="search" onSubmit={search} style={{ display: "flex", gap: 10, marginTop: 18, maxWidth: 520 }}>
        <div className="field" style={{ flex: 1, marginTop: 0 }}>
          <label htmlFor="ci-q" className="sr-only">Search by name or member number</label>
          <input id="ci-q" type="search" placeholder="Name or WS-0001" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn ghost" type="submit">Search</button>
      </form>
      <ul style={{ listStyle: "none", marginTop: 10 }}>
        {matches.map((a) => (
          <li key={a.userId} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
            <span>{a.name} <span className="muted">{a.memberNo}{a.guests ? ` · +${a.guests}` : ""}</span></span>
            {a.checkedInAt ? <span className="muted">Checked in</span> : <button className="btn ghost" type="button" onClick={() => void submit({ memberId: a.userId })}>Check in</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
