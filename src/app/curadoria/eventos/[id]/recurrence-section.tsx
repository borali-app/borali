"use client";

import { startTransition, useActionState } from "react";
import type { Recurrence } from "@/use-cases/recurrence";
import { formatRecurrence, frequencyLabel } from "@/lib/recurrence";
import { endRecurrence, pauseRecurrence, saveRecurrence, type RecurrenceFormState } from "../actions";

type Props = {
  id: number;
  recurrence: Recurrence | null;
  /** In the City's wall-clock time: where a new Recurrence starts from. */
  lastSession: { start: string; end: string | null } | null;
};

export function RecurrenceSection({ id, recurrence, lastSession }: Props) {
  const [state, run, running] = useActionState<RecurrenceFormState, () => Promise<RecurrenceFormState>>(
    (_, action) => action(),
    {},
  );
  const start = recurrence ? `${recurrence.startDay}T${recurrence.startTime}` : lastSession?.start;
  const end = recurrence ? endOf(recurrence) : lastSession?.end;

  return (
    <section aria-label="Recorrência">
      <h2>Recorrência</h2>
      {recurrence ? (
        <>
          <p>
            {formatRecurrence(recurrence)}.{recurrence.isPaused && <strong> Pausada: sem próximas datas.</strong>}
          </p>
          <p>
            <button
              type="button"
              disabled={running}
              onClick={() => startTransition(() => run(() => pauseRecurrence(id, !recurrence.isPaused)))}
            >
              {recurrence.isPaused ? "Retomar" : "Pausar"}
            </button>{" "}
            <button
              type="button"
              disabled={running}
              onClick={() => startTransition(() => run(() => endRecurrence(id)))}
            >
              Encerrar hoje
            </button>
          </p>
          <p>Pausar ou encerrar tira as próximas datas da agenda. As que já passaram ficam.</p>
        </>
      ) : (
        <p>Este Evento não se repete.</p>
      )}
      {state.error && <p role="alert">{state.error}</p>}
      <details>
        <summary>{recurrence ? "Mudar a Recorrência" : "Repetir este Evento"}</summary>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            const input = new FormData(event.currentTarget);
            startTransition(() => run(() => saveRecurrence(id, {}, input)));
          }}
        >
          <label>
            Frequência
            <select name="frequency" defaultValue={recurrence?.frequency ?? "weekly"}>
              {Object.entries(frequencyLabel).map(([frequency, label]) => (
                <option key={frequency} value={frequency}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Primeira Sessão
            <input name="start" type="datetime-local" required defaultValue={start} />
          </label>
          <label>
            Fim da primeira Sessão (opcional)
            <input name="end" type="datetime-local" defaultValue={end ?? undefined} />
          </label>
          <label>
            Repetir até (opcional)
            <input name="until" type="date" defaultValue={recurrence?.until ?? undefined} />
          </label>
          <p>
            As datas dos próximos 60 dias entram na agenda, e as seguintes são criadas todo dia. Mudar a frequência ou o
            horário refaz as próximas datas; para tirar ou mudar só uma, use “Mudar as Sessões”, abaixo.
          </p>
          <button type="submit" disabled={running}>
            {running ? "Salvando…" : "Salvar Recorrência"}
          </button>
        </form>
      </details>
    </section>
  );
}

function endOf({ startDay, startTime, endTime }: Recurrence): string | null {
  if (!endTime) return null;
  const nextDay = new Date(Date.parse(`${startDay}T00:00Z`) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return `${endTime > startTime ? startDay : nextDay}T${endTime}`;
}
