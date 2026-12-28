import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { currentMember } from "@/lib/session";
import { listTerms } from "@/use-cases/vocabulary";
import { TermList } from "../term-list";

export const metadata: Metadata = { title: "Categorias e Formatos", robots: { index: false } };

export default function Vocabulary() {
  return (
    <main>
      <h1>Categorias e Formatos</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Lists />
      </Suspense>
    </main>
  );
}

async function Lists() {
  const { supabase, member } = await currentMember();
  if (member.role !== "admin") notFound();
  const [categories, formats] = await Promise.all([
    listTerms({ supabase, list: { kind: "category" } }),
    listTerms({ supabase, list: { kind: "format" } }),
  ]);
  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · Valem para todas as Cidades. Mudar um nome muda em todos os Eventos.
      </p>
      <TermList title="Categorias" list={{ kind: "category" }} terms={categories} />
      <TermList title="Formatos" list={{ kind: "format" }} terms={formats} />
    </>
  );
}
