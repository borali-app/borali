import type { Metadata } from "next";
import { Suspense } from "react";
import { listProducers } from "@/use-cases/producers";
import { currentMember } from "@/lib/session";
import { EventForm } from "./event-form";

export const metadata: Metadata = {
  title: "Criar Evento",
  robots: { index: false },
};

export default function NewEvent({ searchParams }: PageProps<"/curadoria/eventos/novo">) {
  return (
    <main>
      <h1>Criar Evento</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/curadoria/eventos/novo">, "searchParams">) {
  const { supabase, member } = await currentMember();
  if (member.cities.length === 0) return <p>Nenhuma Cidade atribuída ainda. Fale com um Admin.</p>;

  const [formats, categories, regions] = await Promise.all([
    supabase.from("format").select("name").order("name"),
    supabase.from("category").select("name").order("name"),
    supabase.from("region").select("name, city!inner(slug)").order("name"),
  ]);
  for (const { error } of [formats, categories, regions]) if (error) throw error;
  const producers = await listProducers({ supabase });

  const regionsByCity: Record<string, string[]> = {};
  for (const region of (regions.data ?? []) as unknown as { name: string; city: { slug: string } }[]) {
    (regionsByCity[region.city.slug] ??= []).push(region.name);
  }
  const { cidade: city } = await searchParams;

  return (
    <EventForm
      cities={member.cities}
      initialCity={member.cities.find((c) => c.slug === city)?.slug ?? member.cities[0].slug}
      formats={formats.data!.map((format) => format.name)}
      categories={categories.data!.map((category) => category.name)}
      regionsByCity={regionsByCity}
      producers={producers}
    />
  );
}
