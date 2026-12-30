import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAgenda, listFilterOptions, type AgendaFilters, type AgendaSession } from "@/use-cases/get-agenda";
import { listPublicCities } from "@/use-cases/cities";
import {
  formatDate,
  formatDay,
  formatDayParts,
  formatLongDay,
  formatPrice,
  formatStart,
  formatTime,
  formatVenue,
  statusLabel,
  TIME_NOT_INFORMED,
} from "@/lib/format";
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

  const path = `/${city.slug}`;

  return (
    <>
      <header className="masthead bleed top on-brand">
        <nav aria-label="Principal">
          <Link href={path} className="logo">
            Borali
          </Link>
          <Link href={`${path}/salvos`}>Salvos</Link>
          {cities.some((other) => other.slug !== city.slug) && <Link href="/?trocar">Trocar de Cidade</Link>}
        </nav>
        <h1>Agenda cultural de {city.name}</h1>
        <p className="call">{today.length > 0 ? "Hoje tem" : upcoming.length > 0 ? "Vem aí" : "Nada ainda"}</p>
        <p>{capitalize(formatLongDay(systemClock.now(), city.timeZone))}</p>
        <QuickFilters path={path} filters={filters} />
      </header>
      <PushSync city={city.slug} />
      <KeepAgenda city={city.slug} />
      {today.length > 0 && (
        <section aria-labelledby="today">
          <h2 id="today" className="visually-hidden">
            Eventos de hoje
          </h2>
          <ol className="agenda strips" role="list">
            {today.map((session) => (
              <li key={sessionKey(session)} className="bleed">
                <Session session={session} city={city} />
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="inset">
        {/* The key resets the fields when the URL changes, such as on "Limpar filtros" or going back. */}
        <AgendaFiltersForm key={JSON.stringify(filters)} path={path} filters={filters} options={options} />
        {sessions.length === 0 && (
          <p>{filtered ? "Nenhum evento com esses filtros." : "Nenhum evento por enquanto."}</p>
        )}
        {upcoming.length > 0 && (
          <section aria-labelledby="upcoming">
            <h2 id="upcoming">Próximos eventos</h2>
            {/* Explicit role: Safari drops the list semantics with list-style: none. */}
            <ol className="agenda dates" role="list">
              {upcoming.map((session) => (
                <li key={sessionKey(session)}>
                  <Session session={session} city={city} />
                </li>
              ))}
            </ol>
          </section>
        )}
        <p>
          Realiza eventos em {city.name}? <Link href={`${path}/produtores/pedir`}>Peça uma página de Produtor cultural</Link>
        </p>
      </div>
    </>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const sessionKey = (session: AgendaSession) => `${session.event.id}-${session.start.toISOString()}`;

/** The most used filters, one at a time; the form combines them. */
function QuickFilters({ path, filters }: { path: string; filters: AgendaFilters }) {
  const active = JSON.stringify(filters);
  const options: { label: string; query: string; filters: AgendaFilters }[] = [
    { label: "Tudo", query: "", filters: {} },
    { label: "Hoje", query: "?quando=hoje", filters: { when: "today" } },
    { label: "Fim de semana", query: "?quando=fim-de-semana", filters: { when: "weekend" } },
    { label: "Gratuito", query: "?preco=gratuito", filters: { isFree: true } },
  ];
  return (
    <ul className="chips" role="list" aria-label="Filtros rápidos">
      {options.map(({ label, query, filters }) => (
        <li key={label}>
          <Link href={path + query} prefetch={false} aria-current={JSON.stringify(filters) === active ? "true" : undefined}>
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Session({ session, city }: { session: AgendaSession; city: { slug: string; timeZone: string } }) {
  const { event, start, end, allDay } = session;
  const zone = city.timeZone;
  const price = formatPrice(event);
  // An exhibition that opened days ago: its opening time says nothing about today.
  const isOngoing = session.isToday && formatDate(start, zone) !== formatDate(systemClock.now(), zone);
  const time = !allDay ? formatTime(start, zone) : end ? `até ${formatDay(end, zone)}` : TIME_NOT_INFORMED;
  const { day, rest } = formatDayParts(start, zone);
  return (
    <article>
      <time dateTime={start.toISOString()} className="when">
        <span className="visually-hidden">{formatStart(start, zone)}</span>
        <span aria-hidden="true">
          {isOngoing || (session.isToday && allDay) ? (
            <span className="words">{isOngoing || end ? "Em cartaz" : "Hoje"}</span>
          ) : session.isToday ? (
            <span className="big">{formatTime(start, zone)}</span>
          ) : (
            <>
              <span className="big">{day}</span>
              {rest}
            </>
          )}
        </span>
      </time>
      <div>
        <h3>
          <Link href={`/${city.slug}/eventos/${event.id}`}>{event.title}</Link>
        </h3>
        <p>
          {isOngoing && `Desde ${formatDate(start, zone)} · `}
          {(!session.isToday || allDay) && `${time} · `}
          {formatVenue(session.venue)}
        </p>
        <p className="facts">
          {event.status !== "confirmed" && (
            <>
              <span className={`status status-${event.status}`}>{statusLabel[event.status]}</span>
              {" · "}
            </>
          )}
          {[price, event.format, event.categories.join(", ")].filter(Boolean).join(" · ")}
        </p>
      </div>
    </article>
  );
}
