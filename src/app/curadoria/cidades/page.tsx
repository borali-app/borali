import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { currentMember } from "@/lib/session";
import { listCities } from "@/use-cases/cities";

export const metadata: Metadata = { title: "Cidades", robots: { index: false } };

export default function Cities() {
  return (
    <main>
      <h1>Cidades</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <CityList />
      </Suspense>
    </main>
  );
}

async function CityList() {
  const { supabase, member } = await currentMember();
  if (member.role !== "admin") notFound();
  const cities = await listCities({ supabase });
  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · <Link href="/curadoria/cidades/nova">criar Cidade</Link>
      </p>
      <ul>
        {cities.map((city) => (
          <li key={city.id}>
            <Link href={`/curadoria/cidades/${city.slug}`}>{city.name}</Link>
            {!city.isListed && " · ainda não aparece para o público"}
          </li>
        ))}
      </ul>
    </>
  );
}
