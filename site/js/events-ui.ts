import { html, type Html } from "../../shared/html";

export type PublicEvent = {
  id: string;
  title: string;
  category: string;
  startsAt: string;
  when: string;
  neighborhood: string | null;
  summary: string;
  descriptionMd: string;
  chip: string;
};

const ny = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...o }).format(new Date(iso));

export function eventCard(e: PublicEvent, opts: { link?: boolean; expanded?: boolean } = {}): Html {
  const date = html`<div class="date" aria-hidden="true">${ny(e.startsAt, { month: "short" })}<b>${ny(e.startsAt, { day: "numeric" })}</b></div>`;
  const body = html`<h3>${e.title}</h3>${opts.expanded ? "" : html`<p>${e.summary}</p>`}
    <div class="meta"><span class="faint">${e.when}${e.neighborhood ? ` · ${e.neighborhood}` : ""}</span><span class="chip">${e.chip}</span></div>`;
  if (opts.link) return html`<article class="event-card">${date}<div><a href="/events/?event=${e.id}" style="text-decoration:none">${body}</a></div></article>`;
  const more = opts.expanded
    ? html`<div class="more" id="more-${e.id}">${e.descriptionMd.split(/\n{2,}/).map((p) => html`<p>${p.replace(/[#*_>`]/g, "")}</p>`)}<p style="margin-top:14px"><a class="btn ghost" href="/sign-in/?next=${encodeURIComponent(`/app/events?event=${e.id}`)}">Members: sign in to RSVP</a></p></div>`
    : "";
  return html`<article class="event-card" data-id="${e.id}">${date}<div><button class="expand" type="button" aria-expanded="${opts.expanded ? "true" : "false"}" aria-controls="more-${e.id}">${body}</button></div>${more}</article>`;
}
