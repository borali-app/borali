"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { readSavedDetails } from "@/lib/saved-details";

/** Shown at the address that could not be opened. Plain links: these pages come whole from their copies. */
export function KeptPages() {
  const path = useSyncExternalStore(() => () => {}, () => location.pathname, () => "");
  if (!path) return null;
  const city = /^\/(?!privacidade)([a-z0-9-]+)/.exec(path)?.[1] ?? "natal";
  const events = readSavedDetails() ?? [];
  return (
    <>
      <p>
        <Link href={`/${city}`} prefetch={false}>
          Ver a última agenda aberta
        </Link>
      </p>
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
