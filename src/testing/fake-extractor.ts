import type { ExtractionInput, DraftExtractor } from "@/use-cases/extract-drafts";

/** Returns the agreed output, as the LLM would, and keeps what it received. */
export function fakeExtractor(output: unknown): DraftExtractor & { inputs: ExtractionInput[] } {
  const inputs: ExtractionInput[] = [];
  return {
    inputs,
    async extract(input) {
      inputs.push(input);
      return output;
    },
  };
}

export function extractedDraft(fields: Record<string, unknown> = {}) {
  return {
    image: 1,
    title: "Forró na Ribeira",
    description: "Trios pé de serra.",
    format: "Show",
    categories: ["Música"],
    venue: "Largo da Rua Chile",
    sessions: [{ start: "2026-12-20T20:00", end: null }],
    ageRating: null,
    kidsArea: null,
    isFree: null,
    priceMin: null,
    priceMax: null,
    coverCharge: null,
    ticketUrl: null,
    lineup: null,
    parking: null,
    contact: null,
    accessibility: null,
    socials: null,
    ...fields,
  };
}
