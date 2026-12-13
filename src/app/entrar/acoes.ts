"use server";

import { redirect } from "next/navigation";
import { origemDaRequisicao, supabaseDaSessao } from "@/lib/sessao";

export type EstadoDaEntrada = { enviadoPara?: string; erro?: string };

const NAO_CONVIDADO = "Este e-mail não foi convidado.";

export async function entrarPorEmail(_: EstadoDaEntrada, formulario: FormData): Promise<EstadoDaEntrada> {
  const email = String(formulario.get("email") ?? "").trim().toLowerCase();
  if (!email) return { erro: "Informe seu e-mail." };

  const supabase = await supabaseDaSessao();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${await origemDaRequisicao()}/auth/confirmar` },
  });
  if (error) {
    return { erro: error.message.includes(NAO_CONVIDADO) ? NAO_CONVIDADO : "Não foi possível enviar o link agora." };
  }
  return { enviadoPara: email };
}

export async function entrarComGoogle(): Promise<void> {
  const supabase = await supabaseDaSessao();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await origemDaRequisicao()}/auth/confirmar` },
  });
  if (error || !data.url) redirect("/entrar?erro=google");
  redirect(data.url);
}

export async function sair(): Promise<void> {
  const supabase = await supabaseDaSessao();
  await supabase.auth.signOut();
  redirect("/entrar");
}
