"use server";

import { revalidatePath } from "next/cache";
import { SemPermissao } from "@/casos-de-uso/criar-evento";
import { convidarMembro, type Papel } from "@/casos-de-uso/membros";
import { supabaseDaSessao } from "@/lib/sessao";

export type EstadoDoConvite = { erro?: string; convidado?: string };

export async function convidar(_: EstadoDoConvite, formulario: FormData): Promise<EstadoDoConvite> {
  const email = String(formulario.get("email") ?? "").trim().toLowerCase();
  const papel = formulario.get("papel") === "admin" ? "admin" : ("curador" satisfies Papel);
  if (!email) return { erro: "Informe o e-mail." };
  try {
    await convidarMembro({
      supabase: await supabaseDaSessao(),
      convite: { email, papel, cidades: formulario.getAll("cidade").map(String) },
    });
  } catch (erro) {
    if (erro instanceof SemPermissao) return { erro: "Só Admins convidam." };
    console.error(erro);
    return { erro: "Não foi possível convidar." };
  }
  revalidatePath("/curadoria/membros");
  return { convidado: email };
}
