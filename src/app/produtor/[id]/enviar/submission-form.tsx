"use client";

import { useState } from "react";
import { Kinds, MoreFields, Sessions, useEventSubmit } from "@/app/curadoria/eventos/novo/event-form";
import { isShortNotice, SHORT_NOTICE_DAYS } from "@/lib/short-notice";
import { TERMS_VERSION } from "@/lib/terms";

export function SubmissionForm({
  send,
  city,
  formats,
  categories,
  socials,
  publishesDirectly,
}: {
  send: (state: { error?: string }, form: FormData) => Promise<{ error?: string }>;
  city: { name: string; timeZone: string };
  formats: string[];
  categories: string[];
  socials: string[] | null;
  publishesDirectly: boolean;
}) {
  const { onSubmit, busy, error } = useEventSubmit(send);
  const [shortNotice, setShortNotice] = useState(false);
  return (
    <form
      className="form"
      onSubmit={onSubmit}
      onChange={(event) => {
        const starts = new FormData(event.currentTarget).getAll("start").map(String);
        setShortNotice(isShortNotice(starts, new Date(), city.timeZone));
      }}
    >
      <label>
        Título
        <input name="title" required maxLength={300} />
      </label>
      <label>
        Descrição
        <textarea name="description" rows={5} required maxLength={5000} />
      </label>
      <label>
        Flyer (JPG, PNG ou WebP, opcional)
        <input name="flyer-file" type="file" accept="image/jpeg,image/png,image/webp" />
      </label>
      <Kinds formats={formats} categories={categories} />
      <fieldset>
        <legend>Local</legend>
        <label>
          Nome do Local
          <input name="venue-name" required maxLength={300} />
        </label>
        <label>
          Endereço (rua, número, bairro e município)
          <input name="venue-address" required maxLength={300} />
        </label>
      </fieldset>
      <Sessions cityName={city.name} />
      <div aria-live="polite">
        {shortNotice && !publishesDirectly && (
          <p>
            Faltam menos de {SHORT_NOTICE_DAYS} dias para a primeira Sessão. Você pode enviar, mas talvez não dê tempo de
            revisar antes do Evento.
          </p>
        )}
      </div>
      <MoreFields mustInform initial={{ socials }} />
      <label className="option">
        <input type="checkbox" name="terms" value={TERMS_VERSION} required /> Li e aceito os{" "}
        <a href="/termos" target="_blank">
          termos de uso
        </a>
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        {busy ? "Enviando…" : publishesDirectly ? "Publicar Evento" : "Enviar para Revisão"}
      </button>
    </form>
  );
}
