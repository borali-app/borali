import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { consultarMembro, type Membro } from "@/casos-de-uso/membros";

export function configuracaoDoSupabase(): { url: string; chave: string } {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !chave) {
    throw new Error("SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY precisam estar definidas");
  }
  return { url, chave };
}

/** Cliente com a sessão de quem entrou: as permissões vêm do RLS. */
export async function supabaseDaSessao(): Promise<SupabaseClient> {
  // O cliente de Auth lê o relógio ao validar a sessão.
  await connection();
  const loja = await cookies();
  const { url, chave } = configuracaoDoSupabase();
  return createServerClient(url, chave, {
    cookies: {
      getAll: () => loja.getAll(),
      setAll(lista) {
        try {
          for (const { name, value, options } of lista) loja.set(name, value, options);
        } catch {
          // Server Components não gravam cookies; o Proxy já renovou a sessão.
        }
      },
    },
  });
}

export async function membroAtual(): Promise<{ supabase: SupabaseClient; membro: Membro }> {
  const supabase = await supabaseDaSessao();
  const membro = await consultarMembro({ supabase });
  if (!membro) redirect("/entrar?erro=sem-acesso");
  return { supabase, membro };
}

export async function origemDaRequisicao(): Promise<string> {
  const cabecalhos = await headers();
  const host = cabecalhos.get("x-forwarded-host") ?? cabecalhos.get("host");
  const protocolo = cabecalhos.get("x-forwarded-proto") ?? "http";
  return `${protocolo}://${host}`;
}
