import type { BuscaDeLocais, LocalEncontrado } from "@/casos-de-uso/buscar-locais";

type Lugar = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  addressComponents?: { longText: string; types: string[] }[];
};

/** Busca no Google Places (API nova). Sem chave configurada, não encontra nada e o Curador usa texto livre. */
export function googlePlaces(chave = process.env.GOOGLE_PLACES_API_KEY): BuscaDeLocais {
  return {
    async buscar(texto, cidade) {
      if (!chave || !texto.trim()) return [];
      const resposta = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": chave,
          "X-Goog-FieldMask":
            "places.id,places.displayName,places.formattedAddress,places.location,places.addressComponents",
        },
        body: JSON.stringify({
          textQuery: `${texto}, ${cidade.nome}`,
          languageCode: "pt-BR",
          regionCode: "BR",
          pageSize: 8,
        }),
      });
      if (!resposta.ok) {
        console.error("Google Places respondeu", resposta.status, await resposta.text());
        return [];
      }
      const { places = [] } = (await resposta.json()) as { places?: Lugar[] };
      return places.flatMap((lugar): LocalEncontrado[] => {
        const municipio = lugar.addressComponents?.find((parte) =>
          parte.types.includes("administrative_area_level_2"),
        )?.longText;
        if (!lugar.displayName || !lugar.location || !municipio) return [];
        return [
          {
            googlePlaceId: lugar.id,
            nome: lugar.displayName.text,
            endereco: lugar.formattedAddress ?? "",
            municipio,
            latitude: lugar.location.latitude,
            longitude: lugar.location.longitude,
          },
        ];
      });
    },
  };
}
