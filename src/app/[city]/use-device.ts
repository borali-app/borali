"use client";

import { useState, useSyncExternalStore } from "react";
import {
  emptyDeviceData,
  readDeviceData,
  subscribeToDeviceData,
  updateDeviceData,
  type DeviceData,
} from "@/lib/device-data";
import {
  canAskPermission,
  enablePush,
  loadingPushState,
  PushError,
  readPushState,
  subscribeToPushState,
  syncDevice,
} from "@/lib/push-client";

/** Without a VAPID key, saving works and notifications are not offered. */
export type PushConfig = { city: string; vapidKey?: string };

export const useDeviceData = () => useSyncExternalStore(subscribeToDeviceData, readDeviceData, emptyDeviceData);
export const usePushState = () => useSyncExternalStore(subscribeToPushState, readPushState, loadingPushState);

export const pushErrorMessage = (error: unknown) =>
  error instanceof PushError ? error.message : "Não foi possível ativar as notificações agora.";

/** Changes what is on the device and, on the first thing saved or followed, asks for permission to notify. */
export function useDeviceChange({ city, vapidKey }: PushConfig) {
  const pushState = usePushState();
  const [error, setError] = useState("");
  const [isFirst, setIsFirst] = useState(false);

  const change = async (update: (data: DeviceData) => DeviceData) => {
    setError("");
    const before = readDeviceData();
    try {
      updateDeviceData(update);
    } catch {
      setError("Este navegador não deixa o Borali guardar dados. Verifique se não está numa janela anônima.");
      return;
    }
    const count = (data: DeviceData) => data.savedEvents.length + data.followedCategories.length;
    const first = count(before) === 0 && count(readDeviceData()) > 0;
    setIsFirst(first);
    try {
      if (first && vapidKey && canAskPermission()) await enablePush({ city, vapidKey });
      else await syncDevice(city);
    } catch (error) {
      // The change is on the device; the server hears about it on the next visit.
      console.error(error);
      if (first) setError(pushErrorMessage(error));
    }
  };

  return { change, error, showInstall: isFirst && !!vapidKey && pushState === "ios-install" };
}
