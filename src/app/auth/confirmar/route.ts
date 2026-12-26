import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { userSupabase } from "@/lib/session";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const redirectTo = (path: string) => NextResponse.redirect(new URL(path, request.url));

  if (query.get("error_description")?.includes("convidado")) return redirectTo("/entrar?erro=nao-convidado");

  const supabase = await userSupabase();
  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: query.get("type") as EmailOtpType })
      : { error: new Error("missing code") };

  return redirectTo(error ? "/entrar?erro=link" : "/curadoria");
}
