"use client";

import { toggleSavedEvent } from "@/lib/device-data";
import { InstallInstructions } from "../../install-instructions";
import { useDeviceChange, useDeviceData, type PushConfig } from "../../use-device";

/** An Event that is over can only be removed. */
export function SaveButton({ eventId, canSave, push }: { eventId: number; canSave: boolean; push: PushConfig }) {
  const isSaved = useDeviceData().savedEvents.some(({ id }) => id === eventId);
  const { change, error, showInstall } = useDeviceChange(push);
  if (!isSaved && !canSave) return null;

  return (
    <>
      <button type="button" onClick={() => change((data) => toggleSavedEvent(data, eventId, new Date()))}>
        {isSaved ? "Remover dos salvos" : "Salvar Evento"}
      </button>
      {error && <p role="alert">{error}</p>}
      {isSaved && showInstall && <InstallInstructions />}
    </>
  );
}
