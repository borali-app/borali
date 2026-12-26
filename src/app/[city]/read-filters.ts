import { accessibilityFeatures, ageRatings, venueAccessibilityFeatures } from "@/use-cases/extract-drafts";
import type { AgendaFilters } from "@/use-cases/get-agenda";

export type FilterOptions = { categories: string[]; regions: string[] };
export type SearchParams = Record<string, string | string[] | undefined>;

/** How a list item shows up in the URL: "Zona Leste" → "zona-leste". */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Reads the filters from the URL, ignoring what it does not recognize. */
export function readFilters(params: SearchParams, options: FilterOptions): AgendaFilters {
  const all = (name: string) => [params[name] ?? []].flat();
  const chosen = <T extends string>(name: string, items: readonly T[]) => {
    const slugs = all(name);
    const found = items.filter((item) => slugs.includes(slugify(item)));
    return found.length > 0 ? found : undefined;
  };
  const [day] = all("data");
  const [when] = all("quando");
  const [price] = all("preco");
  const [ageRating] = all("classificacao");

  return {
    when: day && isDay(day) ? day : when === "hoje" ? "today" : when === "fim-de-semana" ? "weekend" : undefined,
    categories: chosen("categoria", options.categories),
    regions: chosen("regiao", options.regions),
    isFree: price === "gratuito" ? true : price === "pago" ? false : undefined,
    ageRating: ageRatings.find((rating) => rating === ageRating?.toUpperCase()),
    kidsArea: all("espaco-kids").includes("sim") || undefined,
    accessibility: chosen("acessibilidade", [...accessibilityFeatures, ...venueAccessibilityFeatures]),
  };
}

function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}
