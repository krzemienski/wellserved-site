/**
 * Auto-escaping HTML templates for the vanilla public pages. Every interpolated value is escaped unless it is
 * itself an `html` fragment, so untrusted text can't become markup. render() parses with DOMParser (scripts inert).
 */
const RAW = Symbol("html");
export type Html = { readonly [RAW]: string };

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeText = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

function part(v: unknown): string {
  if (v == null || v === false) return "";
  if (Array.isArray(v)) return v.map(part).join("");
  if (typeof v === "object" && RAW in (v as object)) return (v as Html)[RAW];
  return escapeText(String(v));
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): Html {
  let out = strings[0];
  values.forEach((v, i) => (out += part(v) + strings[i + 1]));
  return { [RAW]: out };
}

/** Trusted static markup (no interpolation) — only for literals written in this codebase. */
export const trusted = (s: string): Html => ({ [RAW]: s });

export function render(el: Element, content: Html) {
  const doc = new DOMParser().parseFromString(`<body>${content[RAW]}</body>`, "text/html");
  el.replaceChildren(...doc.body.childNodes);
}

export function append(el: Element, content: Html) {
  const doc = new DOMParser().parseFromString(`<body>${content[RAW]}</body>`, "text/html");
  el.append(...doc.body.childNodes);
}
