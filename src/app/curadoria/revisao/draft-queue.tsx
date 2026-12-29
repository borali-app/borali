"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { rejectSelected } from "./actions";

export type QueueItem = { id: number; title: string; when: string; origin: string; isOver: boolean; canRejectTogether: boolean };

export function DraftQueue({ city, drafts }: { city: string; drafts: QueueItem[] }) {
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const [rejecting, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  // Those already rejected are no longer in the queue.
  const selected = drafts.filter(({ id }) => marked.has(id)).map(({ id }) => id);
  const over = drafts.filter(({ isOver, canRejectTogether }) => isOver && canRejectTogether).map(({ id }) => id);

  const toggle = (id: number) => {
    const next = new Set(marked);
    if (!next.delete(id)) next.add(id);
    setMarked(next);
  };
  const reject = () => {
    const what = selected.length === 1 ? "1 Rascunho" : `${selected.length} Rascunhos`;
    if (!confirm(`Rejeitar ${what}? Não dá para desfazer.`)) return;
    startTransition(async () => {
      setFailed(false);
      const result = await rejectSelected(city, selected);
      if (result?.failed) setFailed(true);
    });
  };

  return (
    <>
      <ul className="actions">
        {over.length > 0 && (
          <li>
            <button type="button" onClick={() => setMarked(new Set([...selected, ...over]))}>
              Marcar os que já passaram ({over.length})
            </button>
          </li>
        )}
        {selected.length > 0 && (
          <>
            <li>
              <button type="button" onClick={() => setMarked(new Set())}>
                Desmarcar todos
              </button>
            </li>
            <li>
              <button type="button" disabled={rejecting} onClick={reject}>
                {rejecting ? "Rejeitando…" : `Rejeitar marcados (${selected.length})`}
              </button>
            </li>
          </>
        )}
      </ul>
      {failed && <p role="alert">Não foi possível rejeitar os Rascunhos. Tente de novo.</p>}
      <ul className="queue">
        {drafts.map((draft) => (
          <li key={draft.id}>
            {/* A submission is rejected on its own screen, with a reason. */}
            {draft.canRejectTogether && (
              <input
                type="checkbox"
                aria-label={`Marcar ${draft.title}`}
                checked={marked.has(draft.id)}
                onChange={() => toggle(draft.id)}
              />
            )}{" "}
            <Link href={`/curadoria/revisao/${draft.id}`}>{draft.title}</Link>
            {" · "}
            {draft.when}
            {draft.isOver && " · já passou"}
            {" · "}
            {draft.origin}
          </li>
        ))}
      </ul>
    </>
  );
}
