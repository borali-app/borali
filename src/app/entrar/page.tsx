import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false },
};

const messages: Record<string, string> = {
  "sem-acesso": "Este e-mail não foi convidado para a curadoria.",
  "nao-convidado": "Este e-mail não foi convidado.",
  link: "O link de acesso expirou ou já foi usado. Peça outro.",
  google: "Não foi possível entrar com o Google.",
};

export default function SignIn({ searchParams }: PageProps<"/entrar">) {
  return (
    <main>
      <h1>Entrar na curadoria</h1>
      <p>Só para Curadores e Admins convidados. A agenda é aberta a todos, sem login.</p>
      <Suspense>
        <ErrorMessage searchParams={searchParams} />
      </Suspense>
      <SignInForm />
    </main>
  );
}

async function ErrorMessage({ searchParams }: Pick<PageProps<"/entrar">, "searchParams">) {
  const { erro: error } = await searchParams;
  const message = typeof error === "string" ? messages[error] : undefined;
  return message ? <p role="alert">{message}</p> : null;
}
