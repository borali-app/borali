import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { consultarAgenda } from "@/casos-de-uso/consultar-agenda";
import { formatarDataHora, formatarLocal, nomeDoStatus } from "@/lib/formatar";
import { relogioDoSistema } from "@/lib/relogio";
import { supabaseServidor } from "@/lib/supabase-servidor";

export async function generateMetadata({ params }: PageProps<"/[cidade]">): Promise<Metadata> {
  const agenda = await buscarAgenda((await params).cidade);
  return agenda ? { title: `Agenda cultural de ${agenda.cidade.nome}` } : {};
}

export default function AgendaDaCidade({ params }: PageProps<"/[cidade]">) {
  return (
    <main>
      <Suspense fallback={<p>Carregando a agenda…</p>}>
        <Agenda params={params} />
      </Suspense>
    </main>
  );
}

async function buscarAgenda(cidade: string) {
  await connection();
  return consultarAgenda({ supabase: supabaseServidor(), relogio: relogioDoSistema, cidade });
}

async function Agenda({ params }: Pick<PageProps<"/[cidade]">, "params">) {
  const agenda = await buscarAgenda((await params).cidade);
  if (!agenda) notFound();
  const { cidade, sessoes } = agenda;

  return (
    <>
      <h1>Agenda cultural de {cidade.nome}</h1>
      {sessoes.length === 0 ? (
        <p>Nenhum evento por enquanto.</p>
      ) : (
        // role explícito: o Safari tira a semântica de lista com list-style: none.
        <ol className="agenda" role="list">
          {sessoes.map((sessao) => (
            <li key={`${sessao.evento.id}-${sessao.inicio.toISOString()}`}>
              <article>
                <h2>
                  <Link href={`/${cidade.slug}/eventos/${sessao.evento.id}`}>{sessao.evento.titulo}</Link>
                </h2>
                <p>
                  <time dateTime={sessao.inicio.toISOString()}>
                    {formatarDataHora(sessao.inicio, cidade.fusoHorario)}
                  </time>
                  {" · "}
                  {formatarLocal(sessao.local)}
                </p>
                <p>
                  {sessao.evento.formato} · {sessao.evento.categorias.join(", ")} ·{" "}
                  <span className={`status status-${sessao.evento.status}`}>{nomeDoStatus[sessao.evento.status]}</span>
                </p>
              </article>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
