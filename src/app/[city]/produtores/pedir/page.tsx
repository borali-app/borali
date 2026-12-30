import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PAGE_REQUEST_ACTION, turnstile } from "@/adapters/turnstile";
import { systemClock } from "@/lib/clock";
import { serverSupabase } from "@/lib/server-supabase";
import { getCity } from "@/use-cases/cities";
import { getProducerPage } from "@/use-cases/producers";
import { RequestForm } from "./request-form";

type Props = PageProps<"/[city]/produtores/pedir">;

export const metadata: Metadata = { title: "Cuidar de uma página de Produtor", robots: { index: false } };

export default function RequestPage({ params, searchParams }: Props) {
  return (
    <main>
      <Suspense fallback={<p>Carregando…</p>}>
        <Request params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Request({ params, searchParams }: Props) {
  await connection();
  const supabase = serverSupabase();
  const city = await getCity({ supabase, slug: (await params).city });
  if (!city) notFound();
  const { pagina: page } = await searchParams;
  const id = typeof page === "string" && /^\d{1,15}$/.test(page) ? Number(page) : null;
  const producer = id === null ? null : await getProducerPage({ supabase, clock: systemClock, city: city.slug, id });
  if (id !== null && !producer) notFound();

  return (
    <>
      <p>
        <Link href={`/${city.slug}`}>Agenda de {city.name}</Link>
      </p>
      <h1>{producer ? `Cuidar da página de ${producer.name}` : "Ter uma página de Produtor cultural"}</h1>
      <p>
        Para quem realiza eventos em {city.name}. Com a página, você corrige os seus dados e envia os seus Eventos. Um
        Curador confere cada pedido antes de liberar o acesso.
      </p>
      {!producer && (
        <p>Seu nome já aparece em algum Evento da agenda? Abra a página do Produtor por lá e faça o pedido por ela.</p>
      )}
      <RequestForm
        city={city.slug}
        producer={producer && { id: producer.id, name: producer.name }}
        siteKey={turnstile()?.siteKey}
        action={PAGE_REQUEST_ACTION}
      />
    </>
  );
}
