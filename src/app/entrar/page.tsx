import type { Metadata } from "next";
import { Suspense } from "react";
import { FormularioDeEntrada } from "./formulario-de-entrada";

export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false },
};

const mensagens: Record<string, string> = {
  "sem-acesso": "Este e-mail não foi convidado para a curadoria.",
  "nao-convidado": "Este e-mail não foi convidado.",
  link: "O link de acesso expirou ou já foi usado. Peça outro.",
  google: "Não foi possível entrar com o Google.",
};

export default function Entrar({ searchParams }: PageProps<"/entrar">) {
  return (
    <main>
      <h1>Entrar na curadoria</h1>
      <p>Só para Curadores e Admins convidados. A agenda é aberta a todos, sem login.</p>
      <Suspense>
        <Erro searchParams={searchParams} />
      </Suspense>
      <FormularioDeEntrada />
    </main>
  );
}

async function Erro({ searchParams }: Pick<PageProps<"/entrar">, "searchParams">) {
  const { erro } = await searchParams;
  const mensagem = typeof erro === "string" ? mensagens[erro] : undefined;
  return mensagem ? <p role="alert">{mensagem}</p> : null;
}
