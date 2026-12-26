"use server";

import { redirect } from "next/navigation";
import { armazemSupabase } from "@/adaptadores/armazem-supabase";
import { SemPermissao } from "@/casos-de-uso/criar-evento";
import {
  aprovarComoAtualizacao,
  aprovarComoDuplicata,
  aprovarRascunho,
  RascunhoNaoEncontrado,
  rejeitarRascunho,
} from "@/casos-de-uso/revisao";
import { supabaseDaSessao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase-servidor";
import type { EstadoDoEvento } from "../eventos/novo/acoes";
import { lerEvento, lerMudancas } from "../eventos/ler-evento";

export async function aprovar(id: number, _: EstadoDoEvento, formulario: FormData): Promise<EstadoDoEvento> {
  const lido = lerEvento(formulario);
  if ("erro" in lido) return lido;

  let evento: number;
  try {
    ({ id: evento } = await aprovarRascunho({
      supabase: await supabaseDaSessao(),
      armazem: armazemSupabase(supabaseServidor()),
      id,
      dados: lido.dados,
    }));
  } catch (erro) {
    if (erro instanceof RascunhoNaoEncontrado || erro instanceof SemPermissao) return { erro: erro.message };
    console.error(erro);
    return { erro: "Não foi possível aprovar o Rascunho." };
  }
  redirect(`/${lido.dados.cidade}/eventos/${evento}`);
}

export async function aprovarDuplicata(id: number, cidade: string, eventoId: number): Promise<void> {
  try {
    await aprovarComoDuplicata({
      supabase: await supabaseDaSessao(),
      armazem: armazemSupabase(supabaseServidor()),
      id,
      eventoId,
    });
  } catch (erro) {
    if (!(erro instanceof RascunhoNaoEncontrado)) throw erro;
    redirect(`/curadoria/revisao?cidade=${cidade}`);
  }
  redirect(`/${cidade}/eventos/${eventoId}`);
}

export async function aprovarAtualizacao(
  id: number,
  cidade: string,
  eventoId: number,
  _: EstadoDoEvento,
  formulario: FormData,
): Promise<EstadoDoEvento> {
  const lido = lerMudancas(formulario);
  if ("erro" in lido) return lido;

  try {
    await aprovarComoAtualizacao({
      supabase: await supabaseDaSessao(),
      armazem: armazemSupabase(supabaseServidor()),
      id,
      cidade,
      eventoId,
      mudancas: lido.dados,
    });
  } catch (erro) {
    if (erro instanceof RascunhoNaoEncontrado || erro instanceof SemPermissao) return { erro: erro.message };
    console.error(erro);
    return { erro: "Não foi possível atualizar o Evento." };
  }
  redirect(`/${cidade}/eventos/${eventoId}`);
}

export async function rejeitar(id: number, cidade: string): Promise<void> {
  try {
    await rejeitarRascunho({ supabase: await supabaseDaSessao(), armazem: armazemSupabase(supabaseServidor()), id });
  } catch (erro) {
    if (!(erro instanceof RascunhoNaoEncontrado)) throw erro;
  }
  redirect(`/curadoria/revisao?cidade=${cidade}`);
}
