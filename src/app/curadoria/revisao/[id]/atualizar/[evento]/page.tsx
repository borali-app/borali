import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { armazemSupabase } from "@/adaptadores/armazem-supabase";
import { consultarEvento, type Evento } from "@/casos-de-uso/consultar-evento";
import { juntarSessoes } from "@/casos-de-uso/eventos-parecidos";
import { consultarRascunho } from "@/casos-de-uso/revisao";
import { formatarDataHora, formatarLocal } from "@/lib/formatar";
import { membroAtual } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { FormularioDeEvento, type EventoAtual } from "../../../../eventos/novo/formulario-de-evento";
import { aprovarAtualizacao } from "../../../acoes";
import { PostOriginal } from "../../post-original";

export const metadata: Metadata = {
  title: "Atualizar Evento",
  robots: { index: false },
};

type Props = PageProps<"/curadoria/revisao/[id]/atualizar/[evento]">;

export default function AtualizarEvento({ params }: Props) {
  return (
    <main>
      <h1>Atualizar Evento</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Atualizacao params={params} />
      </Suspense>
    </main>
  );
}

async function Atualizacao({ params }: Pick<Props, "params">) {
  const { id, evento: eventoId } = await params;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(eventoId)) notFound();
  const { supabase, membro } = await membroAtual();
  const rascunho = await consultarRascunho({
    supabase,
    armazem: armazemSupabase(supabaseServidor()),
    id: Number(id),
  });
  const cidade = membro.cidades.find((c) => c.slug === rascunho?.cidade);
  if (!rascunho || !cidade) notFound();
  const evento = await consultarEvento({ supabase, cidade: cidade.slug, id: Number(eventoId) });
  if (!evento) notFound();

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
        <Link href={`/curadoria/revisao/${rascunho.id}`}>Voltar para o Rascunho</Link>
      </p>
      <div className="revisao">
        <PostOriginal post={post} />
        <section aria-label="Atualização">
          <h2>{evento.titulo}</h2>
          <p>Marque o que muda no Evento. Os campos já vêm com o que diz o Rascunho, e o que não for marcado fica como está.</p>
          <FormularioDeEvento
            cidades={[cidade]}
            cidadeInicial={cidade.slug}
            formatos={formatos.data!.map((formato) => formato.nome)}
            categorias={categorias.data!.map((categoria) => categoria.nome)}
            regioesPorCidade={{ [cidade.slug]: regioes.data!.map((regiao) => regiao.nome) }}
            inicial={{ ...valores, sessoes: juntarSessoes(evento.sessoes, rascunho.sessoes, evento.cidade.fusoHorario) }}
            atual={descreverEvento(evento, post.imagemUrl !== null)}
            acao={aprovarAtualizacao.bind(null, rascunho.id, cidade.slug, evento.id)}
            rotulo="Aplicar Atualização"
          />
        </section>
      </div>
    </>
  );
}

function descreverEvento(evento: Evento, temFlyerNovo: boolean): EventoAtual {
  const { classificacaoIndicativa: classificacao, espacoKids } = evento;
  return {
    status: evento.status,
    temFlyerNovo,
    valores: {
      titulo: evento.titulo,
      descricao: evento.descricao,
      formato: evento.formato,
      categorias: evento.categorias.join(", "),
      local: [...new Set(evento.sessoes.map((sessao) => formatarLocal(sessao.local)))].join("; "),
      sessoes: evento.sessoes
        .map(({ inicio, fim }) =>
          [inicio, fim].flatMap((instante) => (instante ? formatarDataHora(instante, evento.cidade.fusoHorario) : [])),
        )
        .map((horarios) => horarios.join(" até "))
        .join("; "),
      classificacao: classificacao === "L" ? "Livre" : classificacao ? `${classificacao} anos` : "",
      espacoKids: espacoKids === null ? "" : espacoKids ? "Sim" : "Não",
      acessibilidade: evento.acessibilidade?.join(", ") ?? "",
      redes: evento.redes?.join(", ") ?? "",
    },
  };
}
