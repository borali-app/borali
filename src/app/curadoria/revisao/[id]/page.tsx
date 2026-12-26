import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { armazemSupabase } from "@/adaptadores/armazem-supabase";
import { buscarEventosPorTitulo, sugerirDuplicatas, type EventoParecido } from "@/casos-de-uso/eventos-parecidos";
import { consultarRascunho, type Rascunho } from "@/casos-de-uso/revisao";
import { formatarDataHora, nomeDoStatus } from "@/lib/formatar";
import { membroAtual } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase-servidor";
import { FormularioDeEvento } from "../../eventos/novo/formulario-de-evento";
import { aprovar, aprovarDuplicata, rejeitar } from "../acoes";
import { PostOriginal } from "./post-original";

export const metadata: Metadata = {
  title: "Revisar Rascunho",
  robots: { index: false },
};

type Props = PageProps<"/curadoria/revisao/[id]">;

export default function RevisarRascunho({ params, searchParams }: Props) {
  return (
    <main>
      <h1>Revisar Rascunho</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Revisao params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Revisao({ params, searchParams }: Props) {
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

  const { evento: buscado } = await searchParams;
  const busca = typeof buscado === "string" ? buscado : "";
  const [sugeridos, achados, fuso, formatos, categorias, regioes] = await Promise.all([
    sugerirDuplicatas({ supabase, rascunhoId: rascunho.id }),
    buscarEventosPorTitulo({ supabase, cidade: cidade.slug, texto: busca }),
    supabase.from("cidade").select("fuso_horario").eq("slug", cidade.slug).single(),
    supabase.from("formato").select("nome").order("nome"),
    supabase.from("categoria").select("nome").order("nome"),
    supabase.from("regiao").select("nome, cidade!inner(slug)").eq("cidade.slug", cidade.slug).order("nome"),
  ]);
  for (const { error } of [fuso, formatos, categorias, regioes]) if (error) throw error;
  const { post, ...valores } = rascunho;

  return (
    <>
      <p>
        <Link href={`/curadoria/revisao?cidade=${cidade.slug}`}>Voltar para a fila de {cidade.nome}</Link>
      </p>
      <div className="revisao">
        <PostOriginal post={post} />
        <section aria-label="Rascunho">
          <JaPublicado
            rascunho={rascunho}
            sugeridos={sugeridos}
            achados={achados}
            busca={busca}
            fusoHorario={fuso.data!.fuso_horario}
          />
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

/** O Rascunho pode falar de um Evento que já está na agenda; quem decide é o Curador. */
function JaPublicado({
  rascunho,
  sugeridos,
  achados,
  busca,
  fusoHorario,
}: {
  rascunho: Rascunho;
  sugeridos: EventoParecido[];
  achados: EventoParecido[];
  busca: string;
  fusoHorario: string;
}) {
  const lista = (eventos: EventoParecido[]) => (
    <ul className="parecidos">
      {eventos.map((evento) => (
        <li key={evento.id}>
          <a href={`/${rascunho.cidade}/eventos/${evento.id}`} target="_blank">
            {evento.titulo}
          </a>
          {evento.sessao && ` · ${formatarDataHora(evento.sessao.inicio, fusoHorario)} · ${evento.sessao.local}`}
          {evento.status !== "confirmado" && ` · ${nomeDoStatus[evento.status]}`}{" "}
          <form action={aprovarDuplicata.bind(null, rascunho.id, rascunho.cidade, evento.id)}>
            <button type="submit">É duplicata</button>
          </form>{" "}
          <Link href={`/curadoria/revisao/${rascunho.id}/atualizar/${evento.id}`}>Usar como Atualização</Link>
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-label="Eventos já publicados">
      <h2>Já está na agenda?</h2>
      {sugeridos.length > 0 ? lista(sugeridos) : <p>Nenhum Evento parecido no mesmo dia e Local.</p>}
      <form role="search">
        <label>
          Buscar outro Evento pelo nome <input name="evento" type="search" defaultValue={busca} />
        </label>{" "}
        <button type="submit">Buscar Evento</button>
      </form>
      {busca && (achados.length > 0 ? lista(achados) : <p>Nenhum Evento com “{busca}” no título.</p>)}
    </section>
  );
}
