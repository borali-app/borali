"use client";

import { useActionState, useState, useTransition } from "react";
import type { Term, Vocabulary } from "@/use-cases/vocabulary";
import { add, remove, rename, type TermState } from "./term-actions";

export function TermList({ title, hint, list, terms }: { title: string; hint?: string; list: Vocabulary; terms: Term[] }) {
  const [state, submit, submitting] = useActionState<TermState, FormData>(add.bind(null, list), {});
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      {hint && <p>{hint}</p>}
      <ul className="queue" role="list">
        {terms.map((term) => (
          // The name in the key puts the saved one in the field.
          <TermRow key={`${term.id}/${term.name}`} list={list} term={term} />
        ))}
      </ul>
      <form action={submit}>
        <label>
          Incluir em {title} <input name="name" required maxLength={60} />
        </label>{" "}
        <button type="submit" disabled={submitting}>
          Incluir
        </button>
        {state.error && <p role="alert">{state.error}</p>}
      </form>
    </section>
  );
}

function TermRow({ list, term }: { list: Vocabulary; term: Term }) {
  const [renamed, submit, renaming] = useActionState<TermState, FormData>(rename.bind(null, list, term.id), {});
  const [removeError, setRemoveError] = useState<string>();
  const [removing, startRemoving] = useTransition();
  const error = renamed.error ?? removeError;
  const onRemove = () => {
    if (!confirm(`Excluir ${term.name}?`)) return;
    startRemoving(async () => setRemoveError((await remove(list, term.id)).error));
  };
  return (
    <li>
      <form action={submit}>
        <input name="name" required maxLength={60} defaultValue={term.name} aria-label={`Nome de ${term.name}`} />{" "}
        <button type="submit" disabled={renaming || removing} aria-label={`Salvar ${term.name}`}>
          Salvar
        </button>{" "}
        <button type="button" onClick={onRemove} disabled={renaming || removing} aria-label={`Excluir ${term.name}`}>
          Excluir
        </button>
        {error && <span role="alert"> {error}</span>}
      </form>
    </li>
  );
}
