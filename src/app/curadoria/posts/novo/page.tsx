import type { Metadata } from "next";
import { Suspense } from "react";
import { currentMember } from "@/lib/session";
import { PostForm } from "./post-form";

export const metadata: Metadata = {
  title: "Colar link de post",
  robots: { index: false },
};

export default function NewPost({ searchParams }: PageProps<"/curadoria/posts/novo">) {
  return (
    <main>
      <h1>Colar link de post</h1>
      <p>
        Anexe as imagens (todas, se for carrossel) e cole a legenda do post. Se o perfil for Business ou Creator, deixe em branco que o Borali
        busca no Instagram. Depois, o Borali extrai os Rascunhos para você revisar.
      </p>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/curadoria/posts/novo">, "searchParams">) {
  const { member } = await currentMember();
  if (member.cities.length === 0) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const { cidade: city } = await searchParams;
  return (
    <PostForm
      cities={member.cities}
      initialCity={member.cities.find((c) => c.slug === city)?.slug ?? member.cities[0].slug}
    />
  );
}
