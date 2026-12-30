import { describe, expect, it } from "vitest";
import type { EventDetails, EventSession, SessionVenue } from "@/use-cases/get-event";
import { googleCalendarUrl, icsFile } from "./calendar";
import { googleMapsUrl, uberUrl } from "./directions";

const theater: SessionVenue = {
  id: 1,
  name: "Teatro Alberto Maranhão",
  municipality: "Natal",
  address: "Praça Augusto Severo, 251",
  latitude: -5.78,
  longitude: -35.2,
  googlePlaceId: "ChIJabc",
  accessibility: null,
};
const freeText: SessionVenue = {
  id: null,
  name: "Beco da Lama",
  municipality: null,
  address: null,
  latitude: null,
  longitude: null,
  googlePlaceId: null,
  accessibility: null,
};
const params = (url: string) => Object.fromEntries(new URL(url).searchParams);

describe("directions", () => {
  it("opens the Venue in Google Maps and Uber", () => {
    expect(params(googleMapsUrl(theater, "Natal"))).toEqual({
      api: "1",
      destination: "Teatro Alberto Maranhão, Praça Augusto Severo, 251",
      destination_place_id: "ChIJabc",
    });
    expect(params(googleMapsUrl({ ...theater, googlePlaceId: null }, "Natal")).destination).toBe("-5.78,-35.2");
    expect(params(uberUrl(theater)!)).toMatchObject({
      action: "setPickup",
      "dropoff[latitude]": "-5.78",
      "dropoff[longitude]": "-35.2",
      "dropoff[nickname]": "Teatro Alberto Maranhão",
    });
  });

  it("searches a free-text place in the City, without Uber", () => {
    expect(params(googleMapsUrl(freeText, "Natal")).destination).toBe("Beco da Lama, Natal");
    expect(uberUrl(freeText)).toBeNull();
  });
});

describe("calendar", () => {
  const event = { id: 7, title: "Show; de verão, 2", description: "Linha 1\nLinha 2" } as EventDetails;
  const start = new Date("2026-12-12T23:00:00Z");
  const url = "https://borali.exemplo/natal/eventos/7";

  const timed = (session: Pick<EventSession, "start" | "end" | "venue">): EventSession => ({
    ...session,
    allDay: false,
    overAt: session.end ?? session.start,
  });

  it("takes the whole days when no time is known", () => {
    const inCity = { ...event, city: { slug: "natal", name: "Natal", timeZone: "America/Fortaleza" } };
    const session = {
      start: new Date("2026-12-30T03:00:00Z"),
      end: null,
      allDay: true,
      overAt: new Date("2026-12-31T03:00:00Z"),
      venue: freeText,
    };

    const link = params(googleCalendarUrl(inCity, session, url));
    expect(link.dates).toBe("20261230/20261231");
    expect(link.details).toContain("horário não informado");
    const ics = icsFile(inCity, session, url, start);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20261231\r\n");
  });

  it("builds the Google Calendar link", () => {
    const end = new Date("2026-12-13T02:30:00Z");
    expect(params(googleCalendarUrl(event, timed({ start, end, venue: theater }), url))).toEqual({
      action: "TEMPLATE",
      text: "Show; de verão, 2",
      dates: "20261212T230000Z/20261213T023000Z",
      location: "Teatro Alberto Maranhão, Praça Augusto Severo, 251",
      details: `Linha 1\nLinha 2\n\n${url}`,
    });
  });

  it("does not let the text of the Event add lines to the file", () => {
    const forged = { ...event, title: "Show\rATTENDEE:x\r\nATTENDEE:y\nATTENDEE:z" };
    const ics = icsFile(forged, timed({ start, end: null, venue: freeText }), url, start);

    expect(ics.split(/[\r\n]+/).some((line) => line.startsWith("ATTENDEE"))).toBe(false);
  });

  it("builds an escaped iCalendar file, with lines of up to 75 bytes", () => {
    const ics = icsFile(event, timed({ start, end: null, venue: freeText }), url, new Date("2026-12-01T00:00:00Z"));

    expect(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
    expect(ics).not.toContain("DTEND");
    const unfolded = ics.replace(/\r\n /g, "").split("\r\n");
    expect(unfolded).toEqual(
      expect.arrayContaining([
        "UID:event-7-20261212T230000Z@borali",
        "DTSTART:20261212T230000Z",
        "SUMMARY:Show\\; de verão\\, 2",
        "LOCATION:Beco da Lama",
        `DESCRIPTION:Linha 1\\nLinha 2\\n\\nHorário de término: não informado.\\n\\n${url}`,
      ]),
    );
  });
});
