"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatDateTime } from "@/lib/format";
import { isServerReachable, renewCopies, renewCopiesAfterUpdate } from "@/lib/offline-client";

function subscribeToConnection(listener: () => void): () => void {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

/** Tells that there is no connection, and from when is the page when it is a copy. */
export function OfflineNotice() {
  const isOnline = useSyncExternalStore(subscribeToConnection, () => navigator.onLine, () => true);
  // Written by the service worker in the page it served; it says nothing of the ones opened from there.
  const copiedAt = useSyncExternalStore(
    () => () => {},
    () => document.documentElement.dataset.copiedAt,
    () => undefined,
  );
  const pathname = usePathname();
  const [firstPathname] = useState(pathname);
  const copy = pathname === firstPathname && copiedAt ? new Date(copiedAt) : null;

  useEffect(() => {
    renewCopies().catch(console.error);
    const onUpdate = () => void renewCopiesAfterUpdate().catch(console.error);
    navigator.serviceWorker?.addEventListener("controllerchange", onUpdate);
    return () => navigator.serviceWorker?.removeEventListener("controllerchange", onUpdate);
  }, []);

  const isCopy = copy !== null;
  useEffect(() => {
    if (!isCopy) return;
    // The event may come without the server being reachable, even while leaving the page.
    const reload = () =>
      void isServerReachable().then((isReachable) => {
        if (isReachable) location.reload();
      });
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, [isCopy]);

  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    // Always there, so that screen readers announce the text when it comes in.
    <div aria-live="polite">
      {(copy || !isOnline) && (
        <p className="offline-notice">
          {isOnline ? "Não foi possível carregar a versão atual. " : "Você está sem conexão. "}
          {copy
            ? `Esta página foi guardada em ${formatDateTime(copy, timeZone)} e pode estar desatualizada.`
            : "Os dados podem estar desatualizados."}
          {isOnline && (
            <>
              {" "}
              <button type="button" onClick={() => location.reload()}>
                Atualizar
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
