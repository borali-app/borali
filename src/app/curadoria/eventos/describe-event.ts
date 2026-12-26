import type { EventDetails } from "@/use-cases/get-event";
import { formatAgeRating, formatDateTime, formatMoney, formatPrice, formatVenue } from "@/lib/format";
import { formatLineup } from "@/lib/lineup";
import type { CurrentEvent } from "./novo/event-form";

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
          [start, end].flatMap((instant) => (instant ? formatDateTime(instant, event.city.timeZone) : [])),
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
