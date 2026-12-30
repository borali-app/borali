import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { countPageRequests } from "@/use-cases/page-requests";
import { listProducers } from "@/use-cases/producers";
import { currentMember } from "@/lib/session";

export const metadata: Metadata = {
  title: "Produtores culturais",
  robots: { index: false },
};

export default function Producers({ searchParams }: PageProps<"/curadoria/produtores">) {
  return (
    <main>
      <h1>Produtores culturais</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <ProducerList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ProducerList({ searchParams }: Pick<PageProps<"/curadoria/produtores">, "searchParams">) {
  const { supabase, member } = await currentMember();
  const query = await searchParams;
  const city = member.cities.find((c) => c.slug === query.cidade) ?? member.cities[0];
  if (!city) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const [producers, requests] = await Promise.all([
    listProducers({ supabase, city: city.slug }),
    countPageRequests({ supabase }),
  ]);

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {city.name}
      </p>
      <p>
        <Link href={`/curadoria/produtores/pedidos?cidade=${city.slug}`}>
          Pedidos de página ({requests.get(city.slug) ?? 0})
        </Link>
      </p>
      {query.salvo && <p role="status">Produtor cultural salvo.</p>}
      {producers.length === 0 ? (
        <p>Nenhum Produtor cadastrado. Eles entram aqui quando você cadastra um ao criar, revisar ou editar um Evento, ou
          aprova um pedido de página.</p>
      ) : (
        <ul>
          {producers.map((producer) => (
            <li key={producer.id}>
              <Link href={`/curadoria/produtores/${producer.id}`}>{producer.name}</Link>
              {producer.company && ` · ${producer.company}`}
              {producer.verified && " · verificado"}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
