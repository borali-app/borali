"use client";

import type { FormEvent } from "react";
import {
  EventOnlyChanges,
  Field,
  Kinds,
  MoreFields,
  Sessions,
  useEventSubmit,
  type CurrentEvent,
  type InitialValues,
} from "@/app/curadoria/eventos/novo/event-form";
import { TERMS_VERSION } from "@/lib/terms";

/** What makes the people who saved the Event get a notice. */
const NOTIFIED = ["status", "sessions", "venue"];

export function ChangeForm({
  send,
  cityName,
  formats,
  categories,
  initial,
  current,
  takesEffectAtOnce,
}: {
  send: (state: { error?: string }, form: FormData) => Promise<{ error?: string }>;
  cityName: string;
  formats: string[];
  categories: string[];
  initial: InitialValues;
  current: CurrentEvent;
  takesEffectAtOnce: boolean;
}) {
  const { onSubmit, busy, error } = useEventSubmit(send);
  const confirmAndSubmit = (event: FormEvent<HTMLFormElement>) => {
    const notifies = new FormData(event.currentTarget).getAll("apply").some((field) => NOTIFIED.includes(String(field)));
    const warning = notifies ? " Quem salvou este Evento pode receber um aviso agora, e não dá para cancelá-lo." : "";
    if (takesEffectAtOnce && !confirm(`Publicar as mudanças?${warning}`)) {
      event.preventDefault();
      return;
    }
    void onSubmit(event);
  };
  return (
    <form className="form" onSubmit={confirmAndSubmit}>
      <EventOnlyChanges current={current} />
      <Field field="title" name="o título" current={current}>
        <label>
          Título
          <input name="title" required maxLength={300} defaultValue={initial.title} />
        </label>
      </Field>
      <Field field="description" name="a descrição" current={current}>
        <label>
          Descrição
          <textarea name="description" rows={5} required maxLength={5000} defaultValue={initial.description} />
        </label>
      </Field>
      <Kinds formats={formats} categories={categories} initial={initial} current={current} />
      <Field field="venue" name="o Local de todas as Sessões" current={current}>
        <label>
          Nome do Local
          <input name="venue-name" required maxLength={300} />
        </label>
        <label>
          Endereço (rua, número, bairro e município)
          <input name="venue-address" required maxLength={300} />
        </label>
      </Field>
      <Field field="sessions" name="as Sessões" current={current}>
        <Sessions cityName={cityName} initial={initial.sessions} />
      </Field>
      <MoreFields initial={initial} current={current} />
      <label className="option">
        <input type="checkbox" name="terms" value={TERMS_VERSION} required /> Li e aceito os{" "}
        <a href="/termos" target="_blank">
          termos de uso
        </a>
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>
        {busy ? "Enviando…" : takesEffectAtOnce ? "Publicar mudanças" : "Enviar mudanças para Revisão"}
      </button>
    </form>
  );
}
