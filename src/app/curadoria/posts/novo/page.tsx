import type { Metadata } from "next";
import { Suspense } from "react";
import { membroAtual } from "@/lib/sessao";
import { FormularioDePost } from "./formulario-de-post";

export const metadata: Metadata = {
  title: "Colar link de post",
  robots: { index: false },
};

export default function NovoPost({ searchParams }: PageProps<"/curadoria/posts/novo">) {
  return (
    <main>
      <h1>Colar link de post</h1>
      <p>
        Anexe o flyer e cole a legenda do post. Se o perfil for Business ou Creator, deixe em branco que o Borali
        busca no Instagram. Depois, o Borali extrai os Rascunhos para você revisar.
      </p>
      <Suspense fallback={<p>Carregando…</p>}>
        <Formulario searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Formulario({ searchParams }: Pick<PageProps<"/curadoria/posts/novo">, "searchParams">) {
  const { membro } = await membroAtual();
  if (membro.cidades.length === 0) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const { cidade } = await searchParams;
  return (
    <FormularioDePost
      cidades={membro.cidades}
      cidadeInicial={membro.cidades.find((c) => c.slug === cidade)?.slug ?? membro.cidades[0].slug}
    />
  );
}
