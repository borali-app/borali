import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { signOut } from "@/app/entrar/actions";
import { currentProducers } from "@/lib/session";

export const metadata: Metadata = { title: "Suas páginas", robots: { index: false } };

export default function OwnPages({ searchParams }: PageProps<"/produtor">) {
  return (
    <main>
      <h1>Suas páginas de Produtor cultural</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <PageList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function PageList({ searchParams }: Pick<PageProps<"/produtor">, "searchParams">) {
  const producers = await currentProducers();
  const { salvo: saved } = await searchParams;
  return (
    <>
      {saved && <p role="status">Página salva.</p>}
      <ul>
        {producers.map((producer) => (
          <li key={producer.id}>
            {producer.name}: <Link href={`/produtor/${producer.id}`}>editar</Link> ·{" "}
            <Link href={`/${producer.city}/produtores/${producer.id}`}>ver página</Link>
          </li>
        ))}
      </ul>
      <p>A página fica visível para o público quando tem ao menos um Evento na agenda.</p>
      <form action={signOut}>
        <button type="submit">Sair</button>
      </form>
    </>
  );
}
