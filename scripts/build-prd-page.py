"""Build the PRD review page from PRD.md.

Usage: python3 scripts/build-prd-page.py PRD.md assets/badge-mask.png prd/index.html [--fragment]
Default output is a standalone page for the review site (/prd/). --fragment writes the
head-less version the Artifact tool expects. Needs the `markdown` package (pip install markdown).
"""
import base64, html, re, sys
from pathlib import Path
import markdown

prd_path, badge_path, out_path = map(Path, sys.argv[1:4])
fragment = "--fragment" in sys.argv[4:]
src = prd_path.read_text("utf-8")

# Drop the H1 and the status line; the page header carries them.
src = re.sub(r"\A# .*?\n\nStatus:.*?\n", "", src, flags=re.S)

# Pull mermaid fences out before conversion.
diagrams = []
def keep_mermaid(m):
    diagrams.append(m.group(1))
    return f"\n\nMERMAIDBLOCK{len(diagrams) - 1}\n\n"
src = re.sub(r"```mermaid\n(.*?)```", keep_mermaid, src, flags=re.S)

# Escape <placeholders> outside code spans and fences; add blank lines before tight lists.
out, in_fence, prev = [], False, ""
for line in src.split("\n"):
    if line.startswith("```"):
        in_fence = not in_fence
        out.append(line); prev = line; continue
    if not in_fence:
        parts = line.split("`")
        for i in range(0, len(parts), 2):
            parts[i] = parts[i].replace("<", "&lt;").replace(">", "&gt;")
        line = "`".join(parts)
        is_item = bool(re.match(r"\s*(?:- |\d+\. )", line))
        prev_item = bool(re.match(r"\s*(?:- |\d+\. )", prev))
        if is_item and prev.strip() and not prev_item and not prev.startswith("|"):
            out.append("")
    out.append(line); prev = line
src = "\n".join(out)

body = markdown.markdown(src, extensions=["tables", "fenced_code", "sane_lists"], output_format="html")

# Headings: stable ids, screen sections, TOC data.
toc, screens = [], []
def h2(m):
    text = re.sub(r"<[^>]+>", "", m.group(1))
    num = re.match(r"(\d+)\.", text)
    hid = f"sec-{num.group(1)}" if num else re.sub(r"\W+", "-", text.lower()).strip("-")
    if text.lower().startswith("sources"):
        hid = "sources"
    toc.append((2, hid, text))
    return f'<h2 id="{hid}">{m.group(1)}</h2>'
def h3(m):
    text = re.sub(r"<[^>]+>", "", m.group(1))
    sm = re.match(r"(\d+\.\d+)\s+(S\d+)\s+—\s+(.*)", text)
    if sm:
        sid = sm.group(2).lower(); screens.append((sm.group(2), sm.group(3)))
        toc.append((3, sid, f"{sm.group(2)} · {sm.group(3)}"))
        return (f'</section><section class="screen" id="{sid}" aria-labelledby="{sid}-h">'
                f'<h3 id="{sid}-h"><span class="sid">{sm.group(2)}</span> {html.escape(sm.group(3))}</h3>')
    num = re.match(r"(\d+\.\d+)", text)
    hid = "s-" + num.group(1).replace(".", "-") if num else ("sources" if text == "Sources" else re.sub(r"\W+", "-", text.lower()).strip("-"))
    toc.append((3, hid, text))
    return f'</section><section class="sub"><h3 id="{hid}">{m.group(1)}</h3>'
body = re.sub(r"<h([23])>(.*?)</h\1>", lambda m: h2(re.match(r"<h2>(.*?)</h2>", m.group(0))) if m.group(1) == "2" else h3(re.match(r"<h3>(.*?)</h3>", m.group(0))), body)
# Balance the section wrappers: open one after each h2, close before the next h2 and at the end.
body = re.sub(r'(<h2 id="[^"]+">.*?</h2>)', r"</section>\1<section class=\"sub\">", body)
body = "<section>" + body + "</section>"
body = re.sub(r"<section(?: class=\"sub\")?>\s*</section>", "", body)

# Source tags -> links; first source item of each tag gets the anchor.
seen = set()
def src_item(m):
    tag = m.group(1)
    anchor = "" if tag in seen else f' id="src-{tag}"'
    seen.add(tag)
    return f'<li{anchor}><span class="tag">{tag}</span>'
body = re.sub(r"<li>\[([SD]\d+)\]", src_item, body)
body = re.sub(r"\[([SD]\d+)\]", r'<a class="ref" href="#src-\1">\1</a>', body)

# Status chips.
body = body.replace("UNVERIFIED", '<span class="chip warn">Unverified</span>')
body = body.replace("Open decision.", '<span class="chip open">Open decision</span>')

# Bare URLs -> links (outside existing tags/attributes and code).
body = re.sub(r'(?<![="\'>])(https?://[^\s<)"]+[^\s<)".,;])', r'<a href="\1">\1</a>', body)

# Hex swatches in table cells.
body = re.sub(r"<td>(#[0-9A-Fa-f]{6})</td>", r'<td><span class="sw" style="--c:\1"></span><code>\1</code></td>', body)
body = re.sub(r"<td>(rgba\([^<]+\))</td>", r'<td><span class="sw" style="--c:\1"></span><code>\1</code></td>', body)

# Tables scroll inside their own container.
body = body.replace("<table>", '<div class="table-wrap"><table>').replace("</table>", "</table></div>")

# Mermaid diagrams render natively in artifacts.
for i, d in enumerate(diagrams):
    body = body.replace(f"<p>MERMAIDBLOCK{i}</p>",
                        f'<figure class="diagram"><pre class="mermaid">{html.escape(d)}</pre>'
                        f'<figcaption>Clients, the single Worker, its storage, and outside services.</figcaption></figure>')

# Label paragraphs inside screen sections.
body = re.sub(r"<p><strong>(Purpose|Layout \([^)]*\)|States|Controls|APIs called):</strong>",
              r'<p class="lbl"><strong>\1</strong>', body)

# ---- summary panel data ----
def screen_group(lo, hi):
    return "".join(f'<li><a href="#{s.lower()}"><span class="sid">{s}</span>{html.escape(n)}</a></li>'
                   for s, n in screens if lo <= int(s[1:]) <= hi)
steps = re.findall(r"^\d+\. \*\*(.+?)\*\*", prd_path.read_text("utf-8").split("### 3.11 Delivery order")[1].split("## 4.")[0], flags=re.M)
steps_html = "".join(f"<li><span>{html.escape(s.rstrip('.'))}</span></li>" for s in steps)

toc_html = []
for lvl, hid, text in toc:
    if lvl == 2:
        if toc_html: toc_html.append("</ol></li>")
        toc_html.append(f'<li><a href="#{hid}">{html.escape(text)}</a><ol>')
    elif not re.match(r"S\d+ ·", text):
        toc_html.append(f'<li><a href="#{hid}">{html.escape(text)}</a></li>')
toc_html.append("</ol></li>")
toc_html = "".join(toc_html).replace("<ol></ol>", "")

badge = base64.b64encode(badge_path.read_bytes()).decode()

page = f"""<title>Well Served PRD</title>
<meta name="claude:search" content="Product requirements document for the Well Served members club website for released IDF lone soldiers in New York. Readers scan goals, delivery steps, open decisions and a screen index, then read the full spec: 27 screens with states and API routes, system architecture, configuration tables and cited research. A long-form spec page in cream and navy with a contents sidebar, like an engineering design doc.">
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Marcellus&family=PT+Serif:ital,wght@0,400;0,700;1,400&family=PT+Sans:wght@400;700&family=JetBrains+Mono:wght@400;500&display=swap">
<style>
/* Layout: brand header band, then contents rail + one reading column; summary panel before the full spec. */
:root {{
  --bg: #F5F1E7; --surface: #FBF8F1; --ink: #18243B; --ink-2: #4A556B; --line: #DCD4C3;
  --accent: #3E6478; --accent-soft: #809EAE; --code-bg: #EEE8DA;
  --warn-fg: #8A4F0E; --warn-bg: #F3E2C3; --open-fg: #26476A; --open-bg: #DCE6EE;
  --display: "Marcellus", "Cormorant Garamond", Georgia, serif;
  --body: "PT Serif", Georgia, "Times New Roman", serif;
  --ui: "PT Sans", "Helvetica Neue", Arial, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace;
}}
@media (prefers-color-scheme: dark) {{ :root:not([data-theme="light"]) {{
  --bg: #0B0E15; --surface: #111622; --ink: #ECE6D8; --ink-2: #A8B0BF; --line: #262E40;
  --accent: #A9C3D0; --accent-soft: #809EAE; --code-bg: #161C2A;
  --warn-fg: #EBC07A; --warn-bg: #2B2214; --open-fg: #BFD5E2; --open-bg: #1A2638; color-scheme: dark; }} }}
:root[data-theme="dark"] {{
  --bg: #0B0E15; --surface: #111622; --ink: #ECE6D8; --ink-2: #A8B0BF; --line: #262E40;
  --accent: #A9C3D0; --accent-soft: #809EAE; --code-bg: #161C2A;
  --warn-fg: #EBC07A; --warn-bg: #2B2214; --open-fg: #BFD5E2; --open-bg: #1A2638; color-scheme: dark; }}
html {{ scroll-behavior: smooth; }}
@media (prefers-reduced-motion: reduce) {{ html {{ scroll-behavior: auto; }} }}
body {{ background: var(--bg); color: var(--ink); font: 400 17px/1.62 var(--body);
  padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); padding-block: 0 64px; }}
a {{ color: var(--accent); text-underline-offset: 2px; }}
:focus-visible {{ outline: 2px solid var(--accent); outline-offset: 2px; }}
.shell {{ max-width: 1240px; margin: 0 auto; }}
header.top {{ display: flex; gap: 24px; align-items: center; flex-wrap: wrap; padding-block: 40px 28px; border-bottom: 1px solid var(--line); }}
.badge {{ width: 150px; aspect-ratio: 900 / 431; max-width: 100%; background: var(--ink);
  -webkit-mask: url(data:image/png;base64,{badge}) center / contain no-repeat; mask: url(data:image/png;base64,{badge}) center / contain no-repeat; flex: none; }}
.titles {{ min-width: 0; flex: 1 1 320px; }}
.eyebrow {{ font: 700 12px/1.2 var(--ui); letter-spacing: .16em; text-transform: uppercase; color: var(--ink-2); }}
h1 {{ font: 400 clamp(32px, 4.6vw, 48px)/1.08 var(--display); margin: 8px 0 10px; text-wrap: balance; }}
.meta {{ font: 400 14.5px/1.5 var(--ui); color: var(--ink-2); display: flex; flex-wrap: wrap; gap: 6px 18px; }}
.layout {{ display: grid; grid-template-columns: 1fr; gap: 40px; padding-top: 28px; }}
@media (min-width: 1040px) {{ .layout {{ grid-template-columns: 15.5rem minmax(0, 1fr); }} }}
nav.toc {{ font: 400 14.5px/1.45 var(--ui); }}
nav.toc ol {{ list-style: none; margin: 0; padding: 0; }}
nav.toc > details > ol > li {{ margin-top: 10px; }}
nav.toc > details > ol > li > a {{ font-weight: 700; color: var(--ink); }}
nav.toc li ol {{ padding-left: 12px; border-left: 1px solid var(--line); margin-top: 4px; }}
nav.toc li ol a {{ color: var(--ink-2); display: block; padding: 2px 0; text-decoration: none; }}
nav.toc a:hover {{ color: var(--accent); }}
nav.toc summary {{ font: 700 12px/1.2 var(--ui); letter-spacing: .16em; text-transform: uppercase; color: var(--ink-2); cursor: pointer; padding: 8px 0; }}
@media (min-width: 1040px) {{ nav.toc {{ position: sticky; top: calc(env(safe-area-inset-top, 0px) + 20px); align-self: start; max-height: calc(100vh - 40px); overflow-y: auto; padding-right: 8px; }} }}
main {{ min-width: 0; }}
.prose > * {{ max-width: 74ch; }}
.prose .table-wrap, .prose figure.diagram, .prose pre, .prose .screen, .prose .summary {{ max-width: none; }}
h2 {{ font: 400 clamp(28px, 3.4vw, 36px)/1.15 var(--display); margin: 64px 0 14px; padding-top: 18px; border-top: 2px solid var(--ink); text-wrap: balance; scroll-margin-top: 20px; }}
h3 {{ font: 700 21px/1.3 var(--ui); margin: 36px 0 10px; text-wrap: balance; scroll-margin-top: 20px; }}
h4 {{ font: 700 16px/1.3 var(--ui); margin: 24px 0 8px; }}
p, li {{ margin: 0 0 10px; }}
ul, ol {{ padding-left: 1.3em; margin: 0 0 14px; }}
li > ul, li > ol {{ margin-top: 6px; }}
code {{ font: 400 .86em/1.4 var(--mono); background: var(--code-bg); padding: 1px 5px; border-radius: 4px; overflow-wrap: anywhere; }}
pre {{ background: var(--code-bg); border: 1px solid var(--line); border-radius: 6px; padding: 16px; overflow-x: auto; font: 400 13px/1.55 var(--mono); }}
pre code {{ background: none; padding: 0; font-size: inherit; overflow-wrap: normal; }}
.table-wrap {{ overflow-x: auto; margin: 14px 0 22px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); }}
table {{ border-collapse: collapse; width: 100%; font: 400 14.5px/1.45 var(--ui); font-variant-numeric: tabular-nums; }}
th, td {{ text-align: left; vertical-align: top; padding: 9px 12px; border-bottom: 1px solid var(--line); }}
th {{ font-weight: 700; font-size: 12.5px; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-2); background: var(--bg); }}
tr:last-child td {{ border-bottom: 0; }}
td code {{ white-space: nowrap; }}
.sw {{ display: inline-block; width: 14px; height: 14px; border-radius: 3px; background: var(--c); border: 1px solid var(--line); vertical-align: -2px; margin-right: 6px; }}
a.ref {{ font: 700 11px/1 var(--ui); letter-spacing: .04em; text-decoration: none; color: var(--accent); background: var(--open-bg); padding: 2px 5px; border-radius: 3px; vertical-align: 1px; }}
.chip {{ font: 700 11px/1 var(--ui); letter-spacing: .08em; text-transform: uppercase; padding: 3px 7px; border-radius: 99px; white-space: nowrap; vertical-align: 1px; }}
.chip.warn {{ color: var(--warn-fg); background: var(--warn-bg); }}
.chip.open {{ color: var(--open-fg); background: var(--open-bg); }}
.screen {{ border: 1px solid var(--line); background: var(--surface); border-radius: 8px; padding: 4px 22px 14px; margin: 22px 0; scroll-margin-top: 20px; }}
.screen h3 {{ margin-top: 16px; display: flex; gap: 10px; align-items: baseline; }}
.sid {{ font: 700 12px/1 var(--mono); color: var(--accent); border: 1px solid var(--accent-soft); border-radius: 4px; padding: 4px 6px; flex: none; }}
p.lbl {{ margin-top: 14px; }}
p.lbl > strong:first-child {{ display: block; font: 700 11.5px/1.2 var(--ui); letter-spacing: .14em; text-transform: uppercase; color: var(--ink-2); margin-bottom: 4px; }}
.screen ul {{ margin-top: 4px; }}
figure.diagram {{ margin: 18px 0 26px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); padding: 16px; overflow-x: auto; }}
figure.diagram pre {{ background: none; border: 0; padding: 0; }}
figcaption {{ font: 400 13.5px/1.4 var(--ui); color: var(--ink-2); margin-top: 10px; }}
#sources ~ ul li, h3#sources + ul li {{ font: 400 14px/1.5 var(--ui); overflow-wrap: anywhere; }}
.tag {{ font: 700 11px/1 var(--mono); color: var(--accent); margin-right: 6px; }}
/* summary */
.summary {{ display: grid; gap: 18px; grid-template-columns: 1fr; margin-bottom: 12px; }}
@media (min-width: 760px) {{ .summary {{ grid-template-columns: repeat(2, minmax(0, 1fr)); }} }}
.panel {{ border: 1px solid var(--line); background: var(--surface); border-radius: 8px; padding: 18px 20px; min-width: 0; }}
.panel h2 {{ font: 700 12px/1.2 var(--ui); letter-spacing: .16em; text-transform: uppercase; color: var(--ink-2); border: 0; margin: 0 0 12px; padding: 0; }}
.panel p, .panel li {{ font: 400 15px/1.5 var(--ui); }}
.panel.wide {{ grid-column: 1 / -1; }}
ol.steps {{ list-style: none; padding: 0; margin: 0; counter-reset: step; display: grid; gap: 8px; }}
ol.steps li {{ counter-increment: step; display: grid; grid-template-columns: 30px 1fr; gap: 10px; align-items: baseline; margin: 0; }}
ol.steps li::before {{ content: counter(step); font: 400 20px/1 var(--display); color: var(--accent); }}
.decisions li {{ margin-bottom: 8px; }}
.screens-idx {{ display: grid; gap: 16px; grid-template-columns: 1fr; }}
@media (min-width: 760px) {{ .screens-idx {{ grid-template-columns: repeat(3, minmax(0, 1fr)); }} }}
.screens-idx h3 {{ font: 700 14px/1.2 var(--ui); margin: 0 0 8px; }}
.screens-idx ul {{ list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }}
.screens-idx a {{ display: flex; gap: 8px; align-items: baseline; text-decoration: none; color: var(--ink); font: 400 14.5px/1.35 var(--ui); padding: 3px 0; }}
.screens-idx a:hover {{ color: var(--accent); }}
.screens-idx .sid {{ font-size: 10.5px; padding: 2px 4px; min-width: 34px; text-align: center; }}
footer.end {{ margin-top: 56px; padding-top: 18px; border-top: 1px solid var(--line); font: 400 13.5px/1.5 var(--ui); color: var(--ink-2); }}
</style>

<div class="shell">
<header class="top">
  <div class="badge" role="img" aria-label="Well Served, The Lone Soldier Club, est. 2026"></div>
  <div class="titles">
    <div class="eyebrow">Product requirements · Functional site v1</div>
    <h1>Well Served: the working members club site</h1>
    <div class="meta">
      <span>Draft for founder and engineering review</span><span>20 Dec 2026</span>
      <a href="https://krzemienski.github.io/wellserved-site/">Prototype (GitHub Pages)</a>
      <a href="https://wellserved.krzemienski.workers.dev/">Prototype (Cloudflare)</a>
      <a href="https://github.com/krzemienski/wellserved-site/blob/main/PRD.md">PRD.md in the repo</a>
    </div>
  </div>
</header>

<div class="layout">
  <nav class="toc" aria-label="Contents">
    <details open id="toc-details"><summary>Contents</summary>
      <ol><li><a href="#summary">At a glance</a></li>{toc_html}</ol>
    </details>
  </nav>
  <main class="prose">
    <section id="summary" class="summary" aria-label="At a glance">
      <div class="panel">
        <h2>What it is</h2>
        <p>The production version of the three-direction prototype: applications with document verification, a numbered member card that venues scan, events with RSVP limits, perks, mentors, job introductions, confidential care referrals, and a staff console. One Cloudflare Worker with D1, R2, Turnstile, Clerk sign-in and Resend email.</p>
        <p><strong>{len(screens)} screens</strong> · <strong>9 measurable goals</strong> · <strong>{len(steps)} delivery steps</strong></p>
      </div>
      <div class="panel">
        <h2>Delivery order</h2>
        <ol class="steps">{steps_html}</ol>
      </div>
      <div class="panel">
        <h2>Founders decide</h2>
        <ul class="decisions">
          <li><strong>Design direction.</strong> Defaults to Option A (Ember); one setting switches it.</li>
          <li><strong>Who can join.</strong> Lone soldiers only (default) or all former IDF soldiers.</li>
          <li><strong>Contact address.</strong> Default sender is club@wellservednyc.com until confirmed.</li>
          <li><strong>Legal structure.</strong> The FAQ answer stays hidden until it is set.</li>
          <li><strong>Care referrals.</strong> Counsel confirms the privacy position; care stays off until referral agreements are signed.</li>
        </ul>
      </div>
      <div class="panel">
        <h2>Check before building</h2>
        <ul class="decisions">
          <li>Apple Wallet pass package and update service (Apple's pages didn't load).</li>
          <li>Hono's current major version.</li>
          <li>Stripe's subscription updated and deleted event names.</li>
          <li>Whether the Veterans Crisis Line serves former IDF soldiers; the site points to 988 meanwhile.</li>
        </ul>
      </div>
      <div class="panel wide">
        <h2>Screen index</h2>
        <div class="screens-idx">
          <div><h3>Public</h3><ul>{screen_group(1, 11)}</ul></div>
          <div><h3>Members</h3><ul>{screen_group(12, 19)}</ul></div>
          <div><h3>Staff</h3><ul>{screen_group(20, 27)}</ul></div>
        </div>
      </div>
    </section>
    {body}
    <footer class="end">Generated from PRD.md in krzemienski/wellserved-site. Sources retrieved 20 Dec 2026.</footer>
  </main>
</div>
</div>
<script>
(function () {{
  var d = document.getElementById("toc-details");
  var mq = window.matchMedia("(min-width: 1040px)");
  function sync() {{ d.open = mq.matches; }}
  sync();
  if (mq.addEventListener) mq.addEventListener("change", sync);
  d.addEventListener("click", function (e) {{ if (e.target.tagName === "A" && !mq.matches) d.open = false; }});
}})();
</script>
"""
if not fragment:
    head, rest = page.split("</style>", 1)
    head = head.replace('<meta name="claude:viewport-fit-sides" content="cover">\n', "")
    head = __import__("re").sub(r'<meta name="claude:search"[^>]*>\n', "", head)
    favicon = ("<link rel=\"icon\" href=\"data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20viewBox%3D%270%200%2032%2032%27%3E"
               "%3Crect%20width%3D%2732%27%20height%3D%2732%27%20rx%3D%277%27%20fill%3D%27%2318243B%27/%3E%3Cpath%20d%3D%27M10.5%2027%2013%205%27%20stroke%3D%27%23F5F1E7%27%20stroke-width%3D%272.2%27%20stroke-linecap%3D%27round%27/%3E"
               "%3Cpath%20d%3D%27M13%206.2c4.6-1.4%207.8%201.6%2013.5%201.2-4.2%202.6-8%203.6-14.2%204.6z%27%20fill%3D%27%23F5F1E7%27/%3E%3C/svg%3E\">")
    mermaid = ('<script src="https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js"></script>\n'
               '<script>mermaid.initialize({ startOnLoad: true, securityLevel: "strict", '
               'theme: window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "neutral" });</script>\n')
    page = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
            '<meta name="robots" content="noindex">\n' + favicon + "\n" + head + "</style>\n</head>\n<body>"
            + rest + mermaid + "</body>\n</html>\n")
    page = page.replace('<footer class="end">Generated from PRD.md', '<footer class="end"><a href="../">All design options</a> · Generated from PRD.md')
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(page, "utf-8")
print(f"wrote {out_path} ({len(page):,} bytes); screens={len(screens)} steps={len(steps)} toc={len(toc)} diagrams={len(diagrams)}")
