"use server";

import { notFound, redirect } from "next/navigation";
import { venueAccessibilityFeatures } from "@/use-cases/extract-drafts";
import { updateVenueAccessibility, VenueNotFound } from "@/use-cases/venues";
import { userSupabase } from "@/lib/session";

export async function saveAccessibility(id: number, city: string, form: FormData): Promise<void> {
  const checked = form.getAll("accessibility");
  const accessibility = venueAccessibilityFeatures.filter((feature) => checked.includes(feature));
  try {
    await updateVenueAccessibility({
      supabase: await userSupabase(),
      id,
      accessibility: accessibility.length > 0 ? accessibility : null,
    });
  } catch (error) {
    if (error instanceof VenueNotFound) notFound();
    throw error;
  }
  redirect(`/curadoria/locais?cidade=${city}&salvo=1`);
}
