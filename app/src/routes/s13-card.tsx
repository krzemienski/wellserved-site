import { useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import { api, Gate, Sheet, toast, useLoad } from "../ui";

export type Card = {
  memberNo: string;
  name: string;
  since: number;
  status: "active" | "suspended";
  qrUrl: string | null;
  qrSizePx: number;
  walletEnabled: boolean;
  offline?: boolean;
};

/** QR drawn from the module matrix (no injected markup): 240×240 on white with a 16 px quiet zone (§2.13). */
export function Qr({ value, size }: { value: string; size: number }) {
  const { n, cells } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    const cells: Array<[number, number]> = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) cells.push([c, r]);
    return { n, cells };
  }, [value]);
  return (
    <div className="qr-box" style={{ width: size + 32, height: size + 32 }}>
      <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} role="img" aria-label="Member card QR code" shapeRendering="crispEdges">
        <rect width={n} height={n} fill="#fff" />
        <path d={cells.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join("")} fill="#000" />
      </svg>
    </div>
  );
}

export function MemberCard({ card, compact = false }: { card: Card; compact?: boolean }) {
  const suspended = card.status === "suspended";
  return (
    <div className={`member-card${suspended ? " suspended" : ""}`} style={compact ? { maxWidth: 340 } : { maxWidth: "calc(100vw - 32px)" }} aria-label={`Member card ${card.memberNo}`}>
      <div className="top">
        <span className="badge card-badge" aria-hidden="true" />
        <span className="eyebrow" style={{ fontSize: 10, color: suspended ? "var(--ink-2)" : undefined }}>Veteran Member</span>
      </div>
      <div className="row">
        <div>Member<b>{card.name}</b></div>
        <div>No.<b>{card.memberNo}</b></div>
        <div>Since<b>{card.since}</b></div>
      </div>
    </div>
  );
}

export default function S13Card() {
  const { state, reload, setData } = useLoad(() => api<Card>("me/card"));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [walletError, setWalletError] = useState("");

  async function reissue() {
    setBusy(true);
    setError("");
    const r = await api<Card>("me/card/reissue", { method: "POST" });
    setBusy(false);
    if (!r.ok) return setError(r.status === 0 ? "Couldn't reach the club. Check your connection and try again." : r.error.message);
    setData(r.data);
    setConfirming(false);
    toast("New card issued. Your old QR code no longer works.", 3000);
  }

  async function google() {
    setWalletError("");
    const r = await api<{ saveUrl: string }>("me/card/google");
    if (r.ok) location.assign(r.data.saveUrl);
    else setWalletError("Couldn't create the pass. Try again later.");
  }

  return (
    <>
      <h1 className="page-title">My card</h1>
      <Gate state={state} retry={reload}>
        {(card) => (
          <div style={{ display: "grid", justifyItems: "center", gap: 8 }}>
            {card.offline && <p className="chip" role="status">Offline copy</p>}
            <MemberCard card={card} />
            {card.status === "suspended" ? (
              <p className="banner" role="status" style={{ marginTop: 16 }}>Your card is suspended. Contact the club.</p>
            ) : (
              <>
                {card.qrUrl && <Qr value={card.qrUrl} size={card.qrSizePx} />}
                <p className="muted">Turn up brightness to scan</p>
                {card.walletEnabled && (
                  <div className="row-actions" style={{ justifyContent: "center" }}>
                    <a className="btn ghost" href="/api/v1/me/card/apple.pkpass" onClick={(e) => appleDownload(e, setWalletError)}>Add to Apple Wallet</a>
                    <button className="btn ghost" type="button" onClick={google}>Save to Google Wallet</button>
                  </div>
                )}
                {walletError && <p className="form-error" role="alert">{walletError}</p>}
                <p style={{ marginTop: 18 }}>
                  <button className="linkbtn" type="button" onClick={() => setConfirming(true)} disabled={card.offline}>Report lost card</button>
                </p>
              </>
            )}
            {confirming && (
              <Sheet title="Report lost card" onClose={() => setConfirming(false)}>
                <p style={{ marginTop: 12 }}>We'll issue a new card number token right away. The old QR code stops working immediately.</p>
                <div className="row-actions">
                  <button className="btn solid" type="button" disabled={busy} onClick={reissue}>{busy ? "Sending…" : "Issue a new card"}</button>
                  <button className="btn ghost" type="button" onClick={() => setConfirming(false)}>Keep my card</button>
                </div>
                {error && <p className="form-error" role="alert">{error}</p>}
              </Sheet>
            )}
          </div>
        )}
      </Gate>
    </>
  );
}

/** The .pkpass needs the session token, so download through fetch rather than a bare link. */
async function appleDownload(e: React.MouseEvent<HTMLAnchorElement>, onError: (m: string) => void) {
  e.preventDefault();
  onError("");
  const { getClerk } = await import("../../../shared/clerk");
  const clerk = await getClerk();
  const token = await clerk.session?.getToken();
  const res = await fetch("/api/v1/me/card/apple.pkpass", { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
  if (!res?.ok) return onError("Couldn't create the pass. Try again later.");
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = "wellserved.pkpass";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
