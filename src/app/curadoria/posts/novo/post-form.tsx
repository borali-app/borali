"use client";

import { startTransition, useActionState } from "react";
import { FLYER_SIZE_LIMIT } from "@/use-cases/images";
import type { CuratedCity } from "@/use-cases/members";
import { pastePost, type PostFormState } from "./actions";

export function PostForm({ cities, initialCity }: { cities: CuratedCity[]; initialCity: string }) {
  const [state, submit, submitting] = useActionState<PostFormState, FormData>(pastePost, {});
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
      {cities.length > 1 ? (
        <label>
          Cidade
          <select name="city" defaultValue={initialCity}>
            {cities.map((city) => (
              <option key={city.slug} value={city.slug}>
                {city.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="city" value={initialCity} />
      )}
      <label>
        Link do post
        <input name="link" type="url" required placeholder="https://www.instagram.com/p/…" />
      </label>
      <label>
        Perfil que publicou (@)
        <input name="profile" required placeholder="@perfil" />
      </label>
      <label>
        Flyer (JPG, PNG ou WebP, até 4 MB; opcional para perfil Business ou Creator)
        <input
          name="flyer"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            // Above the limit, the request does not even reach the server to get the error back.
            const flyer = event.currentTarget.files?.[0];
            event.currentTarget.setCustomValidity(
              flyer && flyer.size > FLYER_SIZE_LIMIT ? "O flyer pode ter até 4 MB." : "",
            );
          }}
        />
      </label>
      <label>
        Legenda do post
        <textarea name="caption" rows={8} />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={submitting}>
        {submitting ? "Extraindo Rascunhos…" : "Extrair Rascunhos"}
      </button>
    </form>
  );
}
