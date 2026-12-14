"use server";

import { redirect } from "next/navigation";
import { armazemSupabase } from "@/adaptadores/armazem-supabase";
import { ExtratorIndisponivel, extratorGemini } from "@/adaptadores/gemini";
import { instagramMeta } from "@/adaptadores/instagram-meta";
import { SemPermissao } from "@/casos-de-uso/criar-evento";
import { ExtracaoInvalida, extrairRascunhos } from "@/casos-de-uso/extrair-rascunhos";
import { PostInvalido, registrarPostPorLink } from "@/casos-de-uso/registrar-post";
import { relogioDoSistema } from "@/lib/relogio";
import { supabaseDaSessao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase-servidor";

export type EstadoDoPost = { erro?: string };

export async function colarPost(_: EstadoDoPost, formulario: FormData): Promise<EstadoDoPost> {
  const texto = (campo: string) => String(formulario.get(campo) ?? "").trim();
  const cidade = texto("cidade");
  const flyer = formulario.get("flyer");
  const anexou = flyer instanceof File && flyer.size > 0;

  const supabase = await supabaseDaSessao();
  const armazem = armazemSupabase(supabaseServidor());
  let postId: number;
  try {
    const post = await registrarPostPorLink({
      supabase,
      armazem,
      instagram: instagramMeta() ?? undefined,
      dados: {
        cidade,
        link: texto("link"),
        perfil: texto("perfil"),
        legenda: texto("legenda"),
        imagem: anexou ? { bytes: new Uint8Array(await flyer.arrayBuffer()), tipo: flyer.type } : undefined,
      },
    });
    if ("jaRegistrado" in post) return { erro: "Este post já foi registrado." };
    postId = post.id;
  } catch (erro) {
    if (erro instanceof PostInvalido || erro instanceof SemPermissao) return { erro: erro.message };
    console.error(erro);
    return { erro: "Não foi possível registrar o post." };
  }
  redirect(`/curadoria/revisao?cidade=${cidade}&${await extrair(postId)}`);
}

export async function extrairDeNovo(cidade: string, postId: number): Promise<void> {
  redirect(`/curadoria/revisao?cidade=${cidade}&${await extrair(postId)}`);
}

async function extrair(postId: number): Promise<string> {
  try {
    const { rascunhos } = await extrairRascunhos({
      supabase: await supabaseDaSessao(),
      armazem: armazemSupabase(supabaseServidor()),
      extrator: extratorGemini(),
      relogio: relogioDoSistema,
      postId,
    });
    return `extraidos=${rascunhos}`;
  } catch (erro) {
    if (!(erro instanceof ExtratorIndisponivel || erro instanceof ExtracaoInvalida)) throw erro;
    console.error(erro);
    return "falhou=1";
  }
}
