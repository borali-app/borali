import type { VenueSearch, FoundVenue } from "@/use-cases/search-venues";

export function fakeVenueSearch(venues: FoundVenue[]): VenueSearch {
  return {
    search: async (text) =>
      venues.filter((venue) => venue.name.toLowerCase().includes(text.toLowerCase())),
  };
}
