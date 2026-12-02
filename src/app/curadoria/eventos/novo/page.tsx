import type { Metadata } from "next";
import { Suspense } from "react";
import { membroAtual } from "@/lib/sessao";
import { FormularioDeEvento } from "./formulario-de-evento";

export const metadata: Metadata = {
  title: "Criar Evento",
  robots: { index: false },
};

export default function NovoEvento({ searchParams }: PageProps<"/curadoria/eventos/novo">) {
  return (
    <main>
      <h1>Criar Evento</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Formulario searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Formulario({ searchParams }: Pick<PageProps<"/curadoria/eventos/novo">, "searchParams">) {
  const { supabase, membro } = await membroAtual();
  if (membro.cidades.length === 0) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;

  const [formatos, categorias, regioes] = await Promise.all([
    supabase.from("formato").select("nome").order("nome"),
    supabase.from("categoria").select("nome").order("nome"),
    supabase.from("regiao").select("nome, cidade!inner(slug)").order("nome"),
  ]);
  for (const { error } of [formatos, categorias, regioes]) if (error) throw error;

  const regioesPorCidade: Record<string, string[]> = {};
  for (const regiao of (regioes.data ?? []) as unknown as { nome: string; cidade: { slug: string } }[]) {
    (regioesPorCidade[regiao.cidade.slug] ??= []).push(regiao.nome);
  }
  const { cidade } = await searchParams;

  return (
    <FormularioDeEvento
      cidades={membro.cidades}
      cidadeInicial={membro.cidades.find((c) => c.slug === cidade)?.slug ?? membro.cidades[0].slug}
      formatos={formatos.data!.map((formato) => formato.nome)}
      categorias={categorias.data!.map((categoria) => categoria.nome)}
      regioesPorCidade={regioesPorCidade}
    />
  );
}
