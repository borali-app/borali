import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listVenues } from "@/use-cases/venues";
import { currentMember } from "@/lib/session";

export const metadata: Metadata = {
  title: "Locais",
  robots: { index: false },
};

export default function Venues({ searchParams }: PageProps<"/curadoria/locais">) {
  return (
    <main>
      <h1>Locais</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <VenueList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function VenueList({ searchParams }: Pick<PageProps<"/curadoria/locais">, "searchParams">) {
  const { supabase, member } = await currentMember();
  const query = await searchParams;
  const city = member.cities.find((c) => c.slug === query.cidade) ?? member.cities[0];
  if (!city) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;
  const venues = await listVenues({ supabase, city: city.slug });

  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link> · {city.name}
      </p>
      {query.salvo && <p role="status">Acessibilidade do Local salva.</p>}
      {venues.length === 0 ? (
        <p>Nenhum Local cadastrado. Eles entram aqui quando você escolhe um resultado da busca ao criar um Evento.</p>
      ) : (
        <ul>
          {venues.map((venue) => (
            <li key={venue.id}>
              <Link href={`/curadoria/locais/${venue.id}`}>{venue.name}</Link> · {venue.municipality} · Acessibilidade:{" "}
              {venue.accessibility?.join(", ") ?? "não informado"}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
