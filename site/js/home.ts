import { $, initNav } from "./common";
import { api } from "../../shared/client";
import { html, render } from "../../shared/html";
import { eventCard, type PublicEvent } from "./events-ui";

initNav();

async function loadEvents() {
  const box = $("#events-strip")!;
  const res = await api<{ events: PublicEvent[] }>("events?scope=public&limit=3");
  if (!res.ok) {
    // §2.1: request failed → strip hidden entirely, no error on the marketing page.
    box.closest("section")!.hidden = true;
    return;
  }
  if (!res.data.events.length)
    return render(box, html`<p class="lede">New dates are posted first to members. Follow <a href="https://www.instagram.com/wellservednyc/">@wellservednyc</a> for announcements.</p>`);
  render(box, html`<div class="events-list three">${res.data.events.map((e) => eventCard(e, { link: true }))}</div>`);
}

type Partner = { id: string; name: string; category: string | null; logoUrl: string | null };
async function loadPartners() {
  const res = await api<{ partners: Partner[] }>("partners?scope=public");
  if (!res.ok || !res.data.partners.length) return;
  const strip = $("#partner-strip")!;
  render(
    strip,
    html`${res.data.partners
      .slice(0, 12)
      .map((p) => html`<li><a href="/partners/">${p.logoUrl ? html`<img src="${p.logoUrl}" alt="${p.name}" width="72" height="36">` : p.name}</a></li>`)}`,
  );
  strip.closest("section")!.hidden = false;
}

void loadEvents();
void loadPartners();
