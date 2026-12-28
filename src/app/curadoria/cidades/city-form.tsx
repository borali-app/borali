"use client";

import { useActionState } from "react";
import type { ManagedCity } from "@/use-cases/cities";
import { saveCity, type CityFormState } from "./actions";

export function CityForm({ city, timeZones }: { city: ManagedCity | null; timeZones: readonly string[] }) {
  const [state, submit, submitting] = useActionState<CityFormState, FormData>(saveCity.bind(null, city?.id ?? null), {});
  return (
    <form action={submit} className="form">
      <label>
        Nome
        <input name="name" required defaultValue={city?.name} />
      </label>
      <label>
        Endereço no site (como sao-paulo)
        <input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={city?.slug} />
      </label>
      <label>
        Fuso horário
        <select name="timeZone" required defaultValue={city?.timeZone ?? ""}>
          <option value="" disabled>
            Escolha
          </option>
          {timeZones.map((zone) => (
            <option key={zone} value={zone}>
              {zone.replace("America/", "").replace("_", " ")}
            </option>
          ))}
        </select>
      </label>
      <p>O endereço e o fuso não mudam mais depois que a Cidade aparece para o público ou tem Eventos.</p>
      <label>
        Coordenadas do centro, para sugerir a Cidade a quem está perto (como -5.79, -35.21)
        <input name="center" defaultValue={city?.center ? `${city.center.latitude}, ${city.center.longitude}` : ""} />
      </label>
      <label className="option">
        <input type="checkbox" name="isListed" defaultChecked={city?.isListed} /> Aparecer para o público na escolha de
        Cidade
      </label>
      <button type="submit" disabled={submitting}>
        {submitting ? "Salvando…" : "Salvar Cidade"}
      </button>
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  );
}
