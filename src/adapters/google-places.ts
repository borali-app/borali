import type { VenueSearch, FoundVenue } from "@/use-cases/search-venues";

type Place = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  addressComponents?: { longText: string; types: string[] }[];
};

/** Searches Google Places (new API). Throws when there is no key or Google refuses. */
export function googlePlaces(key = process.env.GOOGLE_PLACES_API_KEY): VenueSearch {
  return {
    async search(text, city) {
      if (!text.trim()) return [];
      if (!key) throw new Error("GOOGLE_PLACES_API_KEY is not set");
      const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        signal: AbortSignal.timeout(10_000),
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask":
            "places.id,places.displayName,places.formattedAddress,places.location,places.addressComponents",
        },
        body: JSON.stringify({
          textQuery: `${text}, ${city.name}`,
          languageCode: "pt-BR",
          regionCode: "BR",
          pageSize: 8,
        }),
      });
      if (!response.ok) throw new Error(`Google Places responded ${response.status}: ${await response.text()}`);
      const { places = [] } = (await response.json()) as { places?: Place[] };
      return places.flatMap((place): FoundVenue[] => {
        const municipality = place.addressComponents?.find((part) =>
          part.types.includes("administrative_area_level_2"),
        )?.longText;
        if (!place.displayName || !place.location || !municipality) return [];
        return [
          {
            googlePlaceId: place.id,
            name: place.displayName.text,
            address: place.formattedAddress ?? "",
            municipality,
            latitude: place.location.latitude,
            longitude: place.location.longitude,
          },
        ];
      });
    },
  };
}
