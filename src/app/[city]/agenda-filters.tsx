"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { accessibilityFeatures, ageRatings, venueAccessibilityFeatures } from "@/use-cases/extract-drafts";
import type { AgendaFilters } from "@/use-cases/get-agenda";
import { slugify } from "@/lib/slug";
import type { FilterOptions } from "./read-filters";

/** A GET form: works without JavaScript, which only keeps empty fields out of the URL. */
export function AgendaFiltersForm({
  path,
  filters,
  options,
}: {
  path: string;
  filters: AgendaFilters;
  options: FilterOptions;
}) {
  const router = useRouter();
  const [filtering, startTransition] = useTransition();
  const active = Object.values(filters).filter((value) => value !== undefined).length;
  const { when } = filters;
  const isDay = when !== undefined && when !== "today" && when !== "weekend";

  return (
    <>
      {/* Closed even with filters on: open, it pushes the results off a phone screen. */}
      <details className="filters">
        <summary>Filtrar{active > 0 && ` (${active})`}</summary>
        <form
          className="form"
          action={path}
          onSubmit={(event) => {
            event.preventDefault();
            const params = new URLSearchParams();
            for (const [name, value] of new FormData(event.currentTarget)) if (value) params.append(name, String(value));
            startTransition(() => router.push(params.size > 0 ? `${path}?${params}` : path));
          }}
        >
          <label>
            Quando
            <select name="quando" defaultValue={when === "today" ? "hoje" : when === "weekend" ? "fim-de-semana" : ""}>
              <option value="">Qualquer data</option>
              <option value="hoje">Hoje</option>
              <option value="fim-de-semana">Fim de semana (sexta a domingo)</option>
            </select>
          </label>
          <label>
            Ou num dia específico
            <input name="data" type="date" defaultValue={isDay ? when : ""} />
          </label>
          <label>
            Preço do ingresso
            <select name="preco" defaultValue={filters.isFree === undefined ? "" : filters.isFree ? "gratuito" : "pago"}>
              <option value="">Todos</option>
              <option value="gratuito">Gratuito</option>
              <option value="pago">Pago</option>
            </select>
          </label>
          <label>
            Classificação indicativa
            <select name="classificacao" defaultValue={filters.ageRating ?? ""}>
              <option value="">Todas</option>
              {ageRatings.map((rating) => (
                <option key={rating} value={rating}>
                  {rating === "L" ? "Livre" : `Até ${rating} anos`}
                </option>
              ))}
            </select>
          </label>
          <label className="option">
            <input type="checkbox" name="espaco-kids" value="sim" defaultChecked={filters.kidsArea} /> Com espaço kids
          </label>
          <Choices legend="Categorias" name="categoria" items={options.categories} chosen={filters.categories} />
          {options.regions.length > 0 && (
            <Choices legend="Região" name="regiao" items={options.regions} chosen={filters.regions} />
          )}
          <Choices
            legend="Acessibilidade"
            name="acessibilidade"
            items={[...accessibilityFeatures, ...venueAccessibilityFeatures]}
            chosen={filters.accessibility}
          />
          <button type="submit" disabled={filtering}>
            {filtering ? "Filtrando…" : "Aplicar filtros"}
          </button>
        </form>
      </details>
      {active > 0 && <Link href={path}>Limpar filtros</Link>}
    </>
  );
}

function Choices({ legend, name, items, chosen }: { legend: string; name: string; items: string[]; chosen?: string[] }) {
  return (
    <fieldset className="choices">
      <legend>{legend}</legend>
      {items.map((item) => (
        <label key={item} className="option">
          <input type="checkbox" name={name} value={slugify(item)} defaultChecked={chosen?.includes(item)} /> {item}
        </label>
      ))}
    </fieldset>
  );
}
