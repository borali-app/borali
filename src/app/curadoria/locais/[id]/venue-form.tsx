"use client";

import { startTransition, useActionState } from "react";
import { venueAccessibilityFeatures } from "@/use-cases/extract-drafts";
import type { Venue } from "@/use-cases/venues";
import { saveVenue, type VenueFormState } from "../actions";

export function VenueForm({ venue, regions }: { venue: Venue; regions: string[] }) {
  const [state, submit, submitting] = useActionState<VenueFormState, FormData>(saveVenue.bind(null, venue.id), {});
  return (
    <form
      className="form"
      onSubmit={(event) => {
        // Without the action prop, React does not clear the fields when the server returns an error.
        event.preventDefault();
        const input = new FormData(event.currentTarget);
        startTransition(() => submit(input));
      }}
    >
      <label>
        Nome
        <input name="name" required defaultValue={venue.name} />
      </label>
      <label>
        Endereço
        <input name="address" defaultValue={venue.address ?? ""} />
      </label>
      <label>
        Município
        <input name="municipality" required defaultValue={venue.municipality} />
      </label>
      <label>
        Região
        <select name="region" defaultValue={venue.region ?? ""}>
          <option value="">Sem Região</option>
          {regions.map((region) => (
            <option key={region}>{region}</option>
          ))}
        </select>
      </label>
      <label>
        Latitude
        <input name="latitude" inputMode="text" defaultValue={venue.latitude ?? ""} />
      </label>
      <label>
        Longitude
        <input name="longitude" inputMode="text" defaultValue={venue.longitude ?? ""} />
      </label>
      <fieldset>
        <legend>Acessibilidade do Local (nada marcado: não informado)</legend>
        {venueAccessibilityFeatures.map((feature) => (
          <label key={feature} className="option">
            <input
              type="checkbox"
              name="accessibility"
              value={feature}
              defaultChecked={venue.accessibility?.includes(feature)}
            />{" "}
            {feature}
          </label>
        ))}
      </fieldset>
      <p>Vale para todos os Eventos neste Local.</p>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={submitting}>
        {submitting ? "Salvando…" : "Salvar"}
      </button>
    </form>
  );
}
