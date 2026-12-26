import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getVenue } from "@/use-cases/venues";
import { currentMember } from "@/lib/session";
import { VenueForm } from "./venue-form";

export const metadata: Metadata = {
  title: "Editar Local",
  robots: { index: false },
};

export default function EditVenue({ params }: PageProps<"/curadoria/locais/[id]">) {
  return (
    <main>
      <h1>Editar Local</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Form params={params} />
      </Suspense>
    </main>
  );
}

async function Form({ params }: Pick<PageProps<"/curadoria/locais/[id]">, "params">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const { supabase } = await currentMember();
  const venue = await getVenue({ supabase, id: Number(id) });
  if (!venue) notFound();
  const { data: regions, error } = await supabase
    .from("region")
    .select("name, city!inner(slug)")
    .eq("city.slug", venue.city)
    .order("name");
  if (error) throw error;

  return (
    <>
      <p>
        <Link href={`/curadoria/locais?cidade=${venue.city}`}>Voltar para os Locais</Link>
      </p>
      <VenueForm venue={venue} regions={regions.map((region) => region.name)} />
    </>
  );
}
