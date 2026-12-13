import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { sair } from "@/app/entrar/acoes";
import { membroAtual } from "@/lib/sessao";

export const metadata: Metadata = {
  title: "Curadoria",
  robots: { index: false },
};

export default function Curadoria() {
  return (
    <main>
      <h1>Curadoria</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Painel />
      </Suspense>
    </main>
  );
}

async function Painel() {
  const { membro } = await membroAtual();
  return (
    <>
      <p>
        Você entrou como {membro.email} ({membro.papel === "admin" ? "Admin" : "Curador"}).
      </p>
      <form action={sair}>
        <button type="submit">Sair</button>
      </form>
      <h2>Suas Cidades</h2>
      {membro.cidades.length === 0 ? (
        <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>
      ) : (
        <ul>
          {membro.cidades.map((cidade) => (
            <li key={cidade.slug}>
              {cidade.nome}: <Link href={`/${cidade.slug}`}>ver agenda</Link> ·{" "}
              <Link href={`/curadoria/eventos/novo?cidade=${cidade.slug}`}>criar Evento</Link> ·{" "}
              <Link href={`/curadoria/posts/novo?cidade=${cidade.slug}`}>colar link de post</Link> ·{" "}
              <Link href={`/curadoria/revisao?cidade=${cidade.slug}`}>Revisão</Link>
            </li>
          ))}
        </ul>
      )}
      {membro.papel === "admin" && (
        <p>
          <Link href="/curadoria/membros">Convidar Curadores</Link>
        </p>
      )}
    </>
  );
}
