import type { EventDetails } from "@/use-cases/get-event";
import { formatAgeRating, formatMoney, formatPrice, formatStart, formatVenue } from "@/lib/format";
import { formatLineup } from "@/lib/lineup";
import { wallTimeInZone } from "@/lib/time-zone";
import type { CurrentEvent, InitialValues } from "./novo/event-form";

/** The published Event as the form starts, to change some of its fields. */
export function editableValues(event: EventDetails): InitialValues {
  const wallTime = (instant: Date) => wallTimeInZone(instant, event.city.timeZone);
  return {
    ...event,
    // The Venue is searched for again; starting from its name would turn it into free text.
    venue: null,
    sessions: event.sessions.map(({ start, end }) => ({ start: wallTime(start), end: end && wallTime(end) })),
  };
}

/** The published Event in words, to show next to each field that may change. */
export function describeEvent(event: EventDetails, flyer: CurrentEvent["flyer"]): CurrentEvent {
  const { ageRating, kidsArea } = event;
  return {
    status: event.status,
    flyer,
    values: {
      title: event.title,
      description: event.description,
      format: event.format,
      categories: event.categories.join(", "),
      venue: [...new Set(event.sessions.map((session) => formatVenue(session.venue)))].join("; "),
      sessions: event.sessions
        .map(({ start, end }) =>
          [start, end].flatMap((instant) => (instant ? formatStart(instant, event.city.timeZone) : [])),
        )
        .map((times) => times.join(" até "))
        .join("; "),
      price: formatPrice(event) ?? "",
      coverCharge: event.coverCharge === null ? "" : formatMoney(event.coverCharge),
      ticketUrl: event.ticketUrl ?? "",
      lineup: formatLineup(event.lineup),
      layout: event.layoutImageUrl ? "há uma imagem" : "",
      ageRating: ageRating ? formatAgeRating(ageRating) : "",
      kidsArea: kidsArea === null ? "" : kidsArea ? "Sim" : "Não",
      parking: event.parking?.join(", ") ?? "",
      producers: event.producers.map((producer) => producer.name).join(", "),
      contact: event.contact ?? "",
      accessibility: event.accessibility?.join(", ") ?? "",
      socials: event.socials?.join(", ") ?? "",
    },
  };
}
