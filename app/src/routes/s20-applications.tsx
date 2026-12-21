import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, Gate, Loading, LoadError, ny, toast, useLoad } from "../ui";
import { getClerk } from "../../../shared/clerk";

type Row = {
  id: string;
  applicant: string;
  email: string;
  submittedAt: string | null;
  daysWaiting: number | null;
  region: string | null;
  inRegion: boolean | null;
  loneSoldier: boolean | null;
  honorable: boolean | null;
  releaseYear: number | null;
  documents: number;
  status: string;
};
type List = { status: string; counts: Record<string, number>; g2: { decidedWithin7Days: number; total: number; pct: number | null }; applications: Row[] };
type Doc = { id: string; kind: string; filename: string; contentType: string; bytes: number; uploadedAt: string; deletedAt: string | null };
type Detail = {
  application: {
    id: string;
    status: string;
    email: string;
    answers: Record<string, unknown>;
    submittedAt: string | null;
    decidedAt: string | null;
    decidedBy: string | null;
    noteToApplicant: string | null;
    internalNote: string | null;
  };
  documents: Doc[];
  replies: Array<{ id: string; author: string; body: string; createdAt: string }>;
};

const TABS: Array<[string, string]> = [
  ["submitted", "Submitted"],
  ["needs_info", "Needs info"],
  ["approved", "Approved"],
  ["declined", "Declined"],
  ["waitlisted", "Waitlist"],
  ["expired", "Expired"],
];
const KIND: Record<string, string> = { release_certificate: "Release certificate", lone_soldier_certificate: "Lone soldier certificate", other: "Additional file" };
const yn = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : "—");

export default function S20Applications() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "submitted";
  const selected = params.get("id");
  const { state, reload } = useLoad(() => api<List>(`admin/applications?status=${status}`), [status]);
  const select = (id: string | null) => {
    const p = new URLSearchParams(params);
    if (id) p.set("id", id);
    else p.delete("id");
    setParams(p);
  };
  return (
    <>
      <h1 className="page-title">Applications</h1>
      <Gate state={state} retry={reload}>
        {(list) => (
          <>
            <p className="muted" style={{ marginBottom: 14 }}>
              Decided within 7 days: {list.g2.pct === null ? "no submitted applications yet" : `${list.g2.pct}% (${list.g2.decidedWithin7Days} of ${list.g2.total})`} · goal ≥ 90%
            </p>
            <div className="tabs" role="tablist" aria-label="Application status">
              {TABS.map(([key, label]) => (
                <button key={key} role="tab" aria-selected={key === status} type="button" onClick={() => setParams({ status: key })}>
                  {label} {list.counts[key] ? `(${list.counts[key]})` : ""}
                </button>
              ))}
            </div>
            <div className={selected ? "cols-2" : ""}>
              <div className={selected ? "hide-phone" : ""}>
                {list.applications.length === 0 ? (
                  <p className="state">No applications here.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr><th>Applicant</th><th>Submitted</th><th>Days waiting</th><th>Region</th><th>Lone soldier / honorable / year</th><th>Docs</th><th>Status</th></tr>
                      </thead>
                      <tbody>
                        {list.applications.map((a) => (
                          <tr key={a.id} className="clickable" aria-selected={a.id === selected}>
                            <td><button className="linkbtn" type="button" onClick={() => select(a.id)}>{a.applicant}</button></td>
                            <td>{a.submittedAt ? ny(a.submittedAt) : "—"}</td>
                            <td>{a.daysWaiting ?? "—"}</td>
                            <td>{a.region ?? "—"}{a.inRegion === false ? " (outside)" : ""}</td>
                            <td>{yn(a.loneSoldier)} / {yn(a.honorable)} / {a.releaseYear ?? "—"}</td>
                            <td>{a.documents}</td>
                            <td>{a.status.replace("_", " ")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              {selected && <DetailPanel id={selected} onClose={() => select(null)} onDecided={() => void reload(true)} />}
            </div>
          </>
        )}
      </Gate>
    </>
  );
}

function DetailPanel({ id, onClose, onDecided }: { id: string; onClose: () => void; onDecided: () => void }) {
  const { state, reload } = useLoad(() => api<Detail>(`admin/applications/${id}`), [id]);
  const [doc, setDoc] = useState<Doc | null>(null);
  if (state.status === "loading") return <Loading rows={2} />;
  if (state.status === "forbidden" || state.status === "error") return <LoadError retry={reload} />;
  const d = state.data;
  const a = d.application.answers;
  const docsFor = (kind: string) => d.documents.filter((x) => x.kind === kind);
  return (
    <section className="panel" aria-label="Application detail" style={{ border: "1px solid var(--line)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <h2 style={{ fontSize: 30, margin: 0 }}>{String(a.fullName ?? d.application.email)}</h2>
        <button className="btn ghost" type="button" onClick={onClose}>Close</button>
      </div>
      <dl className="kv" style={{ marginTop: 14 }}>
        <dt>Email</dt><dd>{d.application.email}</dd>
        <dt>Preferred name</dt><dd>{String(a.preferredName ?? "—")}</dd>
        <dt>Phone</dt><dd>{String(a.phone ?? "—")}</dd>
        <dt>City / ZIP</dt><dd>{String(a.city ?? "—")} {String(a.zip ?? "")}</dd>
        <dt>Instagram</dt><dd>{String(a.instagram ?? "—")}</dd>
        <dt>Release year</dt><dd>{String(a.releaseYear ?? "—")}</dd>
        <dt>Branch / unit</dt><dd>{String(a.unit ?? "—")}</dd>
        <dt>Lone soldier</dt><dd>{yn(a.loneSoldier)}</dd>
        <dt>Honorable release</dt><dd>{yn(a.honorable)}</dd>
        <dt>What would help</dt><dd>{Array.isArray(a.helps) ? (a.helps as string[]).join(", ") : "—"}</dd>
        <dt>Dietary</dt><dd>{String(a.dietary ?? "—")}</dd>
        <dt>Submitted</dt><dd>{d.application.submittedAt ? ny(d.application.submittedAt, { dateStyle: "medium", timeStyle: "short" }) : "—"}</dd>
        {d.application.decidedAt && (<><dt>Decided</dt><dd>{ny(d.application.decidedAt)} by {d.application.decidedBy ?? "—"}</dd></>)}
      </dl>
      {d.replies.length > 0 && (
        <>
          <h3 style={{ marginTop: 20 }}>Thread</h3>
          {d.replies.map((r) => (
            <div key={r.id} className={r.author === "staff" ? "banner" : "panel"} style={{ marginTop: 8 }}>
              <p className="eyebrow" style={{ color: "var(--ink-2)" }}>{r.author === "staff" ? "Staff" : "Applicant"} · {ny(r.createdAt)}</p>
              <p style={{ whiteSpace: "pre-wrap" }}>{r.body}</p>
            </div>
          ))}
        </>
      )}
      <h3 style={{ marginTop: 20 }}>Documents</h3>
      {["release_certificate", "lone_soldier_certificate", "other"].map((kind) => {
        const list = docsFor(kind);
        if (kind === "other" && !list.length) return null;
        return (
          <div key={kind} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
            <b>{KIND[kind]}</b>
            {list.length === 0 && <p className="muted">No file uploaded</p>}
            {list.map((x) =>
              x.deletedAt ? (
                <p key={x.id} className="muted">Deleted on {ny(x.deletedAt)} per retention policy</p>
              ) : (
                <p key={x.id}>
                  <button className="linkbtn" type="button" onClick={() => setDoc(x)}>Open document</button> {x.filename}
                </p>
              ),
            )}
          </div>
        );
      })}
      {doc && <DocViewer appId={id} doc={doc} onClose={() => setDoc(null)} />}
      {d.application.status === "submitted" ? (
        <Decision id={id} onDecided={() => { onDecided(); void reload(true); }} />
      ) : (
        d.application.internalNote && <p className="muted" style={{ marginTop: 14 }}>Internal note: {d.application.internalNote}</p>
      )}
    </section>
  );
}

function DocViewer({ appId, doc, onClose }: { appId: string; doc: Doc; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let objectUrl: string | null = null;
    (async () => {
      const clerk = await getClerk();
      const token = await clerk.session?.getToken();
      const res = await fetch(`/api/v1/admin/applications/${appId}/documents/${doc.id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
      if (!res?.ok) return setError(res?.status === 410 ? "Deleted per retention policy" : "Couldn't open this document.");
      objectUrl = URL.createObjectURL(await res.blob());
      setUrl(objectUrl);
    })();
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [appId, doc.id]);
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={`Document ${doc.filename}`}>
      <div className="sheet-panel" style={{ maxWidth: 960, height: "92vh", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
          <b>{doc.filename}</b>
          <button className="btn ghost" type="button" onClick={onClose} autoFocus>Close</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!url && !error && <p className="muted">Loading…</p>}
        {url && (doc.contentType === "application/pdf" ? (
          <iframe title={doc.filename} src={url} style={{ flex: 1, width: "100%", border: 0, marginTop: 12, background: "#fff" }} />
        ) : doc.contentType === "image/heic" ? (
          <p style={{ marginTop: 12 }}>HEIC preview isn't supported in this browser. <a href={url} download={doc.filename}>Download the file</a></p>
        ) : (
          <img src={url} alt={doc.filename} style={{ marginTop: 12, maxHeight: "80vh", objectFit: "contain" }} />
        ))}
      </div>
    </div>
  );
}

const CHECKS = ["Name matches documents", "Release is honorable", "Lone soldier status shown", "Release year matches"];

function Decision({ id, onDecided }: { id: string; onDecided: () => void }) {
  const [note, setNote] = useState("");
  const [internal, setInternal] = useState("");
  const [checks, setChecks] = useState<boolean[]>(CHECKS.map(() => false));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  async function decide(decision: "approve" | "request_info" | "decline" | "waitlist") {
    setError("");
    if (decision === "request_info" && !note.trim()) return setError("Write what you need from the applicant.");
    setBusy(decision);
    const r = await api<{ status: string; memberNo: string | null }>(`admin/applications/${id}/decision`, {
      body: { decision, noteToApplicant: note || null, internalNote: internal || null },
    });
    setBusy(null);
    if (!r.ok) return setError(r.status === 0 ? "Couldn't reach the club. Check your connection and try again." : r.error.message);
    toast(r.data.memberNo ? `Approved ${r.data.memberNo}` : `Moved to ${r.data.status.replace("_", " ")}`, 3000);
    onDecided();
  }
  return (
    <div style={{ marginTop: 20 }}>
      <h3>Reviewer checklist</h3>
      {CHECKS.map((c, i) => (
        <label key={c} className="check">
          <input type="checkbox" checked={checks[i]} onChange={(e) => setChecks(checks.map((v, j) => (j === i ? e.target.checked : v)))} /> {c}
        </label>
      ))}
      <div className="field">
        <label htmlFor="note">Note to applicant</label>
        <textarea id="note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="hint">Required for "Request info". Up to 500 characters.</p>
      </div>
      <div className="field">
        <label htmlFor="internal">Internal note</label>
        <textarea id="internal" maxLength={1000} value={internal} onChange={(e) => setInternal(e.target.value)} />
      </div>
      <div className="row-actions">
        <button className="btn solid" type="button" disabled={!!busy} onClick={() => decide("approve")}>{busy === "approve" ? "Sending…" : "Approve"}</button>
        <button className="btn ghost" type="button" disabled={!!busy} onClick={() => decide("request_info")}>{busy === "request_info" ? "Sending…" : "Request info"}</button>
        <button className="btn ghost" type="button" disabled={!!busy} onClick={() => decide("decline")}>{busy === "decline" ? "Sending…" : "Decline"}</button>
        <button className="btn ghost" type="button" disabled={!!busy} onClick={() => decide("waitlist")}>{busy === "waitlist" ? "Sending…" : "Move to waitlist"}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
