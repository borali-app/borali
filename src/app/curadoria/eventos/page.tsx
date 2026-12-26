import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listCuratedEvents } from "@/use-cases/curated-events";
import { systemClock } from "@/lib/clock";
import { currentMember } from "@/lib/session";
import { EventList, pageNumber } from "./event-list";

export const metadata: Metadata = {
  title: "Editar Eventos",
  robots: { index: false },
};

export default function Events({ searchParams }: PageProps<"/curadoria/eventos">) {
  return (
    <main>
      <h1>Editar Eventos</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <CityEvents searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function CityEvents({ searchParams }: Pick<PageProps<"/curadoria/eventos">, "searchParams">) {
  const { supabase, member } = await currentMember();
  const query = await searchParams;
  const city = member.cities.find((c) => c.slug === query.cidade) ?? member.cities[0];
  if (!city) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const title = typeof query.busca === "string" ? query.busca.trim() : "";
  const page = pageNumber(query.pagina);
  const { events, hasMore } = await listCuratedEvents({
    supabase,
    clock: systemClock,
    city: city.slug,
    filter: title ? { title } : "current",
    page,
  });

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {city.name} ·{" "}
        <Link href={`/curadoria/arquivo?cidade=${city.slug}`}>Eventos encerrados</Link>
      </p>
      <form role="search">
        <input type="hidden" name="cidade" value={city.slug} />
        <label>
          Buscar pelo nome, inclusive encerrados <input name="busca" type="search" defaultValue={title} />
        </label>{" "}
        <button type="submit">Buscar</button>
      </form>
      <EventList
        events={events}
        city={city}
        empty={title ? `Nenhum Evento com “${title}” no título.` : "Nenhum Evento por vir."}
        page={page}
        hasMore={hasMore}
        path={`/curadoria/eventos?${new URLSearchParams({ cidade: city.slug, ...(title && { busca: title }) })}`}
      />
    </>
  );
}
