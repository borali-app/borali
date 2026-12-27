"use server";

import { redirect } from "next/navigation";
import { SIGN_IN_ACTION, turnstile } from "@/adapters/turnstile";
import { RateLimited } from "@/use-cases/rate-limit";
import { limitVisitor } from "@/lib/rate-limit";
import { requestOrigin, userSupabase } from "@/lib/session";

export type SignInState = { sentTo?: string; error?: string };

const NOT_INVITED = "Este e-mail não foi convidado.";

export async function signInByEmail(_: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "Informe seu e-mail." };

  try {
    await limitVisitor("signIn");
  } catch (error) {
    if (error instanceof RateLimited) return { error: error.message };
    throw error;
  }

  const supabase = await userSupabase();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    // Supabase Auth checks the captcha itself; each token is good only once.
    options: { captchaToken: captchaToken(form), emailRedirectTo: `${await requestOrigin()}/auth/confirmar` },
  });
  if (error) {
    return { error: error.message.includes(NOT_INVITED) ? NOT_INVITED : "Não foi possível enviar o link agora." };
  }
  return { sentTo: email };
}

const captchaToken = (form: FormData) => String(form.get("captcha") ?? "") || undefined;

export async function signInWithGoogle(form: FormData): Promise<void> {
  try {
    await limitVisitor("signIn");
  } catch (error) {
    if (error instanceof RateLimited) redirect("/entrar?erro=limite");
    throw error;
  }
  // Supabase Auth's captcha does not cover OAuth.
  const captcha = turnstile();
  if (captcha) {
    const { hostname } = new URL(await requestOrigin());
    const verified = await captcha.verify(captchaToken(form), { action: SIGN_IN_ACTION, hostname });
    if (!verified) redirect("/entrar?erro=verificacao");
  }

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
