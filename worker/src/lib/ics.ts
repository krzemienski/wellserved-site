import type { EventRow } from "../routes/events-shared";

/** RFC 5545 VEVENT: CRLF line ends, text escaping, 75-octet line folding, UTC times. */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const utc = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export function icsFor(e: EventRow, domain: string): string {
  const location = [e.venue_name, e.address].filter(Boolean).join(", ");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Well Served//Events//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.id}@${domain}`,
    `DTSTAMP:${utc(new Date().toISOString())}`,
    `DTSTART:${utc(e.starts_at)}`,
    `DTEND:${utc(e.ends_at)}`,
    `SUMMARY:${esc(e.title)}`,
    ...(location ? [`LOCATION:${esc(location)}`] : []),
    `DESCRIPTION:${esc(e.description_md.replace(/[#*_>`]/g, ""))}`,
    `URL:https://${domain}/app/events?event=${e.id}`,
    `STATUS:${e.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
