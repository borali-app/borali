import type { EventDetails, EventSession } from "@/use-cases/get-event";
import { formatVenue, TIME_NOT_INFORMED } from "./format";
import { wallTimeInZone } from "./time-zone";

const utc = (instant: Date) => instant.toISOString().replace(/[-:]|\.\d{3}/g, "");

function entry(event: EventDetails, session: EventSession, url: string) {
  const { venue } = session;
  const day = (instant: Date) => wallTimeInZone(instant, event.city.timeZone).slice(0, 10).replaceAll("-", "");
  return {
    // Whole days when no time is known; as calendars want, the end is the day after the last.
    ...(session.allDay
      ? { start: day(session.start), end: day(session.overAt) }
      : { start: utc(session.start), end: session.end && utc(session.end) }),
    location: venue.address ? `${venue.name}, ${venue.address}` : formatVenue(venue),
    description: [
      event.description,
      session.allDay ? `Atenção: ${TIME_NOT_INFORMED}.` : !session.end && "Horário de término: não informado.",
      url,
    ].filter(Boolean).join("\n\n"),
  };
}

export function googleCalendarUrl(event: EventDetails, session: EventSession, url: string): string {
  const { start, end, location, description } = entry(event, session, url);
  // The page link is what matters most: a long description would push it out of the URL limit.
  const details = description.length > 1500 ? url : description;
  // Google requires an end; the same instant is how it shows an event without a duration.
  const dates = `${start}/${end ?? start}`;
  const params = new URLSearchParams({ action: "TEMPLATE", text: event.title, dates, location, details });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** iCalendar file (RFC 5545) with a single Session. */
export function icsFile(event: EventDetails, session: EventSession, url: string, now: Date): string {
  const { start, end, location, description } = entry(event, session, url);
  const type = session.allDay ? ";VALUE=DATE" : "";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Borali//Agenda cultural//PT-BR",
    "BEGIN:VEVENT",
    `UID:event-${event.id}-${start}@borali`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART${type}:${start}`,
    ...(end ? [`DTEND${type}:${end}`] : []),
    `SUMMARY:${escapeText(event.title)}`,
    `LOCATION:${escapeText(location)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

const escapeText = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");

/** Lines have at most 75 bytes; the continuation starts with a space. */
function fold(line: string): string {
  let folded = "";
  let size = 0;
  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    if (size + bytes > 75) {
      folded += "\r\n ";
      size = 1;
    }
    folded += character;
    size += bytes;
  }
  return folded;
}
