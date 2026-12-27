"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SavedEventDetails } from "@/use-cases/saved-events";
import { toggleSavedEvent } from "@/lib/device-data";
import { formatDateTime, statusLabel } from "@/lib/format";
import { keepOnlySavedEvents } from "@/lib/offline-client";
import { readSavedDetails, writeSavedDetails } from "@/lib/saved-details";
import { useDeviceChange, useDeviceData, type PushConfig } from "../use-device";
import { fetchSavedEvents } from "./actions";

export function SavedEvents({ push }: { push: PushConfig }) {
  const { savedEvents } = useDeviceData();
  const { change, error } = useDeviceChange(push);
  const [events, setEvents] = useState<SavedEventDetails[] | null>(null);
  const [failed, setFailed] = useState(false);
  const ids = savedEvents.map(({ id }) => id).join();

  useEffect(() => {
    let current = true;
    fetchSavedEvents(ids ? ids.split(",").map(Number) : []).then(
      (found) => {
        if (!current) return;
        setEvents(found);
        setFailed(false);
        writeSavedDetails(found);
        const upcoming = found.filter(({ hasNext }) => hasNext).map(({ id, city }) => ({ id, city: city.slug }));
        keepOnlySavedEvents(push.city, upcoming).catch(console.error);
      },
      () => {
        if (!current) return;
        setEvents((shown) => shown ?? readSavedDetails());
        setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [ids, push.city]);

  if (savedEvents.length === 0) {
    return <p>Você ainda não salvou nenhum Evento. Abra um Evento da agenda e toque em “Salvar Evento”.</p>;
  }
  if (failed && !events) return <p role="alert">Não foi possível carregar seus Eventos agora. Eles continuam salvos.</p>;
  if (!events) return <p>Carregando…</p>;

  const saved = new Set(savedEvents.map(({ id }) => id));
  const known = new Set(events.map(({ id }) => id));
  const removeButton = (id: number, title: string) => (
    <button
      type="button"
      aria-label={`Remover ${title} dos salvos`}
      onClick={() => change((data) => toggleSavedEvent(data, id, new Date()))}
    >
      Remover
    </button>
  );

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {failed && <p role="alert">Não foi possível atualizar a lista. Estes são os últimos dados vistos neste aparelho.</p>}
      <ul>
        {events
          .filter(({ id }) => saved.has(id))
          .map((event) => (
            <li key={event.id}>
              <Link href={`/${event.city.slug}/eventos/${event.id}`}>{event.title}</Link>
              {event.session && (
                <>
                  {" · "}
                  <time dateTime={event.session.toISOString()}>{formatDateTime(event.session, event.city.timeZone)}</time>
                </>
              )}
              {!event.hasNext && " · Sem próximas datas"}
              {event.status !== "confirmed" && (
                <>
                  {" · "}
                  <span className={`status status-${event.status}`}>{statusLabel[event.status]}</span>
                </>
              )}{" "}
              {removeButton(event.id, event.title)}
            </li>
          ))}
        {savedEvents
          .filter(({ id }) => !failed && !known.has(id))
          .map(({ id }) => (
            <li key={id}>Evento fora do ar {removeButton(id, "Evento fora do ar")}</li>
          ))}
      </ul>
    </>
  );
}
