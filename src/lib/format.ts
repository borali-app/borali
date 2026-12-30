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

export function formatDate(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone, dateStyle: "medium" }).format(instant);
}

export function formatTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" }).format(instant);
}

/** Midnight is also what a Session gets when only its day is known. */
const isMidnight = (instant: Date, timeZone: string) => formatTime(instant, timeZone) === "00:00";

export const formatDay = (instant: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("pt-BR", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(instant);

/** When a Session starts: only the day when that is all that is known. */
export const formatStart = (start: Date, timeZone: string): string =>
  (isMidnight(start, timeZone) ? formatDay : formatDateTime)(start, timeZone);

export const TIME_NOT_INFORMED = "horário não informado";

/** "terça-feira, 29 de dezembro". */
export function formatLongDay(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone, weekday: "long", day: "numeric", month: "long" }).format(instant);
}

/** For a date written large: "29" and "ter, dez". */
export function formatDayParts(instant: Date, timeZone: string): { day: string; rest: string } {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("pt-BR", { timeZone, ...options }).format(instant).replace(".", "");
  return { day: part({ day: "numeric" }), rest: `${part({ weekday: "short" })}, ${part({ month: "short" })}` };
}

/** "até 23:00", with the date when the Session ends on another day. */
export function formatEnd(
  { start, end, allDay }: { start: Date; end: Date | null; allDay: boolean },
  timeZone: string,
): string {
  if (allDay) return end ? `até ${formatDay(end, timeZone)}, ${TIME_NOT_INFORMED}` : TIME_NOT_INFORMED;
  if (!end) return "término não informado";
  const sameDay = formatDate(start, timeZone) === formatDate(end, timeZone);
  return `até ${
    sameDay ? formatTime(end, timeZone) : formatDateTime(end, timeZone)
  }`;
}

/** "45 min", "5 h", "3 dias": only the size matters. */
export function formatDuration(hours: number): string {
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} dias`;
}

export function formatVenue(venue: { name: string; municipality: string | null }): string {
  return venue.municipality ? `${venue.name}, ${venue.municipality}` : venue.name;
}

export const statusLabel: Record<EventStatus, string> = {
  confirmed: "Confirmado",
  postponed: "Adiado",
  cancelled: "Cancelado",
};

const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatMoney = (value: number): string => reais.format(value);

/** Ticket price; null when not informed. */
export function formatPrice(price: {
  isFree: boolean | null;
  priceMin: number | null;
  priceMax: number | null;
}): string | null {
  if (price.isFree === null) return null;
  if (price.isFree) return "Gratuito";
  if (price.priceMin === null) return "Pago";
  const { priceMin: min, priceMax: max } = price;
  return max === null || max === min ? formatMoney(min) : `${formatMoney(min)} a ${formatMoney(max)}`;
}

export const formatAgeRating = (ageRating: string): string => (ageRating === "L" ? "Livre" : `${ageRating} anos`);
