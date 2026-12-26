import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listPastEvents } from "@/use-cases/past-events";
import { systemClock } from "@/lib/clock";
import { formatDate, statusLabel } from "@/lib/format";
import { currentMember } from "@/lib/session";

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
  const page = typeof query.pagina === "string" && /^[1-9]\d{0,4}$/.test(query.pagina) ? Number(query.pagina) : 1;
  const { events, hasMore } = await listPastEvents({ supabase, clock: systemClock, city: city.slug, page });
  const pageUrl = (number: number) => `/curadoria/arquivo?cidade=${city.slug}&pagina=${number}`;

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {city.name}
      </p>
      {events.length === 0 ? (
        <p>Nenhum Evento encerrado{page > 1 && " nesta página"}.</p>
      ) : (
        <ul>
          {events.map((event) => (
            <li key={event.id}>
              <Link href={`/${city.slug}/eventos/${event.id}`}>{event.title}</Link> ·{" "}
              {formatDate(event.lastSession, city.timeZone)}
              {event.status !== "confirmed" && ` · ${statusLabel[event.status]}`}
            </li>
          ))}
        </ul>
      )}
      <p>
        {page > 1 && <Link href={pageUrl(page - 1)}>Página anterior</Link>}{" "}
        {hasMore && <Link href={pageUrl(page + 1)}>Próxima página</Link>}
      </p>
    </>
  );
}
