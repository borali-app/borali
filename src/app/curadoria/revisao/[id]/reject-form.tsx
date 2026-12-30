import type { Draft } from "@/use-cases/review";
import { reject } from "../actions";

export function RejectForm({ draft, missingReason }: { draft: Draft; missingReason: boolean }) {
  return (
    <form action={reject.bind(null, draft.id, draft.city)} className="form">
      {draft.origin.type === "submission" && (
        <label>
          Motivo da recusa (o Produtor vai ler)
          <textarea name="reason" rows={3} required maxLength={1000} />
        </label>
      )}
      {missingReason && <p role="alert">Escreva o motivo da recusa.</p>}
      <button type="submit" className="plain">
        {draft.origin.type === "submission" && draft.origin.change ? "Recusar mudança" : "Rejeitar Rascunho"}
      </button>
    </form>
  );
}
