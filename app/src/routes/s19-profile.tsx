import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, Field, Gate, Sheet, SubmitButton, ny, toast, useLoad } from "../ui";
import { getClerk } from "../../../shared/clerk";
import type { Me } from "./s12-home";

const NOTIFY: Array<[keyof Me["notify"], string]> = [
  ["events", "New events"],
  ["reminders", "Event reminders"],
  ["jobs", "New jobs"],
  ["news", "Club news"],
];
const NET = "Couldn't reach the club. Check your connection and try again.";

export default function S19Profile() {
  const { state, reload, setData } = useLoad(() => api<Me>("me"));
  return (
    <>
      <h1 className="page-title">Profile and privacy</h1>
      <Gate state={state} retry={reload}>
        {(me) => <ProfileBody me={me} onChange={(m) => setData(m)} />}
      </Gate>
    </>
  );
}

function ProfileBody({ me, onChange }: { me: Me; onChange: (m: Me) => void }) {
  const [form, setForm] = useState({ preferredName: me.preferredName ?? "", phone: me.phone ?? "", zip: me.zip ?? "", dietary: me.dietary ?? "", instagram: me.instagram ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notify, setNotify] = useState(me.notify);
  const [exportState, setExportState] = useState(me.latestExport);
  const [deleting, setDeleting] = useState(false);
  const [params] = useSearchParams();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api<Me>("me", { method: "PATCH", body: form });
    setBusy(false);
    if (!r.ok) {
      if (r.status === 400 && r.error.fields) return setErrors(r.error.fields);
      return setError(r.status === 0 ? NET : r.error.message);
    }
    setErrors({});
    onChange({ ...me, ...r.data });
    toast("Saved");
  }

  async function toggle(key: keyof Me["notify"], value: boolean) {
    const prev = notify;
    setNotify({ ...notify, [key]: value });
    const r = await api<{ notify: Me["notify"] }>("me/notifications", { method: "PATCH", body: { [key]: value } });
    if (!r.ok) {
      setNotify(prev);
      return toast(r.status === 0 ? NET : r.error.message, 3000);
    }
    setNotify(r.data.notify);
    toast("Saved");
  }

  async function requestExport() {
    const r = await api<{ id: string; status: string }>("me/export", { method: "POST" });
    if (!r.ok) return toast(r.status === 0 ? NET : r.error.message, 3000);
    setExportState({ id: r.data.id, status: r.data.status, requestedAt: new Date().toISOString(), expiresAt: null });
  }

  async function download(id: string) {
    const clerk = await getClerk();
    const token = await clerk.session?.getToken();
    const res = await fetch(`/api/v1/me/export/${id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
    if (!res?.ok) return toast(res?.status === 410 ? "This link has expired. Request a new export." : "Couldn't download the export.", 3000);
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = `wellserved-export-${id}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  useEffect(() => {
    const id = params.get("export");
    if (id && exportState?.id === id && exportState.status === "ready") void download(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function cancelDeletion() {
    const r = await api<{ deletionScheduledAt: null }>("me/deletion", { method: "DELETE" });
    if (!r.ok) return toast(r.status === 0 ? NET : r.error.message, 3000);
    onChange({ ...me, deletionScheduledAt: null });
    toast("Deletion cancelled");
  }

  async function signOut() {
    const clerk = await getClerk();
    if ("caches" in window) await caches.delete("ws-app-v1").catch(() => {});
    await clerk.signOut();
    location.assign("/");
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <div className="cols-2">
      <form className="form" onSubmit={save} noValidate aria-label="Profile">
        <p className="muted">{me.fullName} · {me.email}</p>
        <Field id="preferredName" label="Preferred name" error={errors.preferredName}><input id="preferredName" value={form.preferredName} onChange={set("preferredName")} maxLength={60} aria-invalid={!!errors.preferredName} /></Field>
        <Field id="phone" label="Phone" hint="International format, starting with +." error={errors.phone}><input id="phone" type="tel" value={form.phone} onChange={set("phone")} aria-invalid={!!errors.phone} /></Field>
        <Field id="zip" label="ZIP code" error={errors.zip}><input id="zip" inputMode="numeric" maxLength={5} value={form.zip} onChange={set("zip")} aria-invalid={!!errors.zip} /></Field>
        <Field id="dietary" label="Dietary needs" error={errors.dietary}><input id="dietary" maxLength={120} value={form.dietary} onChange={set("dietary")} /></Field>
        <Field id="instagram" label="Instagram" error={errors.instagram}><input id="instagram" maxLength={31} value={form.instagram} onChange={set("instagram")} aria-invalid={!!errors.instagram} /></Field>
        <div style={{ marginTop: 18 }}><SubmitButton busy={busy}>Save</SubmitButton></div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
      <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
        <section className="panel" aria-labelledby="notify-h">
          <h2 id="notify-h" style={{ fontSize: 26, margin: 0 }}>Optional email</h2>
          <p className="muted" style={{ fontSize: 15 }}>Email about your own application, RSVPs, introductions, care request, export and deletion is always sent.</p>
          {NOTIFY.map(([k, label]) => (
            <label key={k} className="check">
              <input type="checkbox" role="switch" checked={notify[k]} onChange={(e) => void toggle(k, e.target.checked)} /> {label}
            </label>
          ))}
        </section>
        <section className="panel" aria-labelledby="privacy-h">
          <h2 id="privacy-h" style={{ fontSize: 26, margin: 0 }}>Your data</h2>
          {exportState?.status === "pending" ? (
            <p role="status" style={{ marginTop: 10 }}>We'll email a download link within 24 hours.</p>
          ) : exportState?.status === "ready" ? (
            <p style={{ marginTop: 10 }}>
              Your export is ready{exportState.expiresAt ? ` until ${ny(exportState.expiresAt)}` : ""}. <button className="linkbtn" type="button" onClick={() => void download(exportState.id)}>Download</button>
            </p>
          ) : null}
          <div className="row-actions">
            <button className="btn ghost" type="button" onClick={requestExport} disabled={exportState?.status === "pending"}>Download my data</button>
            {!me.deletionScheduledAt && <button className="btn ghost" type="button" onClick={() => setDeleting(true)}>Delete my account</button>}
          </div>
          {me.deletionScheduledAt && (
            <div className="banner" role="status" style={{ marginTop: 14 }}>
              <p>Your account will be deleted on {ny(me.deletionScheduledAt, { dateStyle: "long" })}. Cancel any time before then.</p>
              <button className="btn ghost" type="button" onClick={cancelDeletion} style={{ marginTop: 10 }}>Cancel deletion</button>
            </div>
          )}
        </section>
        <button className="btn ghost" type="button" onClick={signOut}>Sign out</button>
      </div>
      {deleting && <DeleteSheet onClose={() => setDeleting(false)} onScheduled={(at) => { setDeleting(false); onChange({ ...me, deletionScheduledAt: at }); }} />}
    </div>
  );
}

function DeleteSheet({ onClose, onScheduled }: { onClose: () => void; onScheduled: (at: string) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (text !== "DELETE") return setError("Type DELETE to confirm.");
    setBusy(true);
    const r = await api<{ deletionScheduledAt: string }>("me/deletion", { body: { confirm: text } });
    setBusy(false);
    if (!r.ok) return setError(r.status === 0 ? NET : r.error.fields?.confirm ?? r.error.message);
    onScheduled(r.data.deletionScheduledAt);
  }
  return (
    <Sheet title="Delete my account" onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <p style={{ marginTop: 12 }}>Your profile, card, RSVPs, requests and files are deleted after a grace period. You can cancel before then.</p>
        <Field id="confirm-delete" label="Type DELETE to confirm" error={error}>
          <input id="confirm-delete" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" aria-invalid={!!error} />
        </Field>
        <div className="row-actions">
          <SubmitButton busy={busy}>Delete my account</SubmitButton>
          <button className="btn ghost" type="button" onClick={onClose}>Keep my account</button>
        </div>
      </form>
    </Sheet>
  );
}
