import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getAgenda } from "@/use-cases/get-agenda";
import { formatDateTime, formatVenue, statusLabel } from "@/lib/format";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";

export async function generateMetadata({ params }: PageProps<"/[city]">): Promise<Metadata> {
  const agenda = await fetchAgenda((await params).city);
  return agenda ? { title: `Agenda cultural de ${agenda.city.name}` } : {};
}

export default function CityAgenda({ params }: PageProps<"/[city]">) {
  return (
    <main>
      <Suspense fallback={<p>Carregando a agenda…</p>}>
        <Agenda params={params} />
      </Suspense>
    </main>
  );
}

async function fetchAgenda(city: string) {
  await connection();
  return getAgenda({ supabase: serverSupabase(), clock: systemClock, city });
}

async function Agenda({ params }: Pick<PageProps<"/[city]">, "params">) {
  const agenda = await fetchAgenda((await params).city);
  if (!agenda) notFound();
  const { city, sessions } = agenda;

  return (
    <>
      <h1>Agenda cultural de {city.name}</h1>
      {sessions.length === 0 ? (
        <p>Nenhum evento por enquanto.</p>
      ) : (
        // Explicit role: Safari drops the list semantics with list-style: none.
        <ol className="agenda" role="list">
          {sessions.map((session) => (
            <li key={`${session.event.id}-${session.start.toISOString()}`}>
              <article>
                <h2>
                  <Link href={`/${city.slug}/eventos/${session.event.id}`}>{session.event.title}</Link>
                </h2>
                <p>
                  <time dateTime={session.start.toISOString()}>
                    {formatDateTime(session.start, city.timeZone)}
                  </time>
                  {" · "}
                  {formatVenue(session.venue)}
                </p>
                <p>
                  {session.event.format} · {session.event.categories.join(", ")} ·{" "}
                  <span className={`status status-${session.event.status}`}>{statusLabel[session.event.status]}</span>
                </p>
              </article>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
