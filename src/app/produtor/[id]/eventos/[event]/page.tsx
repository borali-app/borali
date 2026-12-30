import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { describeEvent, editableValues } from "@/app/curadoria/eventos/describe-event";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { currentProducers, userSupabase } from "@/lib/session";
import { getOwnEvent } from "@/use-cases/event-change-requests";
import { sendChange } from "../../../actions";
import { ChangeForm } from "./change-form";

export const metadata: Metadata = { title: "Mudar Evento", robots: { index: false } };

type Props = PageProps<"/produtor/[id]/eventos/[event]">;

export default function ChangeEvent({ params }: Props) {
  return (
    <main>
      <h1>Mudar Evento</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form params={params} />
      </Suspense>
    </main>
  );
}

async function Form({ params }: Pick<Props, "params">) {
  const { id, event: eventId } = await params;
  const producer = (await currentProducers()).find((own) => String(own.id) === id);
  if (!producer || !/^\d+$/.test(eventId)) notFound();
  const admin = serverSupabase();
  const [event, formats, categories] = await Promise.all([
    getOwnEvent({
      supabase: await userSupabase(),
      admin,
      clock: systemClock,
      producerId: producer.id,
      id: Number(eventId),
    }),
    admin.from("format").select("name").order("name"),
    admin.from("category").select("name").order("name"),
  ]);
  for (const { error } of [formats, categories]) if (error) throw error;
  if (!event) notFound();
  return (
    <>
      <p>
        <Link href="/produtor">Suas páginas</Link>
      </p>
      <h2>{event.title}</h2>
      <p>
        Marque só o que muda.{" "}
        {producer.verified
          ? "Você é um Produtor verificado: as mudanças entram no ar assim que você enviar."
          : "Um Curador confere as mudanças antes de elas entrarem no ar."}{" "}
        Quem salvou o Evento é avisado de mudança de Status, data, horário ou Local.
      </p>
      <ChangeForm
        send={sendChange.bind(null, producer.id, event.id)}
        cityName={event.city.name}
        formats={formats.data!.map(({ name }) => name)}
        categories={categories.data!.map(({ name }) => name)}
        initial={editableValues(event)}
        current={describeEvent(event, "replace")}
        takesEffectAtOnce={producer.verified}
      />
    </>
  );
}
