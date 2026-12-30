import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SIGN_IN_ACTION, turnstile } from "@/adapters/turnstile";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false },
};

const messages: Record<string, string> = {
  "sem-acesso": "Este e-mail não tem acesso.",
  "nao-convidado": "Este e-mail não foi convidado.",
  link: "O link de acesso expirou ou já foi usado. Peça outro.",
  google: "Não foi possível entrar com o Google.",
  verificacao: "Não foi possível confirmar que você é uma pessoa. Tente de novo.",
  limite: "Muitas tentativas em pouco tempo. Espere 15 minutos e tente de novo.",
};

export default function SignIn({ searchParams }: PageProps<"/entrar">) {
  return (
    <main>
      <h1>Entrar</h1>
      <p>Só para Curadores, Admins e Produtores culturais convidados. A agenda é aberta a todos, sem login.</p>
      <p>Realiza eventos e ainda não tem acesso? Abra a agenda da sua Cidade e peça uma página de Produtor cultural.</p>
      <Suspense>
        <ErrorMessage searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form />
      </Suspense>
    </main>
  );
}

/** The key is read on each request, not at build time. */
async function Form() {
  await connection();
  return <SignInForm siteKey={turnstile()?.siteKey} action={SIGN_IN_ACTION} />;
}

async function ErrorMessage({ searchParams }: Pick<PageProps<"/entrar">, "searchParams">) {
  const { erro: error } = await searchParams;
  const message = typeof error === "string" ? messages[error] : undefined;
  return message ? <p role="alert">{message}</p> : null;
}
