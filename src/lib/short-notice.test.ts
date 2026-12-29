import { expect, it } from "vitest";
import { isShortNotice } from "./short-notice";

it("tells a Session less than 5 days away, in the City's time zone", () => {
  const now = new Date("2031-03-20T12:00:00Z"); // 9:00 in Natal
  const check = (...starts: string[]) => isShortNotice(starts, now, "America/Fortaleza");
  expect(check("2031-03-25T08:59")).toBe(true);
  expect(check("2031-03-25T09:00")).toBe(false);
  expect(check("2031-04-30T20:00", "2031-03-21T20:00")).toBe(true);
  expect(check("", "2031-04-30T20:00")).toBe(false);
  expect(check("")).toBe(false);
});
