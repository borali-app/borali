import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProducerForm } from "@/app/producer-form";
import { currentProducers } from "@/lib/session";
import { saveOwnProducer } from "../actions";

export const metadata: Metadata = { title: "Editar página", robots: { index: false } };

export default function EditOwnPage({ params }: PageProps<"/produtor/[id]">) {
  return (
    <main>
      <h1>Editar página</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form params={params} />
      </Suspense>
    </main>
  );
}

async function Form({ params }: Pick<PageProps<"/produtor/[id]">, "params">) {
  const { id } = await params;
  const producer = (await currentProducers()).find((own) => String(own.id) === id);
  if (!producer) notFound();
  return (
    <>
      <p>
        <Link href="/produtor">Suas páginas</Link>
      </p>
      <ProducerForm producer={producer} save={saveOwnProducer.bind(null, producer.id)} />
    </>
  );
}
