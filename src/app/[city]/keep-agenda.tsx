"use client";

import { useEffect } from "react";
import { rememberCity, readChosenCity } from "@/lib/chosen-city";
import { keepAgenda } from "@/lib/offline-client";

export function KeepAgenda({ city }: { city: string }) {
  useEffect(() => {
    // Who came straight to an agenda is not asked for the City later.
    if (!readChosenCity()) rememberCity(city);
    keepAgenda(city).catch(console.error);
  }, [city]);
  return null;
}
