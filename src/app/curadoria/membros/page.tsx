import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listarMembros } from "@/casos-de-uso/membros";
import { membroAtual } from "@/lib/sessao";
import { FormularioDeConvite } from "./formulario-de-convite";

export const metadata: Metadata = {
  title: "Curadores",
  robots: { index: false },
};

export default function Membros() {
  return (
    <main>
      <h1>Curadores e Admins</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Convites />
      </Suspense>
    </main>
  );
}

async function Convites() {
  const { supabase, membro } = await membroAtual();
  if (membro.papel !== "admin") notFound();
  const membros = await listarMembros({ supabase });

  return (
    <>
      <h2>Convidar</h2>
      <p>Para mudar as Cidades de alguém, convide o mesmo e-mail de novo.</p>
      <FormularioDeConvite cidades={membro.cidades} />
      <h2>Convidados</h2>
      <ul>
        {membros.map((convidado) => (
          <li key={convidado.email}>
            {convidado.email}: {convidado.papel === "admin" ? "Admin" : "Curador"}
            {convidado.cidades.length > 0 && ` em ${convidado.cidades.map((cidade) => cidade.nome).join(", ")}`}
          </li>
        ))}
      </ul>
    </>
  );
}
