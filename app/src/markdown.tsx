import { Fragment, type ReactNode } from "react";

/**
 * Minimal Markdown → React for staff-written text (announcements, event and job descriptions):
 * paragraphs, #–### headings, - / 1. lists, **bold**, *italic*, [text](https://… | mailto:…).
 * No raw HTML is ever interpreted, so nothing typed into an editor can inject markup.
 */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(((?:https:\/\/|mailto:)[^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1]) out.push(<strong key={k}>{m[1]}</strong>);
    else if (m[2]) out.push(<em key={k}>{m[2]}</em>);
    else out.push(<a key={k} href={m[4]} rel="noopener noreferrer" target={m[4].startsWith("https") ? "_blank" : undefined}>{m[3]}</a>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return (
    <div className="md">
      {blocks.map((b, bi) => {
        const lines = b.split("\n").filter((l) => l.trim());
        if (!lines.length) return null;
        const h = lines[0].match(/^(#{1,3})\s+(.*)$/);
        if (h && lines.length === 1) {
          const Tag = (["h3", "h4", "h5"] as const)[h[1].length - 1];
          return <Tag key={bi}>{inline(h[2], `h${bi}`)}</Tag>;
        }
        if (lines.every((l) => /^\s*[-*]\s+/.test(l)))
          return <ul key={bi}>{lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*[-*]\s+/, ""), `u${bi}-${li}`)}</li>)}</ul>;
        if (lines.every((l) => /^\s*\d+\.\s+/.test(l)))
          return <ol key={bi}>{lines.map((l, li) => <li key={li}>{inline(l.replace(/^\s*\d+\.\s+/, ""), `o${bi}-${li}`)}</li>)}</ol>;
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l, `p${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
