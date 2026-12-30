import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { searchEventsByTitle, suggestDuplicates, type SimilarEvent } from "@/use-cases/similar-events";
import { getDraft, type Draft } from "@/use-cases/review";
import { formatDateTime, statusLabel } from "@/lib/format";
import { listProducers } from "@/use-cases/producers";
import { currentMember } from "@/lib/session";
import { serverSupabase } from "@/lib/server-supabase";
import { EventForm } from "../../eventos/novo/event-form";
import { approve, approveDuplicate, reject } from "../actions";
import { Origin } from "./origin";

export const metadata: Metadata = {
  title: "Revisar Rascunho",
  robots: { index: false },
};

type Props = PageProps<"/curadoria/revisao/[id]">;

export default function ReviewDraft({ params, searchParams }: Props) {
  return (
    <main>
      <h1>Revisar Rascunho</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Review params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Review({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { supabase, member } = await currentMember();
  const draft = await getDraft({
    supabase,
    imageStore: supabaseImageStore(serverSupabase()),
    id: Number(id),
  });
  if (!draft) notFound();
  const city = member.cities.find((c) => c.slug === draft.city);
  if (!city) notFound();

  const { evento: searched, motivo: missingReason } = await searchParams;
  const search = typeof searched === "string" ? searched : "";
  const [suggested, searchResults, zone, formats, categories, regions] = await Promise.all([
    suggestDuplicates({ supabase, draftId: draft.id }),
    searchEventsByTitle({ supabase, city: city.slug, text: search }),
    supabase.from("city").select("time_zone").eq("slug", city.slug).single(),
    supabase.from("format").select("name").order("name"),
    supabase.from("category").select("name").order("name"),
    supabase.from("region").select("name, city!inner(slug)").eq("city.slug", city.slug).order("name"),
  ]);
  for (const { error } of [zone, formats, categories, regions]) if (error) throw error;
  const producers = await listProducers({ supabase, city: city.slug });
  const { origin, ...values } = draft;
  const sentBy = origin.type === "submission" ? [origin.producer] : undefined;

  return (
    <>
      <p>
        <Link href={`/curadoria/revisao?cidade=${city.slug}`}>Voltar para a fila de {city.name}</Link>
      </p>
      <div className="review">
        <Origin origin={origin} />
        <section aria-label="Rascunho">
          <AlreadyPublished
            draft={draft}
            suggested={suggested}
            searchResults={searchResults}
            search={search}
            timeZone={zone.data!.time_zone}
          />
          <EventForm
            cities={[city]}
            initialCity={city.slug}
            formats={formats.data!.map((format) => format.name)}
            categories={categories.data!.map((category) => category.name)}
            regionsByCity={{ [city.slug]: regions.data!.map((region) => region.name) }}
            producers={producers}
            initial={{ ...values, producers: sentBy }}
            action={approve.bind(null, draft.id)}
            label="Aprovar como novo Evento"
          />
          <form action={reject.bind(null, draft.id, city.slug)} className="form">
            {sentBy && (
              <label>
                Motivo da recusa (o Produtor vai ler)
                <textarea name="reason" rows={3} required maxLength={1000} />
              </label>
            )}
            {missingReason && <p role="alert">Escreva o motivo da recusa.</p>}
            <button type="submit" className="plain">
              Rejeitar Rascunho
            </button>
          </form>
        </section>
      </div>
    </>
  );
}

/** The Draft may be about an Event already in the agenda; the Curator is the one who decides. */
function AlreadyPublished({
  draft,
  suggested,
  searchResults,
  search,
  timeZone,
}: {
  draft: Draft;
  suggested: SimilarEvent[];
  searchResults: SimilarEvent[];
  search: string;
  timeZone: string;
}) {
  const list = (events: SimilarEvent[]) => (
    <ul className="similar">
      {events.map((event) => (
        <li key={event.id}>
          <a
            href={event.isPublished ? `/${draft.city}/eventos/${event.id}` : `/curadoria/eventos/${event.id}`}
            target="_blank"
          >
            {event.title}
          </a>
          {event.session && ` · ${formatDateTime(event.session.start, timeZone)} · ${event.session.venue}`}
          {event.status !== "confirmed" && ` · ${statusLabel[event.status]}`}
          {!event.isPublished && " · fora do ar"}{" "}
          <form action={approveDuplicate.bind(null, draft.id, draft.city, event.id)}>
            <button type="submit">É duplicata</button>
          </form>{" "}
          <Link href={`/curadoria/revisao/${draft.id}/atualizar/${event.id}`}>Usar como Atualização</Link>
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="Eventos já publicados">
      <h2>Já está na agenda?</h2>
      {suggested.length > 0 ? list(suggested) : <p>Nenhum Evento parecido no mesmo dia e Local.</p>}
      <form role="search">
        <label>
          Buscar outro Evento pelo nome <input name="evento" type="search" defaultValue={search} />
        </label>{" "}
        <button type="submit">Buscar Evento</button>
      </form>
      {search && (searchResults.length > 0 ? list(searchResults) : <p>Nenhum Evento com “{search}” no título.</p>)}
    </section>
  );
}
