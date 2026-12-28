"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { readChosenCity, rememberCity } from "@/lib/chosen-city";

type City = { slug: string; name: string };

export function CityChoice({ cities, suggested }: { cities: City[]; suggested: string | null }) {
  const router = useRouter();
  const isChanging = useSearchParams().has("trocar");
  const chosen = useSyncExternalStore(() => () => {}, readChosenCity, () => null);
  // A City may no longer be offered.
  const city = isChanging ? undefined : cities.find(({ slug }) => slug === chosen);

  useEffect(() => {
    if (city) router.replace(`/${city.slug}`);
  }, [city, router]);

  if (city) return <p>Abrindo a agenda de {city.name}…</p>;
  if (cities.length === 0) return <p>Nenhuma Cidade disponível ainda.</p>;

  const near = cities.find(({ slug }) => slug === suggested);
  const link = ({ slug, name }: City) => (
    <Link href={`/${slug}`} onClick={() => rememberCity(slug)}>
      {name}
    </Link>
  );
  return (
    <>
      <h2>Escolha a sua Cidade</h2>
      {near && <p>Parece que você está perto de {link(near)}.</p>}
      <ul>
        {cities
          .filter((other) => other !== near)
          .map((other) => (
            <li key={other.slug}>{link(other)}</li>
          ))}
      </ul>
    </>
  );
}
