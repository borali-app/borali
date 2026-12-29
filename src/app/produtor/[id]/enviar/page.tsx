import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { serverSupabase } from "@/lib/server-supabase";
import { currentProducers } from "@/lib/session";
import { sendEvent } from "../../actions";
import { SubmissionForm } from "./submission-form";

export const metadata: Metadata = { title: "Enviar Evento", robots: { index: false } };

export default function SendEvent({ params }: PageProps<"/produtor/[id]/enviar">) {
  return (
    <main>
      <h1>Enviar Evento</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form params={params} />
      </Suspense>
    </main>
  );
}

async function Form({ params }: Pick<PageProps<"/produtor/[id]/enviar">, "params">) {
  const { id } = await params;
  const producer = (await currentProducers()).find((own) => String(own.id) === id);
  if (!producer) notFound();
  const supabase = serverSupabase();
  const [city, formats, categories] = await Promise.all([
    supabase.from("city").select("name, time_zone").eq("slug", producer.city).single(),
    supabase.from("format").select("name").order("name"),
    supabase.from("category").select("name").order("name"),
  ]);
  for (const { error } of [city, formats, categories]) if (error) throw error;
  return (
    <>
      <p>
        {producer.name} · {city.data!.name}
      </p>
      <p>
        {producer.verified
          ? "Você é um Produtor verificado: o Evento entra na agenda assim que você enviar. Confira os dados antes."
          : "Um Curador confere os dados antes de o Evento entrar na agenda."}{" "}
        Você acompanha em <Link href="/produtor">Suas páginas</Link>.
      </p>
      <SubmissionForm
        send={sendEvent.bind(null, producer.id)}
        city={{ name: city.data!.name, timeZone: city.data!.time_zone }}
        formats={formats.data!.map(({ name }) => name)}
        categories={categories.data!.map(({ name }) => name)}
        socials={producer.socials}
        publishesDirectly={producer.verified}
      />
    </>
  );
}
