import { esc } from "./common";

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

export function eventCard(e: PublicEvent, opts: { link?: boolean; expanded?: boolean } = {}) {
  const date = `<div class="date" aria-hidden="true">${esc(ny(e.startsAt, { month: "short" }))}<b>${esc(ny(e.startsAt, { day: "numeric" }))}</b></div>`;
  const body = `<h3>${esc(e.title)}</h3>${opts.expanded ? "" : `<p>${esc(e.summary)}</p>`}
    <div class="meta"><span class="faint">${esc(e.when)}${e.neighborhood ? ` · ${esc(e.neighborhood)}` : ""}</span><span class="chip">${esc(e.chip)}</span></div>`;
  if (opts.link) return `<article class="event-card">${date}<div><a href="/events/?event=${esc(e.id)}" style="text-decoration:none">${body}</a></div></article>`;
  const more = opts.expanded
    ? `<div class="more" id="more-${esc(e.id)}">${e.descriptionMd
        .split(/\n{2,}/)
        .map((p) => `<p>${esc(p.replace(/[#*_>`]/g, ""))}</p>`)
        .join("")}<p style="margin-top:14px"><a class="btn ghost" href="/sign-in/?next=${encodeURIComponent(`/app/events?event=${e.id}`)}">Members: sign in to RSVP</a></p></div>`
    : "";
  return `<article class="event-card" data-id="${esc(e.id)}">${date}<div><button class="expand" type="button" aria-expanded="${opts.expanded ? "true" : "false"}" aria-controls="more-${esc(e.id)}">${body}</button></div>${more}</article>`;
}
