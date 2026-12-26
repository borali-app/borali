import type { SessionVenue } from "@/use-cases/get-event";

const fullAddress = (venue: SessionVenue) => [venue.name, venue.address ?? venue.municipality].filter(Boolean).join(", ");

/** What to type as the destination in an app that takes no link. */
export const destinationText = (venue: SessionVenue) => venue.address ?? fullAddress(venue);

/** https://developers.google.com/maps/documentation/urls/get-started#directions-action */
export function googleMapsUrl(venue: SessionVenue, cityName: string): string {
  const params = new URLSearchParams({
    api: "1",
    // A free-text place needs the City, or the search could land anywhere.
    destination: venue.id === null ? `${venue.name}, ${cityName}` : fullAddress(venue),
  });
  if (venue.googlePlaceId) params.set("destination_place_id", venue.googlePlaceId);
  else if (venue.latitude !== null && venue.longitude !== null) {
    params.set("destination", `${venue.latitude},${venue.longitude}`);
  }
  return `https://www.google.com/maps/dir/?${params}`;
}

/** Uber takes the destination by coordinates; without them there is no link. https://developer.uber.com/docs/deep-linking */
export function uberUrl(venue: SessionVenue): string | null {
  if (venue.latitude === null || venue.longitude === null) return null;
  const params = new URLSearchParams({
    action: "setPickup",
    pickup: "my_location",
    "dropoff[latitude]": String(venue.latitude),
    "dropoff[longitude]": String(venue.longitude),
    "dropoff[nickname]": venue.name,
    "dropoff[formatted_address]": fullAddress(venue),
  });
  return `https://m.uber.com/ul/?${params}`;
}
