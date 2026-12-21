import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, Field, Gate, LoadError, Loading, SubmitButton, ny, toast, useLoad } from "../ui";
import type { Role } from "../session";

type MemberRow = { id: string; memberNo: string | null; name: string; email: string; since: string | null; status: string | null; roles: Role[]; lastEvent: string | null; mentorMatched: boolean; deletionScheduledAt: string | null };
type Detail = {
  member: { id: string; email: string; fullName: string | null; preferredName: string | null; phone: string | null; zip: string | null; instagram: string | null; dietary: string | null; roles: Role[]; memberNo: string | null; since: string | null; cardStatus: string | null; suspendedReason: string | null; deletionScheduledAt: string | null };
  cardHistory: Array<{ kind: string; reason: string | null; at: string; by: string | null }>;
  rsvps: Array<{ title: string; startsAt: string; status: string; guests: number; checkedInAt: string | null }>;
};
type Setting = { key: string; type: string; default: unknown; current: unknown; min?: number; max?: number; values?: string[] };
type Announcement = { id: string; title: string; bodyMd: string; publishedAt: string; author: string | null };

const ROLES: Role[] = ["applicant", "member", "verifier", "events", "partners", "mentorship", "jobs", "care_coordinator", "admin"];
const NET = "Couldn't reach the club. Check your connection and try again.";

export default function S21Members() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "members";
  return (
    <>
      <h1 className="page-title">Members</h1>
      <div className="tabs" role="tablist" aria-label="Members sections">
        {[["members", "Members"], ["announcements", "Announcements"], ["settings", "Settings"]].map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setParams({ tab: k })}>{l}</button>
        ))}
      </div>
      {tab === "members" && <MembersTab />}
      {tab === "announcements" && <AnnouncementsTab />}
      {tab === "settings" && <SettingsTab />}
    </>
  );
}

function MembersTab() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const selected = params.get("id");
  const [draft, setDraft] = useState(q);
  const { state, reload } = useLoad(() => api<{ members: MemberRow[] }>(`admin/members?q=${encodeURIComponent(q)}`), [q]);
  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v ? p.set(k, v) : p.delete(k));
    setParams(p);
  };
  return (
    <>
      <form role="search" onSubmit={(e) => { e.preventDefault(); go({ q: draft || null, id: null }); }} style={{ display: "flex", gap: 10, maxWidth: 560 }}>
        <div className="field" style={{ flex: 1, marginTop: 0 }}>
          <label htmlFor="member-q" className="sr-only">Search by name, email or member number</label>
          <input id="member-q" type="search" placeholder="Name, email or WS-0001" value={draft} onChange={(e) => setDraft(e.target.value)} />
        </div>
        <button className="btn ghost" type="submit">Search</button>
      </form>
      <div className={selected ? "cols-2" : ""} style={{ marginTop: 16 }}>
        <div className={selected ? "hide-phone" : ""}>
          <Gate state={state} retry={reload}>
            {(d) =>
              d.members.length === 0 ? (
                <p className="state">No results.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Member no.</th><th>Name</th><th>Since</th><th>Status</th><th>Last event attended</th><th>Mentor</th></tr></thead>
                    <tbody>
                      {d.members.map((m) => (
                        <tr key={m.id}>
                          <td>{m.memberNo ?? "staff"}</td>
                          <td><button className="linkbtn" type="button" onClick={() => go({ id: m.id })}>{m.name}</button></td>
                          <td>{m.since ?? "—"}</td>
                          <td>
                            {m.status && <span className="chip">{m.status}</span>}{" "}
                            {m.deletionScheduledAt && <span className="chip">deletion {ny(m.deletionScheduledAt)}</span>}
                          </td>
                          <td>{m.lastEvent ?? "—"}</td>
                          <td>{m.mentorMatched ? "Yes" : "No"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            }
          </Gate>
        </div>
        {selected && <MemberDetail id={selected} onClose={() => go({ id: null })} onChanged={() => void reload(true)} />}
      </div>
    </>
  );
}

function MemberDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const { state, reload } = useLoad(() => api<Detail>(`admin/members/${id}`), [id]);
  const [reason, setReason] = useState("");
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (state.status === "loading") return <Loading rows={2} />;
  if (state.status !== "ok") return <LoadError retry={reload} />;
  const { member: m, cardHistory, rsvps } = state.data;
  const currentRoles = roles ?? m.roles;
  async function act(path: string, body?: unknown, label = "") {
    setBusy(path);
    setError("");
    const r = await api(`admin/members/${id}/${path}`, { method: path === "roles" ? "PUT" : "POST", body: body ?? {} });
    setBusy(null);
    if (!r.ok) return setError(r.status === 0 ? NET : r.error.fields?.reason ?? r.error.message);
    toast(label || "Saved");
    setReason("");
    setRoles(null);
    void reload(true);
    onChanged();
  }
  return (
    <section className="panel" aria-label="Member detail">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <h2 style={{ fontSize: 30, margin: 0 }}>{m.fullName ?? m.email}</h2>
        <button className="btn ghost" type="button" onClick={onClose}>Close</button>
      </div>
      {m.deletionScheduledAt && <p className="chip" style={{ marginTop: 8 }}>Deletion scheduled {ny(m.deletionScheduledAt)}</p>}
      <dl className="kv" style={{ marginTop: 12 }}>
        <dt>Email</dt><dd>{m.email}</dd>
        <dt>Preferred name</dt><dd>{m.preferredName ?? "—"}</dd>
        <dt>Phone</dt><dd>{m.phone ?? "—"}</dd>
        <dt>ZIP</dt><dd>{m.zip ?? "—"}</dd>
        <dt>Instagram</dt><dd>{m.instagram ?? "—"}</dd>
        <dt>Dietary</dt><dd>{m.dietary ?? "—"}</dd>
        <dt>Member no.</dt><dd>{m.memberNo ?? "—"}</dd>
        <dt>Card</dt><dd>{m.cardStatus ?? "—"}{m.suspendedReason ? ` — ${m.suspendedReason}` : ""}</dd>
      </dl>
      {m.memberNo && (
        <>
          <h3 style={{ marginTop: 18 }}>Card</h3>
          {m.cardStatus === "active" ? (
            <form onSubmit={(e) => { e.preventDefault(); void act("card/suspend", { reason }, "Card suspended"); }} noValidate>
              <Field id="suspend-reason" label="Reason for suspension" hint="Required, up to 200 characters.">
                <input id="suspend-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <div className="row-actions">
                <SubmitButton busy={busy === "card/suspend"}>Suspend card</SubmitButton>
                <button className="btn ghost" type="button" disabled={!!busy} onClick={() => void act("card/reissue", undefined, "Card reissued")}>Reissue card</button>
              </div>
            </form>
          ) : (
            <div className="row-actions">
              <button className="btn solid" type="button" disabled={!!busy} onClick={() => void act("card/reinstate", undefined, "Card reinstated")}>Reinstate</button>
              <button className="btn ghost" type="button" disabled={!!busy} onClick={() => void act("card/reissue", undefined, "Card reissued")}>Reissue card</button>
            </div>
          )}
          <h3 style={{ marginTop: 18 }}>Card history</h3>
          <ul style={{ listStyle: "none" }}>
            {cardHistory.map((h, i) => <li key={i} className="muted">{ny(h.at)} · {h.kind}{h.reason ? ` — ${h.reason}` : ""}{h.by ? ` (${h.by})` : ""}</li>)}
          </ul>
        </>
      )}
      <h3 style={{ marginTop: 18 }}>RSVP history</h3>
      {rsvps.length ? (
        <ul style={{ listStyle: "none" }}>{rsvps.map((r, i) => <li key={i} className="muted">{ny(r.startsAt)} · {r.title} · {r.status}{r.guests ? ` +${r.guests}` : ""}{r.checkedInAt ? " · attended" : ""}</li>)}</ul>
      ) : (
        <p className="muted">No RSVPs yet.</p>
      )}
      <fieldset style={{ marginTop: 18 }}>
        <legend>Staff roles</legend>
        {ROLES.map((r) => (
          <label key={r} className="check" style={{ display: "inline-flex", marginRight: 16 }}>
            <input type="checkbox" checked={currentRoles.includes(r)} onChange={(e) => setRoles(e.target.checked ? [...currentRoles, r] : currentRoles.filter((x) => x !== r))} /> {r.replace("_", " ")}
          </label>
        ))}
        <div><button className="btn ghost" type="button" disabled={!roles || !!busy} onClick={() => void act("roles", { roles: currentRoles }, "Roles saved")}>{busy === "roles" ? "Sending…" : "Change roles"}</button></div>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}

function AnnouncementsTab() {
  const { state, reload } = useLoad(() => api<{ announcements: Announcement[] }>("admin/announcements"));
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function publish(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await api<{ recipients: number }>("admin/announcements", { body: { title, bodyMd: body } });
    setBusy(false);
    if (!r.ok) return setErrors(r.error.fields ?? { form: r.status === 0 ? NET : r.error.message });
    setErrors({});
    setTitle("");
    setBody("");
    toast(`Published · emailing ${r.data.recipients} member${r.data.recipients === 1 ? "" : "s"} with news on`, 3000);
    void reload(true);
  }
  async function remove(id: string) {
    const r = await api(`admin/announcements/${id}`, { method: "DELETE" });
    if (!r.ok) return toast(r.status === 0 ? NET : r.error.message, 3000);
    toast("Deleted");
    void reload(true);
  }
  return (
    <div className="cols-2">
      <form className="form" onSubmit={publish} noValidate aria-label="New announcement">
        <Field id="ann-title" label="Title" hint="Up to 80 characters." error={errors.title}><input id="ann-title" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field id="ann-body" label="Body (Markdown)" hint="Up to 2,000 characters." error={errors.bodyMd}><textarea id="ann-body" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
        <div style={{ marginTop: 16 }}><SubmitButton busy={busy}>Publish</SubmitButton></div>
        {errors.form && <p className="form-error" role="alert">{errors.form}</p>}
      </form>
      <Gate state={state} retry={reload}>
        {(d) =>
          d.announcements.length === 0 ? (
            <p className="state">No announcements yet.</p>
          ) : (
            <table className="table">
              <thead><tr><th>Title</th><th>Date</th><th>Author</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {d.announcements.map((a) => (
                  <tr key={a.id}><td>{a.title}</td><td>{ny(a.publishedAt)}</td><td>{a.author ?? "—"}</td><td><button className="linkbtn" type="button" onClick={() => void remove(a.id)}>Delete</button></td></tr>
                ))}
              </tbody>
            </table>
          )
        }
      </Gate>
    </div>
  );
}

function SettingsTab() {
  const { state, reload } = useLoad(() => api<{ settings: Setting[] }>("admin/settings"));
  return (
    <Gate state={state} retry={reload}>
      {(d) => (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Setting</th><th>Default</th><th>Current</th></tr></thead>
            <tbody>{d.settings.map((s) => <SettingRow key={s.key} s={s} onSaved={() => void reload(true)} />)}</tbody>
          </table>
        </div>
      )}
    </Gate>
  );
}

const show = (v: unknown) => (Array.isArray(v) ? v.join(", ") : v === "" ? "(empty)" : String(v));

function SettingRow({ s, onSaved }: { s: Setting; onSaved: () => void }) {
  const [value, setValue] = useState(Array.isArray(s.current) ? (s.current as string[]).join("\n") : String(s.current));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = `set-${s.key.replace(/\W/g, "-")}`;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const parsed = s.type === "number" ? Number(value) : s.type === "boolean" ? value === "true" : s.type === "list" ? value.split("\n").map((x) => x.trim()).filter(Boolean) : value;
    const r = await api(`admin/settings/${encodeURIComponent(s.key)}`, { method: "PUT", body: { value: parsed } });
    setBusy(false);
    if (!r.ok) return setError(r.status === 0 ? NET : r.error.message);
    setError("");
    toast(`Saved ${s.key}`);
    onSaved();
  }
  return (
    <tr>
      <td><label htmlFor={id}><code>{s.key}</code></label></td>
      <td className="muted">{show(s.default)}</td>
      <td>
        <form onSubmit={save} noValidate style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
          <div className="field" style={{ marginTop: 0, minWidth: 220, flex: 1 }}>
            {s.type === "boolean" ? (
              <select id={id} value={value} onChange={(e) => setValue(e.target.value)}><option value="true">true</option><option value="false">false</option></select>
            ) : s.type === "enum" ? (
              <select id={id} value={value} onChange={(e) => setValue(e.target.value)}>{s.values!.map((v) => <option key={v}>{v}</option>)}</select>
            ) : s.type === "list" ? (
              <textarea id={id} value={value} onChange={(e) => setValue(e.target.value)} aria-describedby={`${id}-hint`} />
            ) : (
              <input id={id} type={s.type === "number" ? "number" : "text"} value={value} onChange={(e) => setValue(e.target.value)} />
            )}
            {s.type === "list" && <p className="hint" id={`${id}-hint`}>One item per line.</p>}
            {error && <p className="err" role="alert">{error}</p>}
          </div>
          <button className="btn ghost" type="submit" disabled={busy}>{busy ? "Sending…" : "Save setting"}</button>
        </form>
      </td>
    </tr>
  );
}
