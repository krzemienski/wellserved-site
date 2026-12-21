import { $, initNav } from "./common";
import { api, formatNy, MEMBER_HOME, NETWORK_ERROR } from "../../shared/client";
import { clerkMessage, getClerk } from "../../shared/clerk";
import { html, render, type Html } from "../../shared/html";

initNav();

type View = {
  application: {
    status: "draft" | "submitted" | "needs_info" | "approved" | "declined" | "waitlisted" | "expired";
    step: number;
    answers: { city?: string; preferredName?: string; fullName?: string };
    submittedAt: string | null;
    decidedAt: string | null;
    noteToApplicant: string | null;
  };
  replies: Array<{ id: string; author: "staff" | "applicant"; body: string; createdAt: string }>;
  isMember: boolean;
  infoRequestExpiryDays: number;
  regionName: string;
};

const box = $("#status")!;
const NODES = ["Submitted", "Verifying", "Approved and card issued", "Welcome dinner"];
const CURRENT: Record<string, number> = { draft: -1, submitted: 0, needs_info: 1, approved: 2, declined: 1, waitlisted: 0, expired: 1 };

function timeline(status: string): Html {
  const cur = CURRENT[status] ?? -1;
  return html`<ol class="timeline" aria-label="Application progress">${NODES.map((n, i) =>
    i < cur ? html`<li class="done"><span class="dot" aria-hidden="true"></span>${n}</li>` : i === cur ? html`<li class="current" aria-current="step"><span class="dot" aria-hidden="true"></span>${n}</li>` : html`<li><span class="dot" aria-hidden="true"></span>${n}</li>`,
  )}</ol>`;
}

function thread(v: View): Html {
  if (!v.replies.length) return html``;
  return html`<div style="margin-top:18px">${v.replies.map(
    (r) => html`<div class="${r.author === "staff" ? "banner" : "panel"}" style="margin-top:10px"><p class="eyebrow" style="color:var(--ink-2)">${r.author === "staff" ? "The club asked" : "You replied"} · ${formatNy(r.createdAt)}</p><p style="margin-top:6px;white-space:pre-wrap">${r.body}</p></div>`,
  )}</div>`;
}

function panel(v: View): Html {
  const a = v.application;
  switch (a.status) {
    case "draft":
      return html`<p class="lede">You haven't submitted yet.</p><p style="margin-top:18px"><a class="btn solid" href="/apply/">Continue application</a></p>`;
    case "submitted":
      return html`<p class="lede">We received your application on ${a.submittedAt ? formatNy(a.submittedAt) : "—"}.</p>${thread(v)}`;
    case "needs_info":
      return html`<p class="lede">We need one more thing.</p>${thread(v)}
        <form class="form" id="reply" novalidate style="margin-top:18px">
          <div class="field"><label for="reply-body">Your reply</label><textarea id="reply-body" name="body" maxlength="2000" required></textarea></div>
          <div class="field"><label for="reply-file">Add a file (optional)</label><input id="reply-file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/heic,.heic"><p class="hint">PDF, JPEG, PNG or HEIC, up to 10 MB.</p></div>
          <button class="btn solid block" type="submit" style="margin-top:18px">Send</button>
          <p class="form-error" role="alert"></p>
        </form>`;
    case "approved":
      return html`<p class="lede">Welcome. Your card is ready.</p>
        <p style="margin-top:18px"><a class="btn solid" href="/app/card">Open my card</a></p>
        <div id="welcome" style="margin-top:18px" aria-live="polite"></div>`;
    case "declined":
      return html`<p class="lede">We're not able to offer membership right now.</p>
        ${a.noteToApplicant ? html`<p style="margin-top:12px;white-space:pre-wrap">${a.noteToApplicant}</p>` : ""}
        <p style="margin-top:16px"><a href="/contact/">Contact us</a></p>`;
    case "waitlisted":
      return html`<p class="lede">You're on the list for ${a.answers.city || v.regionName}.</p>`;
    case "expired":
      return html`<p class="lede">Your application expired because we didn't hear back within ${v.infoRequestExpiryDays} days.</p>
        <p class="muted" style="margin-top:8px">Your answers are kept; documents need to be uploaded again.</p>
        <p style="margin-top:18px"><button class="btn solid" type="button" id="restart">Start again</button></p><p class="form-error" role="alert"></p>`;
  }
}

function show(v: View, notice = "") {
  if (v.isMember && v.application.status !== "approved") return location.assign(MEMBER_HOME);
  render(
    box,
    html`<p class="eyebrow">Application status</p><h1 tabindex="-1">Where things stand.</h1>
      ${timeline(v.application.status)}
      ${notice ? html`<p class="form-success" role="status">${notice}</p>` : ""}
      <div class="panel" style="margin-top:12px">${panel(v)}</div>
      <p style="margin-top:22px"><a href="/contact/">Contact us</a></p>`,
  );
  if (v.application.status === "approved") void welcomeDinners();
  $("#restart")?.addEventListener("click", async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    b.textContent = "Sending…";
    const r = await api<View>("applications/me/restart", { method: "POST" });
    if (r.ok) return location.assign("/apply/");
    b.disabled = false;
    b.textContent = "Start again";
    $(".form-error", box)!.textContent = r.status === 0 ? NETWORK_ERROR : r.error.message;
  });
  const form = $<HTMLFormElement>("#reply");
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $(".form-error", form)!;
    const btn = $<HTMLButtonElement>("button[type=submit]", form)!;
    const text = $<HTMLTextAreaElement>("#reply-body")!.value.trim();
    err.textContent = "";
    if (!text) return void (err.textContent = "Write a reply.");
    btn.disabled = true;
    btn.textContent = "Sending…";
    const file = $<HTMLInputElement>("#reply-file")!.files?.[0];
    if (file) {
      const fd = new FormData();
      fd.append("kind", "other");
      fd.append("file", file);
      const up = await api("applications/me/documents", { form: fd });
      if (!up.ok) {
        btn.disabled = false;
        btn.textContent = "Send";
        err.textContent = up.status === 413 ? "That file is over 10 MB" : up.status === 415 ? "Upload a PDF, JPEG, PNG or HEIC file" : "Upload failed. Try again.";
        return;
      }
    }
    const r = await api<View>("applications/me/replies", { body: { body: text } });
    if (r.ok) return show(r.data, "Reply sent.");
    btn.disabled = false;
    btn.textContent = "Send";
    err.textContent = r.status === 0 ? NETWORK_ERROR : r.error.message;
  });
  $<HTMLElement>("h1", box)!.focus();
}

type Dinner = { id: string; title: string; startsAt: string; seatsLeft: number; neighborhood: string | null; myRsvp: { status: string } | null; rsvpClosed: boolean };

/** Approved: upcoming events tagged `welcome`; choosing one RSVPs (§2.8, delivery step 4). */
async function welcomeDinners() {
  const box = $("#welcome");
  if (!box) return;
  const r = await api<{ events: Dinner[] }>("events?scope=member&tag=welcome");
  const open = r.ok ? r.data.events.filter((e) => !e.rsvpClosed) : [];
  const chosen = open.find((e) => e.myRsvp);
  if (chosen) return render(box, html`<p class="form-success" role="status">You're ${chosen.myRsvp!.status === "confirmed" ? "going to" : "on the waitlist for"} ${chosen.title}, ${formatNy(chosen.startsAt, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.</p>`);
  if (!open.length) return render(box, html`<p class="muted">We'll email you a welcome-dinner date.</p>`);
  render(
    box,
    html`<p class="eyebrow">Pick your welcome dinner</p>
      <ul style="list-style:none;margin-top:8px">${open.map(
        (e) => html`<li style="display:flex;justify-content:space-between;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid var(--line)">
          <span>${e.title}<br><span class="muted">${formatNy(e.startsAt, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${e.neighborhood ? ` · ${e.neighborhood}` : ""}</span></span>
          <button class="btn ghost" type="button" data-dinner="${e.id}">${e.seatsLeft > 0 ? "RSVP" : "Join waitlist"}</button></li>`,
      )}</ul><p class="form-error" role="alert"></p>`,
  );
  box.querySelectorAll<HTMLButtonElement>("[data-dinner]").forEach((b) =>
    b.addEventListener("click", async () => {
      b.disabled = true;
      b.textContent = "Sending…";
      const res = await api(`events/${b.dataset.dinner}/rsvp`, { body: { guests: 0 } });
      if (res.ok) return welcomeDinners();
      b.disabled = false;
      b.textContent = "RSVP";
      $(".form-error", box)!.textContent = res.status === 0 ? NETWORK_ERROR : res.error.message;
    }),
  );
}

async function load() {
  try {
    const clerk = await getClerk();
    if (!clerk.isSignedIn) return location.assign("/sign-in/?next=/status/");
  } catch (e) {
    return render(box, html`<p class="lede">${clerkMessage(e).text}</p>`);
  }
  const r = await api<View>("applications/me");
  if (!r.ok) {
    render(box, html`<p class="lede" role="alert">We couldn't load your status. Refresh to try again.</p><p style="margin-top:16px"><button class="btn ghost" type="button" id="retry">Refresh</button></p>`);
    return $("#retry")!.addEventListener("click", load);
  }
  show(r.data);
}
void load();
