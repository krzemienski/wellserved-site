import { $, $$, emailOk, initNav, mountTurnstile, wireForm } from "./common";
import { api } from "../../shared/client";
import { html, render } from "../../shared/html";

initNav();

type Partner = { id: string; name: string; type: string; category: string | null; neighborhood: string | null; logoUrl: string | null };
async function loadList() {
  const box = $("#partner-list")!; // skeleton rows are in the static HTML so first paint has the final layout
  const res = await api<{ partners: Partner[] }>("partners?scope=public");
  box.setAttribute("aria-busy", "false");
  if (!res.ok) {
    $("#current")!.hidden = true; // §2.5: list hidden; the inquiry form still works
    return;
  }
  if (!res.data.partners.length) return render(box, html`<p class="lede" style="margin-top:12px">Our first partners are signing on now.</p>`);
  render(
    box,
    html`<ul class="partner-rows">${res.data.partners.map(
      (p) =>
        html`<li><b>${p.logoUrl ? html`<img src="${p.logoUrl}" alt="" height="28" style="vertical-align:middle;margin-right:10px">` : ""}${p.name}</b><span>${[p.category ?? p.type, p.neighborhood]
          .filter(Boolean)
          .join(" · ")}</span></li>`,
    )}</ul>`,
  );
}

const form = $<HTMLFormElement>("#inquiry-form")!;
$$<HTMLButtonElement>(".type-cards button").forEach((b) =>
  b.addEventListener("click", () => {
    $<HTMLSelectElement>("#type")!.value = b.dataset.type!;
    $("#inquiry")!.scrollIntoView();
    $<HTMLInputElement>("#org")!.focus({ preventScroll: true });
  }),
);

void mountTurnstile($("#ts")!).then((turnstile) =>
  wireForm<{ replyBusinessDays: number }>({
    form,
    turnstile,
    validate: (v) => {
      const f: Record<string, string> = {};
      if (!v.org?.trim()) f.org = "Enter your organization's name.";
      if (!v.contactName?.trim()) f.contactName = "Enter a contact name.";
      if (!emailOk(v.email ?? "")) f.email = "Enter an email address we can reply to.";
      if (v.phone && !/^\+[1-9]\d{6,14}$/.test(v.phone.trim())) f.phone = "Use international format, for example +12125550123.";
      if (!v.type) f.type = "Choose an option.";
      if ((v.message ?? "").length > 1000) f.message = "Keep this under 1000 characters.";
      return f;
    },
    submit: (v, token) => api("partner-inquiries", { body: { ...v, turnstileToken: token } }),
    onSuccess: (d) => {
      const box = $("#inquiry-box")!;
      render(box, html`<p class="form-success" role="status" tabindex="-1">Thank you. The partnerships team replies within ${d.replyBusinessDays ?? 3} business days.</p>`);
      $<HTMLElement>(".form-success", box)!.focus();
    },
  }),
);
void loadList();
