"use client";

import { toggleSavedEvent } from "@/lib/device-data";
import { dropSavedEvent, keepSavedEvent } from "@/lib/offline-client";
import { InstallInstructions } from "../../install-instructions";
import { useDeviceChange, useDeviceData, type PushConfig } from "../../use-device";

/** An Event that is over can only be removed. */
export function SaveButton({ eventId, canSave, push }: { eventId: number; canSave: boolean; push: PushConfig }) {
  const isSaved = useDeviceData().savedEvents.some(({ id }) => id === eventId);
  const { change, error, showInstall } = useDeviceChange(push);
  if (!isSaved && !canSave) return null;

  const toggle = () => {
    void change((data) => toggleSavedEvent(data, eventId, new Date()));
    // To open it offline. Without space or connection, the list of saved Events tries again.
    (isSaved ? dropSavedEvent : keepSavedEvent)(push.city, eventId).catch(console.error);
  };

  return (
    <>
      <button type="button" onClick={toggle} className={isSaved ? undefined : "primary"}>
        {isSaved ? "Remover dos salvos" : "Salvar Evento"}
      </button>
      {error && <p role="alert">{error}</p>}
      {isSaved && showInstall && <InstallInstructions />}
    </>
  );
}
