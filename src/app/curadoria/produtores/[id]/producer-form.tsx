"use client";

import { startTransition, useActionState } from "react";
import type { Producer } from "@/use-cases/producers";
import { saveProducer, type ProducerFormState } from "../actions";

export function ProducerForm({ producer }: { producer: Producer }) {
  const [state, submit, submitting] = useActionState<ProducerFormState, FormData>(
    saveProducer.bind(null, producer.id),
    {},
  );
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
        <input name="name" required defaultValue={producer.name} />
      </label>
      <label>
        Produtora (opcional)
        <input name="company" defaultValue={producer.company ?? ""} />
      </label>
      <label>
        Redes (uma por linha, opcional)
        <textarea
          name="socials"
          rows={3}
          placeholder="@perfil ou https://…"
          defaultValue={producer.socials?.join("\n")}
        />
      </label>
      <p>Vale para a página do Produtor e para todos os Eventos dele.</p>
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={submitting}>
        {submitting ? "Salvando…" : "Salvar"}
      </button>
    </form>
  );
}
