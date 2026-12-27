"use client";

import { useEffect } from "react";
import { syncDeviceDaily } from "@/lib/push-client";

export function PushSync({ city }: { city: string }) {
  useEffect(() => {
    syncDeviceDaily(city).catch(console.error);
  }, [city]);
  return null;
}
