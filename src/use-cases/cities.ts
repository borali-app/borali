import type { SupabaseClient } from "@supabase/supabase-js";
import { PermissionDenied } from "./create-event";

export const brazilianTimeZones = [
  "America/Noronha", "America/Fortaleza", "America/Recife", "America/Maceio", "America/Bahia", "America/Belem",
  "America/Araguaina", "America/Santarem", "America/Sao_Paulo", "America/Campo_Grande", "America/Cuiaba",
  "America/Manaus", "America/Porto_Velho", "America/Boa_Vista", "America/Rio_Branco", "America/Eirunepe",
] as const;

export type Position = { latitude: number; longitude: number };
export type PublicCity = { slug: string; name: string; center: Position | null };
export type CityInput = { slug: string; name: string; timeZone: string; center: Position | null; isListed: boolean };
export type ManagedCity = CityInput & { id: number };

/** With a message for the Admin. */
export class InvalidCity extends Error {}

const RLS_DENIED = "42501";
const ALREADY_EXISTS = "23505";
const CHECK_FAILED = "23514";
/** Farther than this, the person is not in the City. */
const SUGGESTION_RADIUS_KM = 200;

type Row = {
  id: number;
  slug: string;
  name: string;
  time_zone: string;
  latitude: number | null;
  longitude: number | null;
  is_listed: boolean;
};
const columns = "id, slug, name, time_zone, latitude, longitude, is_listed";

/** The Cities offered to the public, by name. */
export async function listPublicCities({ supabase }: { supabase: SupabaseClient }): Promise<PublicCity[]> {
  const { data, error } = await supabase.from("city").select(columns).eq("is_listed", true).order("name").order("slug");
  if (error) throw error;
  return (data as Row[]).map(toCity).map(({ slug, name, center }) => ({ slug, name, center }));
}

/** The closest City, if the person is near any. */
export function suggestCity(cities: PublicCity[], position: Position | null): PublicCity | null {
  if (!position) return null;
  const near = cities.flatMap((city) => {
    const km = city.center ? distanceInKm(position, city.center) : Infinity;
    return km <= SUGGESTION_RADIUS_KM ? [{ city, km }] : [];
  });
  return near.sort((a, b) => a.km - b.km)[0]?.city ?? null;
}

function distanceInKm(a: Position, b: Position): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const haversine =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(haversine));
}

/** Also the ones not offered to the public yet. */
export async function listCities({ supabase }: { supabase: SupabaseClient }): Promise<ManagedCity[]> {
  const { data, error } = await supabase.from("city").select(columns).order("name").order("slug");
  if (error) throw error;
  return (data as Row[]).map(toCity);
}

export async function getCity({ supabase, slug }: { supabase: SupabaseClient; slug: string }): Promise<ManagedCity | null> {
  const { data, error } = await supabase.from("city").select(columns).eq("slug", slug).maybeSingle();
  if (error) throw error;
  return data && toCity(data as Row);
}

export async function createCity({ supabase, input }: { supabase: SupabaseClient; input: CityInput }): Promise<void> {
  const { error } = await supabase.from("city").insert(toRow(input));
  if (error) throw translate(error);
}

/** The slug and the time zone change only while the City is not offered and has no Events. */
export async function updateCity({
  supabase,
  id,
  input,
}: {
  supabase: SupabaseClient;
  id: number;
  input: CityInput;
}): Promise<void> {
  const { data, error } = await supabase.from("city").update(toRow(input)).eq("id", id).select("id");
  if (error) throw translate(error);
  if (data.length === 0) throw new PermissionDenied();
}

function toCity(row: Row): ManagedCity {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    timeZone: row.time_zone,
    center: row.latitude === null || row.longitude === null ? null : { latitude: row.latitude, longitude: row.longitude },
    isListed: row.is_listed,
  };
}

function toRow({ slug, name, timeZone, center, isListed }: CityInput): Omit<Row, "id"> {
  if (!name.trim()) throw new InvalidCity("Informe o nome da Cidade.");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new InvalidCity("O endereço só pode ter letras minúsculas sem acento, números e hifens, como sao-paulo.");
  }
  if (!brazilianTimeZones.some((zone) => zone === timeZone)) throw new InvalidCity("Escolha o fuso horário.");
  if (center && !(Math.abs(center.latitude) <= 90 && Math.abs(center.longitude) <= 180)) {
    throw new InvalidCity("As coordenadas precisam ser latitude e longitude, como -5.79, -35.21.");
  }
  return {
    slug,
    name: name.trim(),
    time_zone: timeZone,
    latitude: center?.latitude ?? null,
    longitude: center?.longitude ?? null,
    is_listed: isListed,
  };
}

function translate(error: { code: string; message: string }): unknown {
  if (error.code === RLS_DENIED) return new PermissionDenied();
  if (error.code === ALREADY_EXISTS) return new InvalidCity("Já existe uma Cidade com esse endereço.");
  if (error.code !== CHECK_FAILED) return error;
  return new InvalidCity(
    error.message.includes("city_slug_check")
      ? "Esse endereço é usado pelo próprio Borali. Escolha outro."
      : "O endereço e o fuso não mudam depois que a Cidade aparece para o público ou tem Eventos.",
  );
}
