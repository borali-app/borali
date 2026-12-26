import type { VenueSearch, FoundVenue } from "@/use-cases/search-venues";

type Place = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  addressComponents?: { longText: string; types: string[] }[];
};

/** Searches Google Places (new API). Without a key it finds nothing and the Curator uses free text. */
export function googlePlaces(key = process.env.GOOGLE_PLACES_API_KEY): VenueSearch {
  return {
    async search(text, city) {
      if (!key || !text.trim()) return [];
      const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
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
      if (!response.ok) {
        console.error("Google Places responded", response.status, await response.text());
        return [];
      }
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
