"use server";

import { redirect } from "next/navigation";
import { venueAccessibilityFeatures } from "@/use-cases/extract-drafts";
import { InvalidVenue, updateVenue, VenueNotFound } from "@/use-cases/venues";
import { userSupabase } from "@/lib/session";

export type VenueFormState = { error?: string };

export async function saveVenue(id: number, _: VenueFormState, form: FormData): Promise<VenueFormState> {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  // What is not a number becomes NaN, which the use case refuses.
  const coordinate = (field: string) => (text(field) ? Number(text(field).replace(",", ".")) : null);
  const checked = form.getAll("accessibility");

  let city: string;
  try {
    ({ city } = await updateVenue({
      supabase: await userSupabase(),
      id,
      input: {
        name: text("name"),
        address: text("address") || null,
        municipality: text("municipality"),
        latitude: coordinate("latitude"),
        longitude: coordinate("longitude"),
        region: text("region") || null,
        accessibility: venueAccessibilityFeatures.filter((feature) => checked.includes(feature)),
      },
    }));
  } catch (error) {
    if (error instanceof InvalidVenue || error instanceof VenueNotFound) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar o Local." };
  }
  redirect(`/curadoria/locais?cidade=${city}&salvo=1`);
}
