import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listarPosts, listarRevisao } from "@/casos-de-uso/revisao";
import { instanteNoFuso } from "@/lib/fuso";
import { formatarDataHora } from "@/lib/formatar";
import { membroAtual } from "@/lib/sessao";
import { extrairDeNovo } from "../posts/novo/acoes";

export const metadata: Metadata = {
  title: "Revisão",
  robots: { index: false },
};

export default function Revisao({ searchParams }: PageProps<"/curadoria/revisao">) {
  return (
    <main>
      <h1>Revisão</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Fila searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Fila({ searchParams }: Pick<PageProps<"/curadoria/revisao">, "searchParams">) {
  const { supabase, membro } = await membroAtual();
  const parametros = await searchParams;
  const cidade = membro.cidades.find((c) => c.slug === parametros.cidade) ?? membro.cidades[0];
  if (!cidade) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;

  const [fila, posts] = await Promise.all([
    listarRevisao({ supabase, cidade: cidade.slug }),
    listarPosts({ supabase, cidade: cidade.slug }),
  ]);
  const extraidos = Number(parametros.extraidos);

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {cidade.nome} ·{" "}
        <Link href={`/curadoria/posts/novo?cidade=${cidade.slug}`}>Colar link de post</Link>
      </p>
      {parametros.extraidos !== undefined && (
        <p role="status">
          {extraidos === 0
            ? "O post não parece anunciar um Evento e foi descartado."
            : `${extraidos} ${extraidos === 1 ? "Rascunho extraído" : "Rascunhos extraídos"}.`}
        </p>
      )}
      {parametros.falhou && (
        <p role="alert">O post foi registrado, mas a extração falhou. Tente de novo na lista de Posts abaixo.</p>
      )}

      <h2>Rascunhos ({fila.length})</h2>
      {fila.length === 0 ? (
        <p>Nenhum Rascunho para revisar.</p>
      ) : (
        <ul>
          {fila.map((rascunho) => (
            <li key={rascunho.id}>
              <Link href={`/curadoria/revisao/${rascunho.id}`}>{rascunho.titulo || "(sem título)"}</Link>
              {" · "}
              {rascunho.primeiraSessao
                ? formatarDataHora(instanteNoFuso(rascunho.primeiraSessao, cidade.fusoHorario), cidade.fusoHorario)
                : "sem data"}
              {" · "}@{rascunho.perfil}
            </li>
          ))}
        </ul>
      )}

      <h2>Posts recentes</h2>
      {posts.length === 0 ? (
        <p>Nenhum post registrado.</p>
      ) : (
        <ul>
          {posts.map((post) => (
            <li key={post.id}>
              @{post.perfil} · {post.link ? <a href={post.link}>post</a> : "post"} · {post.status}
              {post.status === "pendente" && (
                <form action={extrairDeNovo.bind(null, cidade.slug, post.id)} className="em-linha">
                  <button type="submit">Extrair de novo</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
