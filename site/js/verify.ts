import { $ } from "./common";
import { api } from "../../shared/client";
import { html, render } from "../../shared/html";

/** S10 — venue/door check of a member card QR (§2.10). No account, no private data. */
type Result = { result: "valid" | "suspended" | "replaced" | "invalid"; displayName?: string; memberSince?: number; memberNo?: string; checkedAt: string };

const box = $("#result")!;
const time = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(iso));

function show(r: Result) {
  const valid = r.result === "valid";
  const reason = r.result === "suspended" ? "This card is suspended. Ask the member to contact the club." : r.result === "replaced" ? "This card has been replaced." : "";
  render(
    box,
    html`<p class="result ${valid ? "valid" : "invalid"}" role="status">${valid ? "Valid member" : "Not valid"}</p>
      ${valid ? html`<p style="font:500 28px/1.2 var(--display)">${r.displayName}</p><p class="muted">Member since ${r.memberSince}</p><p>${r.memberNo}</p>` : ""}
      ${reason ? html`<p class="lede" style="max-width:340px">${reason}</p>` : ""}
      <p class="muted">Checked ${time(r.checkedAt)}</p>`,
  );
}

function message(text: string) {
  render(box, html`<p class="lede" role="alert" style="max-width:340px">${text}</p>`);
}

async function check(token: string) {
  render(box, html`<p class="muted" aria-busy="true">Checking…</p>`);
  const r = await api<Result>(`verify/${encodeURIComponent(token)}`);
  if (r.ok) return show(r.data);
  if (r.status === 429) return message("Too many checks. Wait a minute.");
  if (r.status === 0 || r.status >= 500) return message("Couldn't check right now. Ask to see the member's photo ID.");
  show({ result: "invalid", checkedAt: new Date().toISOString() });
}

/* "Check another card": BarcodeDetector where available, otherwise the phone's camera app. */
type Detector = { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue: string }>> };
declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => Detector;
  }
}

async function scan() {
  if (!window.BarcodeDetector || !navigator.mediaDevices?.getUserMedia)
    return message("Open your phone's camera app and point it at the card's QR code.");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  } catch {
    return message("Camera access is off. Open your phone's camera app and point it at the card's QR code.");
  }
  const video = document.createElement("video");
  video.setAttribute("playsinline", "");
  video.setAttribute("aria-label", "Camera preview");
  video.style.cssText = "width:100%;max-width:360px;border:1px solid var(--line)";
  video.srcObject = stream;
  box.replaceChildren(video);
  await video.play();
  const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  for (let i = 0; i < 600; i++) {
    const codes = await detector.detect(video).catch(() => []);
    const m = codes.map((c) => c.rawValue.match(/\/v\/([A-Za-z0-9_-]{24})(?:$|[?#])/)).find(Boolean);
    if (m) {
      stop();
      history.replaceState(null, "", `/v/${m[1]}`);
      return check(m[1]);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  stop();
  message("No card found. Try again closer to the QR code.");
}

$("#again")!.addEventListener("click", () => void scan());
const token = location.pathname.split("/")[2] ?? "";
if (token) void check(token);
else message("Scan a member card's QR code to check it.");
