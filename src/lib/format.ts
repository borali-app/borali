import type { EventStatus } from "@/use-cases/get-agenda";

export function formatDateTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(instant);
}

export function formatVenue(venue: { name: string; municipality: string | null }): string {
  return venue.municipality ? `${venue.name}, ${venue.municipality}` : venue.name;
}

export const statusLabel: Record<EventStatus, string> = {
  confirmed: "Confirmado",
  postponed: "Adiado",
  cancelled: "Cancelado",
};
