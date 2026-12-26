import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { venueAccessibilityFeatures } from "@/use-cases/extract-drafts";
import { getVenue } from "@/use-cases/venues";
import { currentMember } from "@/lib/session";
import { saveAccessibility } from "../actions";

export const metadata: Metadata = {
  title: "Acessibilidade do Local",
  robots: { index: false },
};

export default function EditVenue({ params }: PageProps<"/curadoria/locais/[id]">) {
  return (
    <main>
      <h1>Acessibilidade do Local</h1>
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

  return (
    <>
      <p>
        <Link href={`/curadoria/locais?cidade=${venue.city}`}>Voltar para os Locais</Link>
      </p>
      <h2>{venue.name}</h2>
      <p>{venue.address ?? venue.municipality}</p>
      <form action={saveAccessibility.bind(null, venue.id, venue.city)} className="form">
        <fieldset>
          <legend>O que o Local tem (nada marcado: não informado)</legend>
          {venueAccessibilityFeatures.map((feature) => (
            <label key={feature} className="option">
              <input
                type="checkbox"
                name="accessibility"
                value={feature}
                defaultChecked={venue.accessibility?.includes(feature)}
              />{" "}
              {feature}
            </label>
          ))}
        </fieldset>
        <p>Vale para todos os Eventos neste Local.</p>
        <button type="submit">Salvar</button>
      </form>
    </>
  );
}
