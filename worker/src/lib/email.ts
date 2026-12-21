import type { Env } from "../env";

/** §3.6 template catalog. Each returns the same words for text and HTML. Never includes document contents, care details or the card QR. */
export const TEMPLATES = {
  application_received: (p: { name: string; slaDays: number; statusUrl: string }) => ({
    subject: "We received your Well Served application",
    lines: [
      `Hi ${p.name},`,
      `Application received. We review every application within ${p.slaDays} days.`,
      `You can follow its status any time: ${p.statusUrl}`,
    ],
  }),
  application_needs_info: (p: { name: string; message: string; statusUrl: string }) => ({
    subject: "One more thing for your Well Served application",
    lines: [`Hi ${p.name},`, "A reviewer asked:", p.message, `Reply here: ${p.statusUrl}`],
  }),
  application_approved: (p: { name: string; memberNo: string; statusUrl: string }) => ({
    subject: "Welcome to Well Served",
    lines: [
      `Welcome, ${p.name}.`,
      `Your member number is ${p.memberNo}. Your digital card is active today.`,
      `Pick a welcome-dinner date where the founders hand you the printed card: ${p.statusUrl}`,
    ],
  }),
  application_declined: (p: { name: string; note: string | null; contactUrl: string }) => ({
    subject: "Your Well Served application",
    lines: [
      `Hi ${p.name},`,
      "We're not able to offer membership right now.",
      ...(p.note ? [p.note] : []),
      `Questions: ${p.contactUrl}`,
    ],
  }),
  waitlist_joined: (p: { city: string | null }) => ({
    subject: "You're on the Well Served list",
    lines: [`You're on the list${p.city ? ` for ${p.city}` : ""}. We'll reach out when we open near you.`],
  }),
  rsvp_confirmed: (p: { title: string; when: string; guests: number }) => ({
    subject: `You're going: ${p.title}`,
    lines: [`You're going to ${p.title} on ${p.when}${p.guests ? ` with ${p.guests} guest${p.guests > 1 ? "s" : ""}` : ""}.`],
  }),
  rsvp_waitlisted: (p: { title: string; position: number }) => ({
    subject: `Waitlist: ${p.title}`,
    lines: [`${p.title} is full. You're #${p.position} on the waitlist. We'll email you if a seat opens.`],
  }),
  rsvp_promoted: (p: { title: string; when: string }) => ({
    subject: `A seat opened: ${p.title}`,
    lines: [`A seat opened. You're going to ${p.title} on ${p.when}.`],
  }),
  event_reminder: (p: { title: string; when: string; venue: string }) => ({
    subject: `Reminder: ${p.title}`,
    lines: [`See you at ${p.title}, ${p.when}${p.venue ? `, ${p.venue}` : ""}.`],
  }),
  event_cancelled: (p: { title: string; note: string }) => ({
    subject: `Cancelled: ${p.title}`,
    lines: [`${p.title} was cancelled.`, p.note],
  }),
  mentor_intro: (p: { member: string; mentor: string; note: string }) => ({
    subject: `Introduction: ${p.member} and ${p.mentor}`,
    lines: [`${p.member}, meet ${p.mentor}. ${p.mentor}, meet ${p.member}.`, p.note, "Reply-all to set up your first conversation."],
  }),
  job_intro: (p: { member: string; job: string; employer: string; note: string; resumeUrl: string | null }) => ({
    subject: `Introduction: ${p.member} for ${p.job}`,
    lines: [
      `${p.employer}, meet ${p.member}, a Well Served member interested in ${p.job}.`,
      ...(p.note ? [p.note] : []),
      ...(p.resumeUrl ? [`Resume (link expires): ${p.resumeUrl}`] : []),
    ],
  }),
  care_new_request: (p: { url: string }) => ({
    subject: "A new care request is waiting",
    lines: ["A new care request is waiting", p.url],
  }),
  event_published: (p: { title: string; when: string; url: string }) => ({
    subject: `New: ${p.title}`,
    lines: [`${p.title}, ${p.when}.`, `RSVP: ${p.url}`],
  }),
  job_published: (p: { title: string; employer: string; url: string }) => ({
    subject: `New role: ${p.title} at ${p.employer}`,
    lines: [`${p.employer} is hiring: ${p.title}.`, p.url],
  }),
  announcement_published: (p: { title: string; body: string; url: string }) => ({
    subject: p.title,
    lines: [p.body, p.url],
  }),
  staff_new_application: (p: { url: string }) => ({ subject: "New application submitted", lines: ["A new application is waiting.", p.url] }),
  staff_new_inquiry: (p: { org: string; type: string; url: string }) => ({
    subject: `New partner inquiry: ${p.org}`,
    lines: [`${p.org} (${p.type}) sent a partner inquiry.`, p.url],
  }),
  staff_new_contact: (p: { topic: string; name: string; email: string; message: string }) => ({
    subject: `Contact form: ${p.topic}`,
    lines: [`From ${p.name} <${p.email}>`, p.message],
  }),
  data_export_ready: (p: { url: string; days: number }) => ({
    subject: "Your Well Served data export is ready",
    lines: [`Download your data (sign-in required, link expires in ${p.days} days): ${p.url}`],
  }),
  account_deletion_scheduled: (p: { date: string; url: string }) => ({
    subject: "Your Well Served account is scheduled for deletion",
    lines: [`Your account will be deleted on ${p.date}. Cancel any time before then: ${p.url}`],
  }),
  daily_summary: (p: { lines: string[] }) => ({ subject: "Well Served daily summary", lines: p.lines }),
} as const;

export type TemplateName = keyof typeof TEMPLATES;

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.toLowerCase()));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type SendResult = { status: "sent"; id: string } | { status: "skipped" | "failed"; reason: string };

/**
 * POST https://api.resend.com/emails with Idempotency-Key `<template>:<entity id>:<recipient id>` (§3.6) [S7].
 * Recipient id is the user id, or SHA-256 of the address for non-users.
 */
export async function sendEmail<T extends TemplateName>(
  env: Env,
  args: {
    template: T;
    entityId: string;
    to: string;
    recipientUserId?: string | null;
    data: Parameters<(typeof TEMPLATES)[T]>[0];
  },
): Promise<SendResult> {
  const { subject, lines } = (TEMPLATES[args.template] as (p: unknown) => { subject: string; lines: string[] })(args.data);
  const log = (status: string, extra: Record<string, unknown> = {}) =>
    console.log(JSON.stringify({ level: status === "sent" ? "info" : "warn", event: "email", template: args.template, entityId: args.entityId, status, ...extra }));

  if (env.EMAIL_RECIPIENT_ALLOW && !new RegExp(env.EMAIL_RECIPIENT_ALLOW).test(args.to)) {
    log("skipped", { reason: "recipient_not_allowed_on_this_environment" });
    return { status: "skipped", reason: "recipient_not_allowed" };
  }
  if (!env.RESEND_API_KEY) {
    log("skipped", { reason: "RESEND_API_KEY unset" });
    return { status: "skipped", reason: "unconfigured" };
  }
  const recipientId = args.recipientUserId ?? (await sha256Hex(args.to));
  const text = lines.join("\n\n");
  const html = `<div style="font-family:Georgia,serif;font-size:16px;line-height:1.6">${lines
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join("")}<p style="color:#6E685F">Well Served · The Lone Soldier Club</p></div>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `${args.template}:${args.entityId}:${recipientId}`.slice(0, 256),
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [args.to],
        reply_to: env.EMAIL_REPLY_TO,
        subject,
        html,
        text: `${text}\n\nWell Served · The Lone Soldier Club`,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok || !body.id) {
      log("failed", { httpStatus: res.status, error: body.name ?? body.message ?? "unknown" });
      return { status: "failed", reason: `http_${res.status}` };
    }
    log("sent", { resendId: body.id });
    return { status: "sent", id: body.id };
  } catch (e) {
    log("failed", { error: String(e) });
    return { status: "failed", reason: "network" };
  }
}

/** Broadcasts (event_published, job_published, announcement_published) stay under Resend's 10 req/s team limit [S7]. */
export async function sendPaced<T extends TemplateName>(
  env: Env,
  jobs: Array<Parameters<typeof sendEmail<T>>[1]>,
  perSecond = 8,
) {
  const results: SendResult[] = [];
  for (let i = 0; i < jobs.length; i += perSecond) {
    const started = Date.now();
    results.push(...(await Promise.all(jobs.slice(i, i + perSecond).map((j) => sendEmail(env, j)))));
    const wait = 1000 - (Date.now() - started);
    if (i + perSecond < jobs.length && wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
  return results;
}
