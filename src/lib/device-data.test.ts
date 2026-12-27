import { expect, it } from "vitest";
import { parseDeviceData, SAVED_EVENTS_LIMIT, toggleFollowedCategory, toggleSavedEvent } from "./device-data";

const now = new Date("2030-05-10T12:00:00Z");
const empty = parseDeviceData(null);

it("saves and removes, with the date and a version for a future account", () => {
  const saved = toggleFollowedCategory(toggleSavedEvent(empty, 7, now), 3, now);
  expect(parseDeviceData(JSON.stringify(saved))).toEqual({
    version: 1,
    savedEvents: [{ id: 7, savedAt: "2030-05-10T12:00:00.000Z" }],
    followedCategories: [{ id: 3, followedAt: "2030-05-10T12:00:00.000Z" }],
  });
  expect(toggleFollowedCategory(toggleSavedEvent(saved, 7, now), 3, now)).toEqual(empty);
});

it("drops the oldest Event above the limit", () => {
  let data = empty;
  for (let id = 1; id <= SAVED_EVENTS_LIMIT + 1; id++) data = toggleSavedEvent(data, id, now);
  expect(data.savedEvents).toHaveLength(SAVED_EVENTS_LIMIT);
  expect(data.savedEvents[0].id).toBe(2);
});

it.each(["{", "[]", '"x"', '{"version":2}', '{"version":1,"savedEvents":"x","followedCategories":[null,{"id":"1"}]}'])(
  "reads %s as nothing saved",
  (text) => expect(parseDeviceData(text)).toEqual(empty),
);
