import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAgenda, listFilterOptions, type AgendaFilters, type AgendaSession } from "@/use-cases/get-agenda";
import { listPublicCities } from "@/use-cases/cities";
import { formatDateTime, formatVenue, statusLabel } from "@/lib/format";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { AgendaFiltersForm } from "./agenda-filters";
import { KeepAgenda } from "./keep-agenda";
import { PushSync } from "./push-sync";
import { readFilters } from "./read-filters";

export async function generateMetadata({ params }: PageProps<"/[city]">): Promise<Metadata> {
  const agenda = await fetchAgenda((await params).city);
  return agenda ? { title: `Agenda cultural de ${agenda.city.name}` } : {};
}

export default function CityAgenda({ params, searchParams }: PageProps<"/[city]">) {
  return (
    <main>
      <Suspense fallback={<p>Carregando a agenda…</p>}>
        <Agenda params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function fetchAgenda(city: string, filters?: AgendaFilters) {
  await connection();
  return getAgenda({ supabase: serverSupabase(), clock: systemClock, city, filters });
}

async function Agenda({ params, searchParams }: PageProps<"/[city]">) {
  const [{ city: slug }, query] = await Promise.all([params, searchParams]);
  const options = await listFilterOptions({ supabase: serverSupabase(), city: slug });
  const filters = readFilters(query, options);
  const [agenda, cities] = await Promise.all([
    fetchAgenda(slug, filters),
    listPublicCities({ supabase: serverSupabase() }),
  ]);
  if (!agenda) notFound();
  const { city, sessions } = agenda;
  const today = sessions.filter((session) => session.isToday);
  const upcoming = sessions.filter((session) => !session.isToday);
  const filtered = Object.values(filters).some((value) => value !== undefined);

  return (
    <>
      <h1>Agenda cultural de {city.name}</h1>
      <p>
        <Link href={`/${city.slug}/salvos`}>Salvos</Link>
        {cities.some((other) => other.slug !== city.slug) && (
          <>
            {" · "}
            <Link href="/?trocar">Trocar de Cidade</Link>
          </>
        )}
      </p>
      <PushSync city={city.slug} />
      <KeepAgenda city={city.slug} />
      {/* The key resets the fields when the URL changes, such as on "Limpar filtros" or going back. */}
      <AgendaFiltersForm key={JSON.stringify(filters)} path={`/${city.slug}`} filters={filters} options={options} />
      {sessions.length === 0 && (
        <p>{filtered ? "Nenhum evento com esses filtros." : "Nenhum evento por enquanto."}</p>
      )}
      {today.length > 0 && (
        <section className="highlight" aria-labelledby="today">
          <h2 id="today">Eventos de hoje</h2>
          <SessionList sessions={today} city={city} />
        </section>
      )}
      {upcoming.length > 0 && (
        <section aria-labelledby="upcoming">
          <h2 id="upcoming">Próximos eventos</h2>
          <SessionList sessions={upcoming} city={city} />
        </section>
      )}
    </>
  );
}

function SessionList({ sessions, city }: { sessions: AgendaSession[]; city: { slug: string; timeZone: string } }) {
  return (
    // Explicit role: Safari drops the list semantics with list-style: none.
    <ol className="agenda" role="list">
      {sessions.map((session) => (
        <li key={`${session.event.id}-${session.start.toISOString()}`}>
          <article>
            <h3>
              <Link href={`/${city.slug}/eventos/${session.event.id}`}>{session.event.title}</Link>
            </h3>
            <p>
              <time dateTime={session.start.toISOString()}>{formatDateTime(session.start, city.timeZone)}</time>
              {" · "}
              {formatVenue(session.venue)}
            </p>
            <p>
              {session.event.format} · {session.event.categories.join(", ")} ·{" "}
              {session.event.isFree && "Gratuito · "}
              <span className={`status status-${session.event.status}`}>{statusLabel[session.event.status]}</span>
            </p>
          </article>
        </li>
      ))}
    </ol>
  );
}
