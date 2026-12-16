"use server";

import { revalidatePath } from "next/cache";
import { SemPermissao } from "@/casos-de-uso/criar-evento";
import {
  cadastrarPerfilFonte,
  mudarEstadoDoPerfil,
  PerfilInvalido,
  type EstadoDoPerfil,
} from "@/casos-de-uso/perfis-fonte";
import { supabaseDaSessao } from "@/lib/sessao";

export type EstadoDoCadastro = { erro?: string; cadastrado?: string };

export async function cadastrar(_: EstadoDoCadastro, formulario: FormData): Promise<EstadoDoCadastro> {
  const usuario = String(formulario.get("usuario") ?? "");
  try {
    await cadastrarPerfilFonte({
      supabase: await supabaseDaSessao(),
      cidade: String(formulario.get("cidade") ?? ""),
      usuario,
      estado: formulario.get("estado") === "recusou" ? "recusou" : "autorizado",
    });
  } catch (erro) {
    if (erro instanceof PerfilInvalido || erro instanceof SemPermissao) return { erro: erro.message };
    console.error(erro);
    return { erro: "Não foi possível cadastrar o Perfil-fonte." };
  }
  revalidatePath("/curadoria/perfis");
  return { cadastrado: usuario.trim().replace(/^@/, "") };
}

export async function mudarEstado(id: number, estado: EstadoDoPerfil): Promise<void> {
  try {
    await mudarEstadoDoPerfil({ supabase: await supabaseDaSessao(), id, estado });
  } catch (erro) {
    if (!(erro instanceof PerfilInvalido)) throw erro;
  }
  revalidatePath("/curadoria/perfis");
}
