import { $, $$, emailOk, initNav, mountTurnstile, type TurnstileHandle } from "./common";
import { api, MEMBER_HOME, NETWORK_ERROR, publicConfig, RATE_LIMIT_FORM, TURNSTILE_FAILED, type ApiResult } from "../../shared/client";
import { authAvailable, clerkMessage, finishEmailCode, getClerk, mayBeSignedIn, startEmailCode } from "../../shared/clerk";
import { append, html, render, type Html } from "../../shared/html";

initNav();

type Answers = {
  fullName?: string;
  preferredName?: string;
  phone?: string;
  city?: string;
  zip?: string;
  instagram?: string;
  releaseYear?: number;
  unit?: string;
  loneSoldier?: boolean;
  honorable?: boolean;
  helps?: string[];
  dietary?: string;
};
type Doc = { id: string; kind: string; filename: string; bytes: number };
type Eligibility = { ok: true } | { ok: false; branch: "outside_region" | "ineligible"; message: string };
type View = {
  application: { status: string; step: number; answers: Answers; protocolAccepted: boolean; docsConsent: boolean; eligibility: Eligibility };
  documents: Doc[];
  email: string;
  isMember: boolean;
  requiredDocuments: string[];
  reviewSlaDays: number;
};

const STEPS = ["Account", "About you", "Service", "Documents", "Consent"];
const screen = $("#screen")!;
const back = $<HTMLButtonElement>("#back")!;
let view: View | null = null;
let step = 1;
let uploading = 0;

function toast(text: string) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    document.body.append(el);
  }
  el.textContent = text;
  el.hidden = false;
  setTimeout(() => (el!.hidden = true), 2000);
}

function chrome(n: number) {
  step = n;
  $("#progress")!.setAttribute("aria-valuenow", String(n));
  ($("#progress > div") as HTMLElement).style.width = `${n * 20}%`;
  render($("#rail")!, html`${STEPS.map((s, i) => (i + 1 === n ? html`<li aria-current="step">${i + 1}. ${s}</li>` : html`<li>${i + 1}. ${s}</li>`))}`);
  back.hidden = n <= 2;
  window.scrollTo(0, 0);
}

const heading = (n: number, title: string) => html`<p class="eyebrow step-label">Step ${n} of 5 · ${STEPS[n - 1]}</p><h1 tabindex="-1">${title}</h1>`;
const focusHeading = () => $<HTMLElement>("#screen h1")?.focus();
const continueBar = (label = "Continue") =>
  html`<div class="continue-bar"><button class="btn solid" type="submit">${label}</button></div><p class="form-error" role="alert"></p>`;
const attr = (cond: boolean | undefined, a: string) => (cond ? html` ${a}` : "");

/* ---------- step 1: account (Clerk email code) ---------- */
function renderAccount(message = "") {
  if ($("#acct")) return wireAccount(message);
  chrome(1);
  render(
    screen,
    html`${heading(1, "Create your account")}
      <p class="muted">We'll email you a 6-digit code. If you've started before, the same email picks up where you stopped.</p>
      <form class="form" id="acct" novalidate style="margin-top:20px">
        <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required></div>
        <div class="field" id="code-field" hidden><label for="code">6-digit code</label><input id="code" name="code" class="code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></div>
        <p id="code-sent" role="status" class="muted" style="margin-top:12px"></p>
        <div class="continue-bar"><button class="btn solid" type="submit" id="acct-btn">Send code</button></div>
        <p class="form-error" role="alert">${message}</p>
      </form>
      <p style="margin-top:16px">Already a member? <a href="/sign-in/">Sign in</a></p>`,
  );
  focusHeading();
  wireAccount(message);
}

function wireAccount(message: string) {
  const form = $<HTMLFormElement>("#acct")!;
  if (form.dataset.wired) return;
  form.dataset.wired = "1";
  if (message) $(".form-error", form)!.textContent = message;
  const err = $(".form-error", form)!;
  const btn = $<HTMLButtonElement>("#acct-btn")!;
  let mode: "sign_in" | "sign_up" | null = null;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    const email = $<HTMLInputElement>("#email")!.value.trim();
    btn.disabled = true;
    btn.textContent = "Sending…";
    try {
      if (!mode) {
        if (!emailOk(email)) throw { errors: [{ code: "local", message: "Enter an email address we can reply to." }] };
        mode = await startEmailCode(email, true);
        $("#code-field")!.hidden = false;
        $("#code-sent")!.textContent = `We sent a 6-digit code to ${email}`;
        $<HTMLInputElement>("#email")!.readOnly = true;
        $<HTMLInputElement>("#code")!.focus();
      } else {
        await finishEmailCode(mode, $<HTMLInputElement>("#code")!.value.trim());
        return void (await boot());
      }
    } catch (x) {
      err.textContent = clerkMessage(x).text;
    }
    btn.textContent = mode ? "Continue" : "Send code";
    btn.disabled = false;
  });
}

/* ---------- field errors and step wiring ---------- */
function setErr(name: string, msg: string | null) {
  const el = (screen.querySelector(`[name="${CSS.escape(name)}"]`) as HTMLElement | null) ?? screen.querySelector<HTMLElement>(`#${CSS.escape(name)}`);
  if (!el) return;
  const field = el.closest(".field, fieldset");
  field?.querySelector(".err")?.remove();
  el.removeAttribute("aria-invalid");
  if (!msg) return;
  el.setAttribute("aria-invalid", "true");
  const p = document.createElement("p");
  p.className = "err";
  p.id = `${name}-err`;
  p.textContent = msg;
  el.setAttribute("aria-describedby", p.id);
  field?.appendChild(p);
}

async function save(patch: Record<string, unknown>): Promise<boolean> {
  const r = await api<View>("applications/me", { method: "PUT", body: patch });
  if (!r.ok) {
    const box = $(".form-error", screen);
    if (r.status === 400 && r.error.fields) Object.entries(r.error.fields).forEach(([k, m]) => setErr(k, m));
    else if (box) box.textContent = r.status === 0 ? NETWORK_ERROR : r.error.message;
    return false;
  }
  view = r.data;
  toast("Saved");
  return true;
}

/** Continue stays disabled until the step's rules pass; errors show on blur and clear while typing (§2.7). */
type Rules = Record<string, (form: HTMLFormElement) => string | null>;
function wireStep(form: HTMLFormElement, rules: Rules, onContinue: () => Promise<void>) {
  const btn = $<HTMLButtonElement>(".continue-bar .btn", form)!;
  const valid = () => Object.values(rules).every((r) => !r(form));
  const refresh = () => (btn.disabled = !valid() || uploading > 0);
  for (const name of Object.keys(rules))
    $$<HTMLInputElement>(`[name="${name}"]`, form).forEach((el) =>
      el.addEventListener("blur", () => {
        const msg = rules[name](form);
        if (msg) setErr(name, msg);
      }),
    );
  const onEdit = (e: Event) => {
    const name = (e.target as HTMLInputElement).name;
    if (rules[name] && !rules[name](form)) setErr(name, null);
    refresh();
  };
  form.addEventListener("input", onEdit);
  form.addEventListener("change", onEdit);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!valid()) return;
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = "Sending…";
    await onContinue();
    if (btn.isConnected) {
      btn.textContent = label;
      refresh();
    }
  });
  refresh();
  return refresh;
}

const val = (form: HTMLFormElement, name: string) => ((form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "").trim();
const radio = (form: HTMLFormElement, name: string) => form.querySelector<HTMLInputElement>(`[name="${name}"]:checked`)?.value ?? "";
const anyChecked = (form: HTMLFormElement, name: string) => form.querySelectorAll(`[name="${name}"]:checked`).length > 0;

/* ---------- waitlist branch (outside region / ineligible) ---------- */
async function renderWaitlist(message: string, reason: "outside_region" | "ineligible") {
  screen.querySelector(".continue-bar")?.remove();
  append(
    screen,
    html`<div class="notice" id="wl" style="margin-top:24px">
      <p>${message}</p>
      <div class="ts-box" id="wl-ts"></div>
      <button class="btn solid block" type="button" id="wl-btn" style="margin-top:16px">Join the waitlist</button>
      <p class="form-error" role="alert" id="wl-err"></p>
    </div>`,
  );
  const box = $("#wl")!;
  box.scrollIntoView();
  const ts = await mountTurnstile($("#wl-ts")!);
  const btn = $<HTMLButtonElement>("#wl-btn")!;
  btn.addEventListener("click", async () => {
    const err = $("#wl-err")!;
    err.textContent = "";
    const token = ts.token();
    if (!token) return void (err.textContent = ts.failed() ? TURNSTILE_FAILED : "Please complete the check above first.");
    btn.disabled = true;
    btn.textContent = "Sending…";
    const r = await api("waitlist", { body: { city: view!.application.answers.city, reason, turnstileToken: token } });
    if (r.ok) {
      render(box, html`<p class="form-success" role="status" tabindex="-1">You're on the list.</p>`);
      return $<HTMLElement>(".form-success", box)!.focus();
    }
    ts.reset();
    btn.disabled = false;
    btn.textContent = "Join the waitlist";
    err.textContent = r.status === 0 ? NETWORK_ERROR : r.status === 429 ? RATE_LIMIT_FORM : r.error.code === "turnstile_failed" ? TURNSTILE_FAILED : r.error.message;
  });
}

function branchOf(e: Eligibility) {
  return e.ok ? null : e;
}

/* ---------- step 2 ---------- */
function renderAbout() {
  chrome(2);
  const a = view!.application.answers;
  render(
    screen,
    html`${heading(2, "About you")}
      <form class="form" id="s2" novalidate style="margin-top:16px">
        <div class="field"><label for="fullName">Full name</label><input id="fullName" name="fullName" autocomplete="name" maxlength="120" value="${a.fullName ?? ""}"></div>
        <div class="field"><label for="preferredName">Preferred name (optional)</label><input id="preferredName" name="preferredName" maxlength="60" value="${a.preferredName ?? ""}"></div>
        <div class="field"><label for="phone">Phone (optional)</label><input id="phone" name="phone" type="tel" autocomplete="tel" placeholder="+12125550123" value="${a.phone ?? ""}"><p class="hint">International format, starting with +.</p></div>
        <div class="field"><label for="city">City</label><input id="city" name="city" autocomplete="address-level2" maxlength="80" value="${a.city ?? ""}"></div>
        <div class="field"><label for="zip">ZIP code</label><input id="zip" name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="5" value="${a.zip ?? ""}"></div>
        <div class="field"><label for="instagram">Instagram (optional)</label><input id="instagram" name="instagram" maxlength="31" placeholder="@name" value="${a.instagram ?? ""}"></div>
        ${continueBar()}
      </form>`,
  );
  focusHeading();
  const form = $<HTMLFormElement>("#s2")!;
  wireStep(
    form,
    {
      fullName: (f) => (val(f, "fullName") ? null : "Enter your full name."),
      phone: (f) => (!val(f, "phone") || /^\+[1-9]\d{6,14}$/.test(val(f, "phone")) ? null : "Use international format, for example +12125550123."),
      city: (f) => (val(f, "city") ? null : "Enter your city."),
      zip: (f) => (/^\d{5}$/.test(val(f, "zip")) ? null : "Enter a 5-digit ZIP code."),
      instagram: (f) => (!val(f, "instagram") || /^@?[A-Za-z0-9._]{1,30}$/.test(val(f, "instagram")) ? null : "Enter an Instagram handle like @name."),
    },
    async () => {
      const patch: Record<string, unknown> = { step: 2 };
      for (const k of ["fullName", "preferredName", "phone", "city", "zip", "instagram"]) patch[k] = val(form, k);
      if (!(await save(patch))) return;
      const b = branchOf(view!.application.eligibility);
      if (b?.branch === "outside_region") return renderWaitlist(b.message, "outside_region");
      if (await save({ step: 3 })) await renderService();
    },
  );
}

/* ---------- step 3 ---------- */
async function renderService() {
  chrome(3);
  const a = view!.application.answers;
  const cfg = await publicConfig();
  const year = new Date().getFullYear();
  const years = Array.from({ length: year - 1989 }, (_, i) => year - i);
  const yn = (name: string, v: boolean | undefined) =>
    html`<div class="radio-row"><label><input type="radio" name="${name}" value="yes"${attr(v === true, "checked")}> Yes</label><label><input type="radio" name="${name}" value="no"${attr(v === false, "checked")}> No</label></div>`;
  const rule =
    cfg.eligibilityMode === "lone_soldier_only"
      ? "The founding cohort is open to released lone soldiers."
      : "Former IDF soldiers are welcome; the club is rooted in the lone soldier experience.";
  render(
    screen,
    html`${heading(3, "Your service")}
      <form class="form" id="s3" novalidate style="margin-top:16px">
        <div class="field"><label for="releaseYear">Year of release</label><select id="releaseYear" name="releaseYear"><option value="">Choose a year</option>${years.map(
          (y) => html`<option${attr(a.releaseYear === y, "selected")}>${y}</option>`,
        )}</select></div>
        <div class="field"><label for="unit">Branch or unit (optional)</label><input id="unit" name="unit" maxlength="80" value="${a.unit ?? ""}"></div>
        <fieldset id="loneSoldier"><legend>Were you a lone soldier during service?</legend>${yn("loneSoldier", a.loneSoldier)}<p class="hint" id="mode-rule"${attr(a.loneSoldier !== false, "hidden")}>${rule}</p></fieldset>
        <fieldset id="honorable"><legend>Were you released honorably?</legend>${yn("honorable", a.honorable)}</fieldset>
        ${continueBar()}
      </form>`,
  );
  focusHeading();
  const form = $<HTMLFormElement>("#s3")!;
  form.addEventListener("change", () => ($("#mode-rule")!.hidden = radio(form, "loneSoldier") !== "no"));
  wireStep(
    form,
    {
      releaseYear: (f) => (val(f, "releaseYear") ? null : "Choose the year you were released."),
      loneSoldier: (f) => (radio(f, "loneSoldier") ? null : "Choose yes or no."),
      honorable: (f) => (radio(f, "honorable") ? null : "Choose yes or no."),
    },
    async () => {
      const ok = await save({
        step: 3,
        releaseYear: Number(val(form, "releaseYear")),
        unit: val(form, "unit"),
        loneSoldier: radio(form, "loneSoldier") === "yes",
        honorable: radio(form, "honorable") === "yes",
      });
      if (!ok) return;
      const b = branchOf(view!.application.eligibility);
      if (b) return renderWaitlist(b.message, b.branch);
      if (await save({ step: 4 })) renderDocuments();
    },
  );
}

/* ---------- step 4: documents ---------- */
const LABELS: Record<string, string> = {
  release_certificate: "Release certificate (Teudat Shichrur)",
  lone_soldier_certificate: "Lone soldier certificate",
};
const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
let refreshDocs: () => void = () => {};

function renderDocuments() {
  chrome(4);
  const required = view!.requiredDocuments;
  render(
    screen,
    html`${heading(4, "Documents")}
      <p class="muted">PDF, JPEG, PNG or HEIC, up to 10 MB each. Lost a certificate? Reissue it from the <a href="https://ishurim.prat.idf.il/Account/Login" rel="noopener">IDF personnel certificates site</a>.</p>
      <form class="form" id="s4" novalidate style="margin-top:16px">
        ${Object.keys(LABELS).map(
          (k) => html`<div class="slot" data-kind="${k}"><h3>${LABELS[k]}${required.includes(k) ? "" : html` <span class="muted" style="font-size:15px">(optional)</span>`}</h3><div class="slot-body"></div></div>`,
        )}
        ${continueBar()}
      </form>`,
  );
  focusHeading();
  const form = $<HTMLFormElement>("#s4")!;
  refreshDocs = wireStep(
    form,
    { docs: () => (required.every((k) => view!.documents.some((d) => d.kind === k)) ? null : "Upload the required documents.") },
    async () => {
      if (await save({ step: 5 })) await renderConsent();
    },
  );
  for (const slot of $$<HTMLElement>(".slot", form)) renderSlot(slot);
}

function renderSlot(slot: HTMLElement, status: { error?: string; retry?: File } = {}) {
  const kind = slot.dataset.kind!;
  const body = $(".slot-body", slot)!;
  const doc = view!.documents.find((d) => d.kind === kind);
  if (doc) {
    render(body, html`<div class="file-meta"><span>${doc.filename} · ${fmtSize(doc.bytes)}</span><button class="linkbtn" type="button">Remove</button></div>`);
    $("button", body)!.addEventListener("click", async () => {
      const r = await api(`applications/me/documents/${doc.id}`, { method: "DELETE" });
      if (r.ok) view!.documents = view!.documents.filter((d) => d.id !== doc.id);
      renderSlot(slot, r.ok ? {} : { error: r.status === 0 ? "Upload failed. Try again." : r.error.message });
      refreshDocs();
    });
    return;
  }
  const id = `file-${kind}`;
  render(
    body,
    html`<label for="${id}" class="sr-only">${LABELS[kind]}</label>
      <input id="${id}" type="file" accept="application/pdf,image/jpeg,image/png,image/heic,.heic">
      ${status.error ? html`<p class="err" role="alert">${status.error}</p>` : ""}
      ${status.retry ? html`<button class="btn ghost" type="button" data-retry>Retry</button>` : ""}`,
  );
  const input = $<HTMLInputElement>("input", body)!;
  input.addEventListener("change", () => input.files?.[0] && upload(slot, input.files[0]));
  $("[data-retry]", body)?.addEventListener("click", () => upload(slot, status.retry!));
}

async function upload(slot: HTMLElement, file: File) {
  const kind = slot.dataset.kind!;
  const okType = /^(application\/pdf|image\/(jpeg|png|heic))$/.test(file.type) || /\.(pdf|jpe?g|png|heic)$/i.test(file.name);
  if (!okType) return renderSlot(slot, { error: "Upload a PDF, JPEG, PNG or HEIC file" });
  if (file.size > 10_485_760) return renderSlot(slot, { error: "That file is over 10 MB" });
  const body = $(".slot-body", slot)!;
  render(
    body,
    html`<p>${file.name} · <span data-pct>0</span>%</p><div class="progress" role="progressbar" aria-label="Upload progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div style="width:0%"></div></div>`,
  );
  uploading++;
  refreshDocs();
  const form = new FormData();
  form.append("kind", kind);
  form.append("file", file);
  const r = await api<{ document: Doc }>("applications/me/documents", {
    form,
    onUploadProgress: (pct) => {
      $("[data-pct]", body)!.textContent = String(pct);
      ($(".progress > div", body) as HTMLElement).style.width = `${pct}%`;
      $(".progress", body)!.setAttribute("aria-valuenow", String(pct));
    },
  });
  uploading--;
  if (r.ok) {
    view!.documents = [...view!.documents.filter((d) => d.kind !== kind), r.data.document];
    renderSlot(slot);
  } else if (r.status === 413) renderSlot(slot, { error: "That file is over 10 MB" });
  else if (r.status === 415) renderSlot(slot, { error: "Upload a PDF, JPEG, PNG or HEIC file" });
  else renderSlot(slot, { error: "Upload failed. Try again.", retry: file });
  refreshDocs();
}

/* ---------- step 5: helps + consent + submit ---------- */
async function renderConsent() {
  chrome(5);
  const app = view!.application;
  const a = app.answers;
  const helps: Array<[string, string]> = [
    ["community", "Community"],
    ["mentor", "A mentor"],
    ["work", "Work"],
    ["talk", "Someone to talk to"],
  ];
  render(
    screen,
    html`${heading(5, "What would help, and consent")}
      <form class="form" id="s5" novalidate style="margin-top:16px">
        <fieldset id="helps"><legend>What would help most right now?</legend>${helps.map(
          ([v, l]) => html`<label class="check"><input type="checkbox" name="helps" value="${v}"${attr(a.helps?.includes(v), "checked")}> ${l}</label>`,
        )}</fieldset>
        <div class="field"><label for="dietary">Dietary needs (optional)</label><input id="dietary" name="dietary" maxlength="120" value="${a.dietary ?? ""}"></div>
        <fieldset id="protocolAccepted" style="margin-top:22px"><legend class="sr-only">Mission Protocol</legend>
          <label class="check"><input type="checkbox" name="protocolAccepted"${attr(app.protocolAccepted, "checked")}> <span>I have read and agree to the <button class="linkbtn" type="button" id="open-protocol" style="padding:0;min-height:24px">Mission Protocol</button></span></label></fieldset>
        <fieldset id="docsConsent"><legend class="sr-only">Document consent</legend>
          <label class="check"><input type="checkbox" name="docsConsent"${attr(app.docsConsent, "checked")}> <span>I consent to Well Served storing my documents for verification and deleting them 30 days after a decision</span></label></fieldset>
        <div class="ts-box" id="ts"></div>
        ${continueBar("Submit application")}
      </form>`,
  );
  focusHeading();
  const form = $<HTMLFormElement>("#s5")!;
  $("#open-protocol")!.addEventListener("click", openProtocol);
  let ts: TurnstileHandle | null = null;
  const refresh = wireStep(
    form,
    {
      helps: (f) => (anyChecked(f, "helps") ? null : "Choose at least one."),
      protocolAccepted: (f) => (anyChecked(f, "protocolAccepted") ? null : "Agree to the Mission Protocol to continue."),
      docsConsent: (f) => (anyChecked(f, "docsConsent") ? null : "Consent to document storage to continue."),
      turnstile: () => (ts?.token() ? null : "Complete the check."),
    },
    () => submit(form, ts!),
  );
  ts = await mountTurnstile($("#ts")!, refresh);
  refresh();
}

async function submit(form: HTMLFormElement, ts: TurnstileHandle) {
  const err = $(".form-error", form)!;
  err.textContent = "";
  const saved = await save({
    step: 5,
    helps: $$<HTMLInputElement>('[name="helps"]:checked', form).map((i) => i.value),
    dietary: val(form, "dietary"),
    protocolAccepted: $<HTMLInputElement>('[name="protocolAccepted"]', form)!.checked,
    docsConsent: $<HTMLInputElement>('[name="docsConsent"]', form)!.checked,
  });
  const failSaved = () => {
    render(err, html`Your application is saved but didn't send. Try again. <button class="btn ghost" type="button" id="try-again" style="margin-top:10px">Try again</button>`);
    $("#try-again")!.addEventListener("click", () => form.requestSubmit());
  };
  if (!saved) return failSaved();
  const r: ApiResult<{ email: string; reviewSlaDays: number }> = await api("applications/me/submit", { body: { turnstileToken: ts.token() } });
  if (r.ok) return renderSubmitted(r.data.email, r.data.reviewSlaDays);
  ts.reset();
  if (r.error.code === "turnstile_failed") err.textContent = TURNSTILE_FAILED;
  else if (r.status === 409 && r.error.code === "already_submitted") location.assign("/status/");
  else if (r.status === 400 && r.error.fields) err.textContent = Object.values(r.error.fields)[0] ?? r.error.message;
  else failSaved();
}

function renderSubmitted(email: string, days: number) {
  chrome(5);
  back.hidden = true;
  ($("#progress > div") as HTMLElement).style.width = "100%";
  render(
    screen,
    html`<h1 tabindex="-1" style="margin-top:24px">Application received.</h1>
      <p class="lede" style="margin-top:12px">We review every application within ${days} days and email you at ${email}.</p>
      <p style="margin-top:24px"><a class="btn solid" href="/status/">View status</a></p>`,
  );
  focusHeading();
}

async function openProtocol() {
  const page = await fetch("/protocol/").then((r) => r.text()).catch(() => "");
  const doc = new DOMParser().parseFromString(page, "text/html");
  const items: Html[] = [...doc.querySelectorAll(".protocol-list li")].map(
    (li) => html`<li><b>${li.querySelector("h2")?.textContent ?? ""}</b>${li.querySelector("p")?.textContent ?? ""}</li>`,
  );
  const d = document.createElement("dialog");
  d.className = "sheet-panel protocol-sheet";
  d.setAttribute("aria-label", "The Mission Protocol");
  d.style.cssText = "background:var(--bg);color:var(--ink);border:1px solid var(--line);margin:auto";
  render(
    d,
    html`<div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><h2 style="font-size:30px;margin:0">The Mission Protocol</h2><button class="menu-btn" type="button" aria-label="Close">✕</button></div>
      ${items.length ? html`<ol>${items}</ol>` : html`<p style="margin-top:16px"><a href="/protocol/" target="_blank" rel="noopener">Open the Protocol</a></p>`}`,
  );
  document.body.append(d);
  $("button", d)!.addEventListener("click", () => d.close());
  d.addEventListener("close", () => {
    d.remove();
    $<HTMLElement>("#open-protocol")?.focus();
  });
  d.showModal();
}

/* ---------- routing ---------- */
const STEP_RENDER: Record<number, () => unknown> = { 2: renderAbout, 3: renderService, 4: renderDocuments, 5: renderConsent };
back.addEventListener("click", () => STEP_RENDER[Math.max(2, step - 1)]());

async function boot(): Promise<void> {
  // Signed-out visitors (no Clerk cookie) keep the static step-1 form and never download Clerk until they submit.
  if (!mayBeSignedIn()) {
    renderAccount();
    if (!(await authAvailable())) $(".form-error", screen)!.textContent = "Sign-in isn't available right now.";
    return;
  }
  let clerk;
  try {
    clerk = await getClerk();
  } catch (e) {
    return renderAccount(clerkMessage(e).text);
  }
  if (!clerk.isSignedIn) return renderAccount();
  const r = await api<View>("applications/me");
  if (!r.ok) {
    if (r.status === 403) {
      const s = await api<{ home?: string }>("session");
      if (s.ok && s.data.home) return location.assign(s.data.home);
    }
    render(screen, html`<p class="form-error" role="alert">${r.status === 0 ? NETWORK_ERROR : "Couldn't load your application."}</p><button class="btn ghost" type="button" id="retry">Retry</button>`);
    $("#retry")!.addEventListener("click", () => void boot());
    return;
  }
  view = r.data;
  if (view.isMember) return location.assign(MEMBER_HOME); // §2.7: already a member → S12
  if (view.application.status !== "draft") return location.assign("/status/"); // already submitted → S8
  await STEP_RENDER[Math.min(5, Math.max(2, view.application.step))]();
}

void boot();
