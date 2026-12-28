import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { currentMember } from "@/lib/session";
import { brazilianTimeZones, getCity } from "@/use-cases/cities";
import { listTerms } from "@/use-cases/vocabulary";
import { TermList } from "../../term-list";
import { CityForm } from "../city-form";

export const metadata: Metadata = { title: "Editar Cidade", robots: { index: false } };

export default function EditCity(props: PageProps<"/curadoria/cidades/[slug]">) {
  return (
    <main>
      <Suspense fallback={<p>Carregando…</p>}>
        <City {...props} />
      </Suspense>
    </main>
  );
}

async function City({ params, searchParams }: PageProps<"/curadoria/cidades/[slug]">) {
  const { supabase, member } = await currentMember();
  if (member.role !== "admin") notFound();
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const city = await getCity({ supabase, slug });
  if (!city) notFound();
  const list = { kind: "region", cityId: city.id } as const;
  return (
    <>
      <h1>{city.name}</h1>
      <p>
        <Link href="/curadoria/cidades">Cidades</Link> · <Link href={`/${city.slug}`}>ver agenda</Link>
      </p>
      {query.salvo && <p role="status">Cidade salva.</p>}
      <CityForm city={city} timeZones={brazilianTimeZones} />
      <TermList
        title="Regiões"
        hint="Zonas e municípios vizinhos, para filtrar a agenda. O Curador escolhe a Região de cada Local."
        list={list}
        terms={await listTerms({ supabase, list })}
      />
    </>
  );
}
