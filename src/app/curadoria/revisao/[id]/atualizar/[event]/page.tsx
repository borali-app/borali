import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { supabaseImageStore } from "@/adapters/supabase-image-store";
import { getEvent, type EventDetails } from "@/use-cases/get-event";
import { mergeSessions } from "@/use-cases/similar-events";
import { getDraft } from "@/use-cases/review";
import { formatAgeRating, formatDateTime, formatMoney, formatPrice, formatVenue } from "@/lib/format";
import { formatLineup } from "@/lib/lineup";
import { currentMember } from "@/lib/session";
import { serverSupabase } from "@/lib/server-supabase";
import { EventForm, type CurrentEvent } from "../../../../eventos/novo/event-form";
import { approveUpdate } from "../../../actions";
import { OriginalPost } from "../../original-post";

export const metadata: Metadata = {
  title: "Atualizar Evento",
  robots: { index: false },
};

type Props = PageProps<"/curadoria/revisao/[id]/atualizar/[event]">;

export default function UpdateEvent({ params }: Props) {
  return (
    <main>
      <h1>Atualizar Evento</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <UpdateReview params={params} />
      </Suspense>
    </main>
  );
}

async function UpdateReview({ params }: Pick<Props, "params">) {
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
  const event = await getEvent({ supabase, city: city.slug, id: Number(eventId) });
  if (!event) notFound();

  const [formats, categories, regions] = await Promise.all([
    supabase.from("format").select("name").order("name"),
    supabase.from("category").select("name").order("name"),
    supabase.from("region").select("name, city!inner(slug)").eq("city.slug", city.slug).order("name"),
  ]);
  for (const { error } of [formats, categories, regions]) if (error) throw error;
  const { post, ...values } = draft;

  return (
    <>
      <p>
        <Link href={`/curadoria/revisao/${draft.id}`}>Voltar para o Rascunho</Link>
      </p>
      <div className="review">
        <OriginalPost post={post} />
        <section aria-label="Atualização">
          <h2>{event.title}</h2>
          <p>Marque o que muda no Evento. Os campos já vêm com o que diz o Rascunho, e o que não for marcado fica como está.</p>
          <EventForm
            cities={[city]}
            initialCity={city.slug}
            formats={formats.data!.map((format) => format.name)}
            categories={categories.data!.map((category) => category.name)}
            regionsByCity={{ [city.slug]: regions.data!.map((region) => region.name) }}
            initial={{ ...values, sessions: mergeSessions(event.sessions, draft.sessions, event.city.timeZone) }}
            current={describeEvent(event, post.imageUrls.length > 0)}
            action={approveUpdate.bind(null, draft.id, city.slug, event.id)}
            label="Aplicar Atualização"
          />
        </section>
      </div>
    </>
  );
}

function describeEvent(event: EventDetails, hasNewFlyer: boolean): CurrentEvent {
  const { ageRating, kidsArea } = event;
  return {
    status: event.status,
    hasNewFlyer,
    values: {
      title: event.title,
      description: event.description,
      format: event.format,
      categories: event.categories.join(", "),
      venue: [...new Set(event.sessions.map((session) => formatVenue(session.venue)))].join("; "),
      sessions: event.sessions
        .map(({ start, end }) =>
          [start, end].flatMap((instant) => (instant ? formatDateTime(instant, event.city.timeZone) : [])),
        )
        .map((times) => times.join(" até "))
        .join("; "),
      price: formatPrice(event) ?? "",
      coverCharge: event.coverCharge === null ? "" : formatMoney(event.coverCharge),
      ticketUrl: event.ticketUrl ?? "",
      lineup: formatLineup(event.lineup),
      layout: event.layoutImageUrl ? "há uma imagem" : "",
      ageRating: ageRating ? formatAgeRating(ageRating) : "",
      kidsArea: kidsArea === null ? "" : kidsArea ? "Sim" : "Não",
      parking: event.parking?.join(", ") ?? "",
      contact: event.contact ?? "",
      accessibility: event.accessibility?.join(", ") ?? "",
      socials: event.socials?.join(", ") ?? "",
    },
  };
}
