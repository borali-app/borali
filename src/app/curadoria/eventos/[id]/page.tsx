import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getCuratedEvent } from "@/use-cases/get-event";
import { listProducers } from "@/use-cases/producers";
import { currentMember } from "@/lib/session";
import { wallTimeInZone } from "@/lib/time-zone";
import { changePublication, saveEvent } from "../actions";
import { describeEvent } from "../describe-event";
import { EventForm } from "../novo/event-form";
import { RecurrenceSection } from "./recurrence-section";

export const metadata: Metadata = {
  title: "Editar Evento",
  robots: { index: false },
};

type Props = PageProps<"/curadoria/eventos/[id]">;

export default function EditEvent({ params, searchParams }: Props) {
  return (
    <main>
      <h1>Editar Evento</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Edit params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Edit({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { supabase, member } = await currentMember();
  const event = await getCuratedEvent({ supabase, id: Number(id) });
  const city = member.cities.find((c) => c.slug === event?.city.slug);
  if (!event || !city) notFound();

  const [formats, categories, regions, query] = await Promise.all([
    supabase.from("format").select("name").order("name"),
    supabase.from("category").select("name").order("name"),
    supabase.from("region").select("name, city!inner(slug)").eq("city.slug", city.slug).order("name"),
    searchParams,
  ]);
  for (const { error } of [formats, categories, regions]) if (error) throw error;
  const producers = await listProducers({ supabase, city: city.slug });
  const wallTime = (instant: Date) => wallTimeInZone(instant, event.city.timeZone);

  const lastSession = event.sessions.at(-1);

  return (
    <>
      <p>
        <Link href={`/curadoria/eventos?cidade=${city.slug}`}>Voltar para os Eventos de {city.name}</Link>
      </p>
      <h2>{event.title}</h2>
      {query.salvo && <p role="status">Evento salvo.</p>}
      <section aria-label="Publicação">
        {event.isPublished ? (
          <p>
            No ar: <Link href={`/${city.slug}/eventos/${event.id}`}>ver página</Link>
          </p>
        ) : (
          <p>
            <strong className="status status-cancelled">Fora do ar</strong>. O público não vê este Evento.
          </p>
        )}
        <form action={changePublication.bind(null, event.id, !event.isPublished)}>
          <button type="submit">{event.isPublished ? "Retirar do ar" : "Colocar de volta no ar"}</button>
        </form>
      </section>
      <RecurrenceSection
        key={JSON.stringify([event.recurrence, event.sessions])}
        id={event.id}
        recurrence={event.recurrence}
        lastSession={
          lastSession
            ? { start: wallTime(lastSession.start), end: lastSession.end && wallTime(lastSession.end) }
            : null
        }
      />
      <h2>Dados do Evento</h2>
      <p>Marque o que muda. O que não for marcado fica como está.</p>
      <EventForm
        // Starts over after saving, with the new values and nothing checked.
        key={JSON.stringify(event)}
        cities={[city]}
        initialCity={city.slug}
        formats={formats.data!.map((format) => format.name)}
        categories={categories.data!.map((category) => category.name)}
        regionsByCity={{ [city.slug]: regions.data!.map((region) => region.name) }}
        producers={producers}
        initial={{
          ...event,
          // The Venue is searched for again; starting from its name would turn it into free text.
          venue: null,
          sessions: event.sessions.map(({ start, end }) => ({ start: wallTime(start), end: end && wallTime(end) })),
        }}
        current={describeEvent(event, "upload")}
        action={saveEvent.bind(null, event.id)}
        label="Salvar mudanças"
      />
    </>
  );
}
