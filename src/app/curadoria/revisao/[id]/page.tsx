import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { armazemSupabase } from "@/adaptadores/armazem-supabase";
import { consultarRascunho } from "@/casos-de-uso/revisao";
import { membroAtual } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { FormularioDeEvento } from "../../eventos/novo/formulario-de-evento";
import { aprovar, rejeitar } from "../acoes";

export const metadata: Metadata = {
  title: "Revisar Rascunho",
  robots: { index: false },
};

type Props = PageProps<"/curadoria/revisao/[id]">;

export default function RevisarRascunho({ params }: Props) {
  return (
    <main>
      <h1>Revisar Rascunho</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Revisao params={params} />
      </Suspense>
    </main>
  );
}

async function Revisao({ params }: Pick<Props, "params">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { supabase, membro } = await membroAtual();
  const rascunho = await consultarRascunho({
    supabase,
    armazem: armazemSupabase(supabaseServidor()),
    id: Number(id),
  });
  if (!rascunho) notFound();
  const cidade = membro.cidades.find((c) => c.slug === rascunho.cidade);
  if (!cidade) notFound();

  const [formatos, categorias, regioes] = await Promise.all([
    supabase.from("formato").select("nome").order("nome"),
    supabase.from("categoria").select("nome").order("nome"),
    supabase.from("regiao").select("nome, cidade!inner(slug)").eq("cidade.slug", cidade.slug).order("nome"),
  ]);
  for (const { error } of [formatos, categorias, regioes]) if (error) throw error;
  const { post, ...valores } = rascunho;

  return (
    <>
      <p>
        <Link href={`/curadoria/revisao?cidade=${cidade.slug}`}>Voltar para a fila de {cidade.nome}</Link>
      </p>
      <div className="revisao">
        <section aria-label="Post original">
          <p>
            @{post.perfil}
            {post.link && (
              <>
                {" · "}
                <a href={post.link}>ver post no Instagram</a>
              </>
            )}
          </p>
          {post.imagemUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- URL assinada e temporária do storage privado
            <img src={post.imagemUrl} alt="Flyer do post" className="flyer" />
          )}
          <p className="descricao">{post.legenda || "(sem legenda)"}</p>
        </section>
        <section aria-label="Rascunho">
          <FormularioDeEvento
            cidades={[cidade]}
            cidadeInicial={cidade.slug}
            formatos={formatos.data!.map((formato) => formato.nome)}
            categorias={categorias.data!.map((categoria) => categoria.nome)}
            regioesPorCidade={{ [cidade.slug]: regioes.data!.map((regiao) => regiao.nome) }}
            inicial={valores}
            acao={aprovar.bind(null, rascunho.id)}
            rotulo="Aprovar como novo Evento"
          />
          <form action={rejeitar.bind(null, rascunho.id, cidade.slug)}>
            <button type="submit">Rejeitar Rascunho</button>
          </form>
        </section>
      </div>
    </>
  );
}
