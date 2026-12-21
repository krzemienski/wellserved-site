import { parseJson } from "../lib/db";

export type EventRow = {
  id: string;
  title: string;
  category: string;
  tags_json: string;
  visibility: "public" | "members";
  status: "draft" | "published" | "cancelled";
  starts_at: string;
  ends_at: string;
  venue_name: string | null;
  address: string | null;
  neighborhood: string | null;
  capacity: number;
  max_guests: number;
  rsvp_closes_at: string;
  description_md: string;
  host: string | null;
  cancel_note: string | null;
  created_at: string;
  updated_at: string;
};

export function formatWhen(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

const firstLine = (md: string) =>
  md
    .split(/\n+/)
    .map((l) => l.replace(/[#*_>`]/g, "").trim())
    .find(Boolean) ?? "";

export function chipFor(e: Pick<EventRow, "capacity" | "max_guests">) {
  return e.max_guests > 0 ? `Members +${e.max_guests}` : `${e.capacity} seats`;
}

/** Public shape: neighborhood, never the address (§2.4). */
export function publicEvent(e: EventRow, tz: string) {
  return {
    id: e.id,
    title: e.title,
    category: e.category,
    tags: parseJson<string[]>(e.tags_json, []),
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    when: formatWhen(e.starts_at, tz),
    neighborhood: e.neighborhood,
    summary: firstLine(e.description_md),
    descriptionMd: e.description_md,
    chip: chipFor(e),
  };
}
