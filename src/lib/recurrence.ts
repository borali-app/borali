import type { Frequency, Recurrence } from "@/use-cases/recurrence";

export const frequencyLabel: Record<Frequency, string> = {
  weekly: "Toda semana",
  biweekly: "A cada duas semanas",
  monthly_weekday: "Todo mês, no mesmo dia da semana (ex.: 2ª quinta-feira)",
  monthly_day: "Todo mês, no mesmo dia do mês (ex.: dia 12)",
};

const weekdays = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** "Toda quinta-feira, às 20:00, até 31/03/2027" */
export function formatRecurrence({ frequency, startDay, startTime, until }: Recurrence): string {
  const [, , day] = startDay.split("-").map(Number);
  const weekday = new Date(`${startDay}T00:00Z`).getUTCDay();
  const name = weekdays[weekday];
  const masculine = weekday === 0 || weekday === 6;
  const position = Math.ceil(day / 7);
  const ordinal = position === 5 ? (masculine ? "último" : "última") : `${position}${masculine ? "º" : "ª"}`;
  const dates = {
    weekly: `${masculine ? "Todo" : "Toda"} ${name}`,
    biweekly: `A cada duas semanas, ${masculine ? "no" : "na"} ${name}`,
    monthly_weekday: `Todo mês, ${masculine ? "no" : "na"} ${ordinal} ${name}`,
    monthly_day: `Todo mês, no dia ${day}`,
  }[frequency];
  return `${dates}, às ${startTime}${until ? `, até ${until.split("-").reverse().join("/")}` : ""}`;
}
