"use client";

import { useEffect } from "react";
import { keepAgenda } from "@/lib/offline-client";

export function KeepAgenda({ city }: { city: string }) {
  useEffect(() => {
    keepAgenda(city).catch(console.error);
  }, [city]);
  return null;
}
