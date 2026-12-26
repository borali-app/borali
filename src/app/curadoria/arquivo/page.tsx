import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listCuratedEvents } from "@/use-cases/curated-events";
import { systemClock } from "@/lib/clock";
import { currentMember } from "@/lib/session";
import { EventList, pageNumber } from "../eventos/event-list";

export const metadata: Metadata = {
  title: "Arquivo",
  robots: { index: false },
};

export default function Archive({ searchParams }: PageProps<"/curadoria/arquivo">) {
  return (
    <main>
      <h1>Arquivo</h1>
      <p>Eventos encerrados. As imagens são apagadas 7 dias depois da última Sessão.</p>
      <Suspense fallback={<p>Carregando…</p>}>
        <PastEvents searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function PastEvents({ searchParams }: Pick<PageProps<"/curadoria/arquivo">, "searchParams">) {
  const { supabase, member } = await currentMember();
  const query = await searchParams;
  const city = member.cities.find((c) => c.slug === query.cidade) ?? member.cities[0];
  if (!city) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const page = pageNumber(query.pagina);
  const { events, hasMore } = await listCuratedEvents({
    supabase,
    clock: systemClock,
    city: city.slug,
    filter: "past",
    page,
  });

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {city.name}
      </p>
      <EventList
        events={events}
        city={city}
        empty="Nenhum Evento encerrado."
        page={page}
        hasMore={hasMore}
        path={`/curadoria/arquivo?cidade=${city.slug}`}
      />
    </>
  );
}
