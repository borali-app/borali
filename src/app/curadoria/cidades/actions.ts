"use server";

import { redirect } from "next/navigation";
import { userSupabase } from "@/lib/session";
import { createCity, InvalidCity, updateCity } from "@/use-cases/cities";
import { PermissionDenied } from "@/use-cases/create-event";

export type CityFormState = { error?: string };

/** `id` is null for a new City. */
export async function saveCity(id: number | null, _: CityFormState, form: FormData): Promise<CityFormState> {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  const slug = text("slug");
  try {
    const input = {
      slug,
      name: text("name"),
      timeZone: text("timeZone"),
      center: readCenter(text("center")),
      isListed: form.get("isListed") === "on",
    };
    const supabase = await userSupabase();
    await (id === null ? createCity({ supabase, input }) : updateCity({ supabase, id, input }));
  } catch (error) {
    if (error instanceof InvalidCity || error instanceof PermissionDenied) return { error: error.message };
    console.error(error);
    return { error: "Não foi possível salvar a Cidade." };
  }
  redirect(`/curadoria/cidades/${slug}?salvo=1`);
}

function readCenter(text: string): { latitude: number; longitude: number } | null {
  if (!text) return null;
  const [, latitude, longitude] = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(text) ?? [];
  if (!latitude) throw new InvalidCity("As coordenadas precisam ser latitude e longitude, como -5.79, -35.21.");
  return { latitude: Number(latitude), longitude: Number(longitude) };
}
