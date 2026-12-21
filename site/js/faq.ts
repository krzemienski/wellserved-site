import { $, $$, initNav } from "./common";
import { publicConfig } from "../../shared/client";
import { html, render } from "../../shared/html";

initNav();
const phone = () => matchMedia("(max-width: 859px)").matches;

$$<HTMLButtonElement>(".faq-item button").forEach((b) =>
  b.addEventListener("click", () => {
    const open = b.getAttribute("aria-expanded") !== "true";
    if (open && phone()) {
      // §2.6: only one answer open at a time on phone
      $$<HTMLButtonElement>(".faq-item button[aria-expanded=true]").forEach((o) => {
        o.setAttribute("aria-expanded", "false");
        document.getElementById(o.getAttribute("aria-controls")!)!.hidden = true;
      });
    }
    b.setAttribute("aria-expanded", String(open));
    document.getElementById(b.getAttribute("aria-controls")!)!.hidden = !open;
  }),
);

const hash = location.hash.slice(1);
if (hash) $<HTMLButtonElement>(`#${CSS.escape(hash)} button`)?.click();

void publicConfig().then((cfg) => {
  if (cfg.eligibilityMode === "all_idf_veterans") {
    $("[data-eligibility]")!.textContent =
      "Former IDF soldiers who were released honorably and live in the New York area. The club is rooted in the lone soldier experience.";
    render(
      $("[data-documents]")!,
      html`Your IDF release certificate (Teudat Shichrur); a lone soldier certificate if you have one. Lost certificates can be reissued from the <a href="https://ishurim.prat.idf.il/Account/Login" rel="noopener">IDF personnel certificates site</a>.`,
    );
  }
  if (cfg.duesEnabled) $("[data-dues]")!.textContent = "Membership has annual dues; the amount is shown before you pay.";
  if (cfg.faqStructureAnswer) {
    $("[data-structure]")!.textContent = cfg.faqStructureAnswer;
    $("#structure")!.hidden = false;
  }
});
