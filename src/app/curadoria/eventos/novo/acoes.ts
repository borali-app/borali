"use server";

import { redirect } from "next/navigation";
import { googlePlaces } from "@/adaptadores/google-places";
import { buscarLocais } from "@/casos-de-uso/buscar-locais";
import { criarEvento, SemPermissao, type LocalDoEvento } from "@/casos-de-uso/criar-evento";
import { supabaseDaSessao } from "@/lib/sessao";

export async function procurarLocais(cidade: string, texto: string) {
  return buscarLocais({ supabase: await supabaseDaSessao(), busca: googlePlaces(), cidade, texto });
}

export type EstadoDoEvento = { erro?: string };

export async function publicarEvento(_: EstadoDoEvento, formulario: FormData): Promise<EstadoDoEvento> {
  const texto = (campo: string) => String(formulario.get(campo) ?? "").trim();
  const cidade = texto("cidade");
  const titulo = texto("titulo");
  const formato = texto("formato");
  const local = JSON.parse(texto("local") || "null") as LocalDoEvento | null;
  const inicios = formulario.getAll("inicio").map(String);
  const fins = formulario.getAll("fim").map(String);
  const sessoes = inicios
    .map((inicio, indice) => ({ inicio, fim: fins[indice] || undefined }))
    .filter((sessao) => sessao.inicio);

  if (!titulo) return { erro: "Informe o título." };
  if (!formato) return { erro: "Escolha o Formato." };
  if (formulario.getAll("categoria").length === 0) return { erro: "Escolha ao menos uma Categoria." };
  if (!local || (local.tipo === "texto" && !local.texto.trim())) return { erro: "Informe o Local." };
  if (sessoes.length === 0) return { erro: "Informe ao menos uma Sessão." };
  if (sessoes.some((sessao) => sessao.fim && sessao.fim <= sessao.inicio)) {
    return { erro: "O fim de cada Sessão precisa ser depois do início." };
  }

  let id: number;
  try {
    ({ id } = await criarEvento({
      supabase: await supabaseDaSessao(),
      dados: {
        cidade,
        titulo,
        descricao: texto("descricao"),
        imagemUrl: texto("imagem") || null,
        formato,
        categorias: formulario.getAll("categoria").map(String),
        local,
        sessoes,
      },
    }));
  } catch (erro) {
    if (erro instanceof SemPermissao) return { erro: erro.message };
    console.error(erro);
    return { erro: "Não foi possível publicar o Evento." };
  }
  redirect(`/${cidade}/eventos/${id}`);
}
