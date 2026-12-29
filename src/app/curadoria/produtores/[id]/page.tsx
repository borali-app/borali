import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getProducer } from "@/use-cases/producers";
import { currentMember } from "@/lib/session";
import { ProducerForm } from "@/app/producer-form";
import { listProducerAccounts } from "@/use-cases/producer-accounts";
import { saveProducer } from "../actions";
import { Accounts } from "./accounts";
import { Verification } from "./verification";

export const metadata: Metadata = {
  title: "Editar Produtor cultural",
  robots: { index: false },
};

export default function EditProducer({ params }: PageProps<"/curadoria/produtores/[id]">) {
  return (
    <main>
      <h1>Editar Produtor cultural</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form params={params} />
      </Suspense>
    </main>
  );
}

async function Form({ params }: Pick<PageProps<"/curadoria/produtores/[id]">, "params">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { supabase } = await currentMember();
  const producer = await getProducer({ supabase, id: Number(id) });
  if (!producer) notFound();
  const emails = await listProducerAccounts({ supabase, producerId: producer.id });

  return (
    <>
      <p>
        <Link href={`/curadoria/produtores?cidade=${producer.city}`}>Voltar para os Produtores</Link>
      </p>
      <ProducerForm producer={producer} save={saveProducer.bind(null, producer.id)} />
      <Accounts producerId={producer.id} emails={emails} />
      <Verification producerId={producer.id} verified={producer.verified} />
    </>
  );
}
