"use client";

import { startTransition, useActionState, useState } from "react";
import { POST_IMAGES_LIMIT } from "@/use-cases/images";
import type { CuratedCity } from "@/use-cases/members";
import { pastePost, type PostFormState } from "./actions";
import { shrinkImages } from "../../shrink-images";

export function PostForm({ cities, initialCity }: { cities: CuratedCity[]; initialCity: string }) {
  const [state, submit, submitting] = useActionState<PostFormState, FormData>(pastePost, {});
  const [preparing, setPreparing] = useState(false);
  const [imageError, setImageError] = useState<string>();
  const busy = preparing || submitting;
  const error = imageError ?? state.error;
  return (
    <form
      className="form"
      onSubmit={async (event) => {
        // Without the action prop, React does not clear the fields when the server returns an error.
        event.preventDefault();
        const input = new FormData(event.currentTarget);
        const files = (input.getAll("images") as File[]).filter((file) => file.size > 0);
        input.delete("images");
        setImageError(undefined);
        setPreparing(true);
        try {
          for (const image of await shrinkImages(files)) input.append("images", image);
        } catch {
          setImageError("Não consegui ler uma das imagens. Use JPG, PNG ou WebP.");
          return;
        } finally {
          setPreparing(false);
        }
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
        Imagens do post (JPG, PNG ou WebP; todas, se for carrossel; opcional para perfil Business ou Creator)
        <input
          name="images"
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => {
            const { files } = event.currentTarget;
            event.currentTarget.setCustomValidity(
              files && files.length > POST_IMAGES_LIMIT ? `Escolha até ${POST_IMAGES_LIMIT} imagens.` : "",
            );
          }}
        />
      </label>
      <label>
        Legenda do post
        <textarea name="caption" rows={8} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        {busy ? "Extraindo Rascunhos…" : "Extrair Rascunhos"}
      </button>
    </form>
  );
}
