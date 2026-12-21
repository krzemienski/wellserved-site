import { $, $$, initNav } from "./common";
import { api } from "../../shared/client";
import { html, render } from "../../shared/html";
import { eventCard, type PublicEvent } from "./events-ui";

initNav();
const box = $("#events")!;
const params = new URLSearchParams(location.search);
let category = params.get("category") ?? "";
let openId = params.get("event");
let events: PublicEvent[] = [];

const skeleton = () => html`<div class="events-list two" aria-hidden="true"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>`;

function show() {
  if (!events.length) {
    render(
      box,
      category
        ? html`<p class="lede">Nothing in this category yet.</p><p style="margin-top:16px"><button class="btn ghost" type="button" id="show-all">Show all</button></p>`
        : html`<p class="lede">No public events right now. Members see the full calendar.</p>`,
    );
    $("#show-all")?.addEventListener("click", () => setCategory(""));
    return;
  }
  render(box, html`<div class="events-list two">${events.map((e) => eventCard(e, { expanded: e.id === openId }))}</div>`);
  $$<HTMLButtonElement>("button.expand", box).forEach((b) =>
    b.addEventListener("click", () => {
      const id = b.closest<HTMLElement>(".event-card")!.dataset.id!;
      openId = openId === id ? null : id;
      show();
      box.querySelector<HTMLButtonElement>(`[data-id="${CSS.escape(id)}"] button.expand`)?.focus();
    }),
  );
}

let first = true;
async function load() {
  box.setAttribute("aria-busy", "true");
  if (!first) render(box, skeleton()); // first paint already has the skeleton in the HTML (no layout shift)
  first = false;
  const q = new URLSearchParams({ scope: "public" });
  if (category) q.set("category", category);
  const res = await api<{ events: PublicEvent[] }>(`events?${q}`);
  box.setAttribute("aria-busy", "false");
  if (!res.ok) {
    render(box, html`<p class="lede">The calendar didn't load. Refresh to try again.</p><p style="margin-top:16px"><button class="btn ghost" type="button" id="refresh">Refresh</button></p>`);
    $("#refresh")!.addEventListener("click", load);
    return;
  }
  events = res.data.events;
  show();
}

function setCategory(cat: string) {
  category = cat;
  $$<HTMLButtonElement>("#filters button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cat === cat)));
  const u = new URL(location.href);
  if (cat) u.searchParams.set("category", cat);
  else u.searchParams.delete("category");
  history.replaceState(null, "", u);
  void load();
}

$$<HTMLButtonElement>("#filters button").forEach((b) => {
  b.setAttribute("aria-pressed", String(b.dataset.cat === category));
  b.addEventListener("click", () => setCategory(b.dataset.cat ?? ""));
});
void load();
