import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { serverSupabase } from "@/lib/server-supabase";
import { listPublicCities, suggestCity, type Position } from "@/use-cases/cities";
import { CityChoice } from "./city-choice";

export default function Home() {
  return (
    <main>
      <h1>Borali</h1>
      <Suspense fallback={<p>Carregando…</p>}>
        <Cities />
      </Suspense>
    </main>
  );
}

async function Cities() {
  await connection();
  const cities = await listPublicCities({ supabase: serverSupabase() });
  // Nothing to choose from.
  if (cities.length === 1) redirect(`/${cities[0].slug}`);
  const suggested = suggestCity(cities, await approximatePosition());
  return (
    <CityChoice cities={cities.map(({ slug, name }) => ({ slug, name }))} suggested={suggested?.slug ?? null} />
  );
}

/** From the IP, worked out by Vercel: no permission is asked for, and nothing is kept. */
async function approximatePosition(): Promise<Position | null> {
  const requestHeaders = await headers();
  const latitude = parseFloat(requestHeaders.get("x-vercel-ip-latitude") ?? "");
  const longitude = parseFloat(requestHeaders.get("x-vercel-ip-longitude") ?? "");
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
}
