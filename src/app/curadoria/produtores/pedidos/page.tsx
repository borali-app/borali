import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Social } from "@/app/[city]/social";
import { formatDate } from "@/lib/format";
import { currentMember } from "@/lib/session";
import { getCity } from "@/use-cases/cities";
import { listPageRequests, type PageRequest } from "@/use-cases/page-requests";
import { listProducers } from "@/use-cases/producers";
import { Decision, Result } from "./decision";

export const metadata: Metadata = { title: "Pedidos de página", robots: { index: false } };

export default function PageRequests({ searchParams }: PageProps<"/curadoria/produtores/pedidos">) {
  return (
    <main>
      <h1>Pedidos de página</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Requests searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Requests({ searchParams }: Pick<PageProps<"/curadoria/produtores/pedidos">, "searchParams">) {
  const { supabase, member } = await currentMember();
  const query = await searchParams;
  const own = member.cities.find((c) => c.slug === query.cidade) ?? member.cities[0];
  const city = own && (await getCity({ supabase, slug: own.slug }));
  if (!city) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const [requests, producers] = await Promise.all([
    listPageRequests({ supabase, city: city.slug }),
    listProducers({ supabase, city: city.slug }),
  ]);
  const pages = producers.map(({ id, name, verified }) => ({ id, name, verified }));
  const pending = requests.filter(({ isDeclined }) => !isDeclined);
  const declined = requests.filter(({ isDeclined }) => isDeclined);
  const list = (items: PageRequest[]) => (
    <ul>
      {items.map((request) => (
        <li key={request.id}>
          <h3>{request.producer?.name ?? request.producerName}</h3>
          <p>
            {request.producer ? (
              <Link href={`/curadoria/produtores/${request.producer.id}`}>Página que já existe</Link>
            ) : (
              "Página nova"
            )}{" "}
            · pedido em {formatDate(request.requestedAt, city.timeZone)}
          </p>
          <p>
            {request.personName} · {request.email} · <Social text={request.social} />
          </p>
          <Decision
            id={request.id}
            email={request.email}
            producerName={request.producerName}
            producer={request.producer}
            pages={pages}
            isDeclined={request.isDeclined}
          />
        </li>
      ))}
    </ul>
  );

  return (
    <Result>
      <p>
        <Link href={`/curadoria/produtores?cidade=${city.slug}`}>Produtores</Link> · {city.name}
      </p>
      <p>
        Qualquer pessoa pode pedir. Antes de aprovar, confirme pela rede social que ela é mesmo do Produtor: quem entra
        muda os dados da página e envia Eventos em nome dele.
      </p>
      {pending.length === 0 ? <p>Nenhum pedido esperando.</p> : list(pending)}
      {declined.length > 0 && (
        <section aria-labelledby="declined">
          <h2 id="declined">Recusados</h2>
          <p>São apagados 30 dias depois da recusa. Até lá, dá para mudar de ideia.</p>
          {list(declined)}
        </section>
      )}
    </Result>
  );
}
