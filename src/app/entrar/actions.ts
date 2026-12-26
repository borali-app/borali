"use server";

import { redirect } from "next/navigation";
import { requestOrigin, userSupabase } from "@/lib/session";

export type SignInState = { sentTo?: string; error?: string };

const NOT_INVITED = "Este e-mail não foi convidado.";

export async function signInByEmail(_: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "Informe seu e-mail." };

  const supabase = await userSupabase();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${await requestOrigin()}/auth/confirmar` },
  });
  if (error) {
    return { error: error.message.includes(NOT_INVITED) ? NOT_INVITED : "Não foi possível enviar o link agora." };
  }
  return { sentTo: email };
}

export async function signInWithGoogle(): Promise<void> {
  const supabase = await userSupabase();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await requestOrigin()}/auth/confirmar` },
  });
  if (error || !data.url) redirect("/entrar?erro=google");
  redirect(data.url);
}

export async function signOut(): Promise<void> {
  const supabase = await userSupabase();
  await supabase.auth.signOut();
  redirect("/entrar");
}
