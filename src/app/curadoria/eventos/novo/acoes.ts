"use server";

import { redirect } from "next/navigation";
import { googlePlaces } from "@/adaptadores/google-places";
import { buscarLocais } from "@/casos-de-uso/buscar-locais";
import { criarEvento, SemPermissao } from "@/casos-de-uso/criar-evento";
import { supabaseDaSessao } from "@/lib/sessao";
import { lerEvento } from "../ler-evento";

export async function procurarLocais(cidade: string, texto: string) {
  return buscarLocais({ supabase: await supabaseDaSessao(), busca: googlePlaces(), cidade, texto });
}

export type EstadoDoEvento = { erro?: string };

export async function publicarEvento(_: EstadoDoEvento, formulario: FormData): Promise<EstadoDoEvento> {
  const lido = lerEvento(formulario);
  if ("erro" in lido) return lido;

  let id: number;
  try {
    ({ id } = await criarEvento({ supabase: await supabaseDaSessao(), dados: lido.dados }));
  } catch (erro) {
    if (erro instanceof SemPermissao) return { erro: erro.message };
    console.error(erro);
    return { erro: "Não foi possível publicar o Evento." };
  }
  redirect(`/${lido.dados.cidade}/eventos/${id}`);
}
