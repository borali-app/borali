"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { readChosenCity } from "@/lib/chosen-city";
import { readSavedDetails } from "@/lib/saved-details";

/** Shown at the address that could not be opened. Plain links: these pages come whole from their copies. */
export function KeptPages() {
  const path = useSyncExternalStore(() => () => {}, () => location.pathname, () => "");
  const city = /^\/(?!(?:privacidade|termos)$)([a-z0-9-]+)/.exec(path)?.[1] ?? (path ? readChosenCity() : null);
  const isStart = path === "/" && city !== null;
  // The installed app starts there.
  useEffect(() => {
    if (isStart) location.replace(`/${city}`);
  }, [isStart, city]);
  if (!path) return null;
  const events = readSavedDetails() ?? [];
  return (
    <>
      {city && (
        <p>
          <Link href={`/${city}`} prefetch={false}>
            Ver a última agenda aberta
          </Link>
        </p>
      )}
      {events.length > 0 && (
        <>
          <h2>Eventos salvos</h2>
          <ul>
            {events.map((event) => (
              <li key={event.id}>
                <Link href={`/${event.city.slug}/eventos/${event.id}`} prefetch={false}>
                  {event.title}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
