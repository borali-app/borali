import { expect, it } from "vitest";
import { formatRecurrence } from "./recurrence";

const rule = { startTime: "20:00", endTime: null, until: null, isPaused: false };

it.each([
  [{ ...rule, frequency: "weekly", startDay: "2026-12-10" }, "Toda quinta-feira, às 20:00"],
  [{ ...rule, frequency: "biweekly", startDay: "2026-12-12" }, "A cada duas semanas, no sábado, às 20:00"],
  [{ ...rule, frequency: "monthly_weekday", startDay: "2026-12-10" }, "Todo mês, na 2ª quinta-feira, às 20:00"],
  [{ ...rule, frequency: "monthly_weekday", startDay: "2026-11-29" }, "Todo mês, no último domingo, às 20:00"],
  [
    { ...rule, frequency: "monthly_day", startDay: "2026-12-10", until: "2027-03-31" },
    "Todo mês, no dia 10, às 20:00, até 31/03/2027",
  ],
  [{ ...rule, frequency: "weekly", startDay: "2026-12-10", startTime: "00:00" }, "Toda quinta-feira, horário não informado"],
] as const)("describes %o", (recurrence, text) => {
  expect(formatRecurrence(recurrence)).toBe(text);
});
