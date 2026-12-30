import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { getCuratedEvent } from "@/use-cases/get-event";
import { mergeSessions } from "@/use-cases/similar-events";
import { getDraft, type Draft } from "@/use-cases/review";
import { listProducers } from "@/use-cases/producers";
import { currentMember } from "@/lib/session";
import { serverSupabase } from "@/lib/server-supabase";
import { describeEvent, editableValues } from "../../../../eventos/describe-event";
import { EventForm, type InitialValues } from "../../../../eventos/novo/event-form";
import { approveUpdate } from "../../../actions";
import { Origin } from "../../origin";
import { RejectForm } from "../../reject-form";

export const metadata: Metadata = {
  title: "Atualizar Evento",
  robots: { index: false },
};

type Props = PageProps<"/curadoria/revisao/[id]/atualizar/[event]">;

export default function UpdateEvent({ params, searchParams }: Props) {
  return (
    <main>
      <h1>Atualizar Evento</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <UpdateReview params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function UpdateReview({ params, searchParams }: Props) {
  const { id, event: eventId } = await params;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(eventId)) notFound();
  const { supabase, member } = await currentMember();
  const draft = await getDraft({
    supabase,
    imageStore: supabaseImageStore(serverSupabase()),
    id: Number(id),
  });
  const city = member.cities.find((c) => c.slug === draft?.city);
  if (!draft || !city) notFound();
  const event = await getCuratedEvent({ supabase, id: Number(eventId) });
  if (event?.city.slug !== city.slug) notFound();
  const change = draft.origin.type === "submission" ? draft.origin.change : null;
  if (change && change.eventId !== event.id) notFound();
  const { motivo: missingReason } = await searchParams;

  const [formats, categories, regions] = await Promise.all([
    supabase.from("format").select("name").order("name"),
    supabase.from("category").select("name").order("name"),
    supabase.from("region").select("name, city!inner(slug)").eq("city.slug", city.slug).order("name"),
  ]);
  for (const { error } of [formats, categories, regions]) if (error) throw error;
  const producers = await listProducers({ supabase, city: city.slug });
  const { origin, ...values } = draft;

  return (
    <>
      <p>
        {change ? (
          <Link href={`/curadoria/revisao?cidade=${city.slug}`}>Voltar para a fila de {city.name}</Link>
        ) : (
          <Link href={`/curadoria/revisao/${draft.id}`}>Voltar para o Rascunho</Link>
        )}
      </p>
      <div className="review">
        <Origin origin={origin} />
        <section aria-label="Atualização">
          <h2>{event.title}</h2>
          <p>
            {change
              ? "O que o Produtor pediu já vem marcado. Compare com o que está no ar, corrija se precisar e desmarque o que não aceitar."
              : "Marque o que muda no Evento. Os campos já vêm com o que diz o Rascunho, e o que não for marcado fica como está."}
          </p>
          <EventForm
            cities={[city]}
            initialCity={city.slug}
            formats={formats.data!.map((format) => format.name)}
            categories={categories.data!.map((category) => category.name)}
            regionsByCity={{ [city.slug]: regions.data!.map((region) => region.name) }}
            producers={producers}
            initial={
              change
                ? { ...editableValues(event), ...requestedValues(draft, change.fields) }
                : {
                    ...values,
                    producers: event.producers,
                    sessions: mergeSessions(event.sessions, draft.sessions, event.city.timeZone),
                  }
            }
            current={{
              ...describeEvent(event, origin.imageUrls.length > 0 ? "draft" : null),
              requested: change ?? undefined,
            }}
            action={approveUpdate.bind(null, draft.id, city.slug, event.id)}
            label="Aplicar Atualização"
          />
          {change && <RejectForm draft={draft} missingReason={Boolean(missingReason)} />}
        </section>
      </div>
    </>
  );
}

/** Only what the Producer asked for: the rest of the Draft is empty. */
function requestedValues(draft: Draft, fields: string[]): Partial<InitialValues> {
  const keys = fields.flatMap((field) => (field === "price" ? ["isFree", "priceMin", "priceMax"] : [field]));
  return Object.fromEntries(Object.entries(draft).filter(([key]) => keys.includes(key)));
}
