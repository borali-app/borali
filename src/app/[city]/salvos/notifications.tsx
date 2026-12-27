"use client";

import { useState } from "react";
import { disablePush, enablePush } from "@/lib/push-client";
import { InstallInstructions } from "../install-instructions";
import { pushErrorMessage, usePushState } from "../use-device";

export function Notifications({ city, vapidKey }: { city: string; vapidKey: string }) {
  const state = usePushState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<void>, message: (error: unknown) => string) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      console.error(error);
      setError(message(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {state === "loading" && <p>Carregando…</p>}
      {state === "ios-install" && <InstallInstructions />}
      {state === "unsupported" && <p>Este navegador não recebe notificações. Seus Eventos continuam salvos aqui.</p>}
      {state === "denied" && (
        <p>As notificações do Borali estão bloqueadas. Para receber, libere nas configurações do navegador.</p>
      )}
      {state === "off" && (
        <>
          <p>As notificações estão desativadas neste aparelho.</p>
          <button type="button" disabled={busy} onClick={() => run(() => enablePush({ city, vapidKey }), pushErrorMessage)}>
            Ativar notificações
          </button>
        </>
      )}
      {state === "on" && (
        <>
          <p>As notificações estão ativadas neste aparelho.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(disablePush, () => "Não foi possível falar com o servidor, mas este aparelho não recebe mais nada.")}
          >
            Desativar notificações
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
