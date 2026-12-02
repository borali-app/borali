import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseDaSessao } from "@/lib/sessao";

export async function GET(request: NextRequest) {
  const parametros = request.nextUrl.searchParams;
  const para = (caminho: string) => NextResponse.redirect(new URL(caminho, request.url));

  if (parametros.get("error_description")?.includes("convidado")) return para("/entrar?erro=nao-convidado");

  const supabase = await supabaseDaSessao();
  const codigo = parametros.get("code");
  const tokenHash = parametros.get("token_hash");
  const { error } = codigo
    ? await supabase.auth.exchangeCodeForSession(codigo)
    : tokenHash
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: parametros.get("type") as EmailOtpType })
      : { error: new Error("sem código") };

  return para(error ? "/entrar?erro=link" : "/curadoria");
}
