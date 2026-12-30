import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { getProducerPage, type ProducerEvent, type ProducerPage } from "@/use-cases/producers";
import { formatDate, formatDateTime, statusLabel } from "@/lib/format";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { Social } from "../../social";

type Props = PageProps<"/[city]/produtores/[id]">;

const fetchProducer = cache(async (city: string, id: string, pastPage: number) => {
  await connection();
  if (!/^\d+$/.test(id)) return null;
  return getProducerPage({ supabase: serverSupabase(), clock: systemClock, city, id: Number(id), pastPage });
});

const pageNumber = (param: string | string[] | undefined): number =>
  typeof param === "string" && /^[1-9]\d{0,4}$/.test(param) ? Number(param) : 1;

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { city, id } = await params;
  const producer = await fetchProducer(city, id, pageNumber((await searchParams).encerrados));
  if (!producer) return {};
  const description = `Eventos de ${producer.name} em ${producer.city.name}.`;
  return { title: producer.name, description, openGraph: { type: "website", title: producer.name, description } };
}

export default function Producer({ params, searchParams }: Props) {
  return (
    <main>
      <Suspense fallback={<p>Carregando…</p>}>
        <Details params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Details({ params, searchParams }: Props) {
  const { city, id } = await params;
  const page = pageNumber((await searchParams).encerrados);
  const producer = await fetchProducer(city, id, page);
  if (!producer) notFound();
  const path = `/${producer.city.slug}/produtores/${producer.id}`;

  return (
    <article>
      <p>
        <Link href={`/${producer.city.slug}`}>Agenda de {producer.city.name}</Link>
      </p>
      <h1>{producer.name}</h1>
      {producer.company && <p>Produtora: {producer.company}</p>}
      {producer.socials && (
        <p>
          Redes:{" "}
          {producer.socials.map((social, index) => (
            <span key={social + index}>
              {index > 0 && ", "}
              <Social text={social} />
            </span>
          ))}
        </p>
      )}
      <section aria-labelledby="upcoming">
        <h2 id="upcoming">Próximos eventos</h2>
        {producer.upcoming.length > 0 ? (
          <EventList events={producer.upcoming} city={producer.city} withTime />
        ) : (
          <p>Nenhum evento por enquanto.</p>
        )}
      </section>
      {(producer.past.length > 0 || page > 1) && (
        <section aria-labelledby="past">
          <h2 id="past">Eventos encerrados</h2>
          <EventList events={producer.past} city={producer.city} />
          <p>
            {page > 1 && <Link href={`${path}?encerrados=${page - 1}`}>Mais recentes</Link>}{" "}
            {producer.hasMorePast && <Link href={`${path}?encerrados=${page + 1}`}>Mais antigos</Link>}
          </p>
        </section>
      )}
      <p>
        É você quem realiza estes Eventos?{" "}
        <Link href={`/${producer.city.slug}/produtores/pedir?pagina=${producer.id}`}>Peça para cuidar desta página</Link>
      </p>
    </article>
  );
}

function EventList({
  events,
  city,
  withTime = false,
}: {
  events: ProducerEvent[];
  city: ProducerPage["city"];
  withTime?: boolean;
}) {
  return (
    <ul>
      {events.map((event) => (
        <li key={event.id}>
          <Link href={`/${city.slug}/eventos/${event.id}`}>{event.title}</Link> ·{" "}
          <time dateTime={event.session.toISOString()}>
            {(withTime ? formatDateTime : formatDate)(event.session, city.timeZone)}
          </time>
          {event.isPaused && " · Programação pausada"}
          {event.status !== "confirmed" && (
            <>
              {" · "}
              <span className={`status status-${event.status}`}>{statusLabel[event.status]}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
