"use client";

import { createContext, use, useId, useState, useTransition, type ReactNode } from "react";
import { approveRequest, declineRequest } from "./actions";

type Page = { id: number; name: string; verified: boolean };

const ShowResult = createContext<(message: string) => void>(() => {});

/** The request leaves the list once decided: what happened is told above it. */
export function Result({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  return (
    <ShowResult value={setMessage}>
      {message && <p role="status">{message}</p>}
      {children}
    </ShowResult>
  );
}

export function Decision({
  id,
  email,
  producerName,
  producer,
  pages,
  isDeclined,
}: {
  id: number;
  email: string;
  producerName: string;
  producer: Page | null;
  /** The City's Producers: a "new" page may already exist. */
  pages: Page[];
  isDeclined: boolean;
}) {
  const showResult = use(ShowResult);
  const sameName = pages.find(({ name }) => name.toLowerCase() === producerName.toLowerCase());
  const [chosen, setChosen] = useState(producer?.id ?? sameName?.id ?? null);
  const [error, setError] = useState<string>();
  const [deciding, startDeciding] = useTransition();
  const hint = useId();
  const page = pages.find((other) => other.id === chosen);

  const decide = (action: () => Promise<{ message?: string; error?: string }>) =>
    startDeciding(async () => {
      const result = await action();
      setError(result.error);
      if (result.message) showResult(result.message);
    });

  return (
    <div className="form">
      {!producer && (
        <label>
          Dar acesso a
          <select
            value={chosen ?? ""}
            onChange={(event) => setChosen(event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">Página nova: {producerName}</option>
            {pages.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {page?.verified && (
        <p id={hint}>
          <strong>{page.name} é um Produtor verificado:</strong> quem entrar publica Eventos direto, sem Revisão.
        </p>
      )}
      <ul className="actions">
        <li>
          <button
            type="button"
            className="primary"
            disabled={deciding}
            aria-label={`Aprovar o pedido de ${email} para ${producerName}`}
            aria-describedby={page?.verified ? hint : undefined}
            onClick={() => {
              const target = page ? `à página de ${page.name}` : `a uma página nova, ${producerName}`;
              if (confirm(`Dar a ${email} acesso ${target}?`)) decide(() => approveRequest(id, chosen));
            }}
          >
            Aprovar
          </button>
        </li>
        {!isDeclined && (
          <li>
            <button
              type="button"
              disabled={deciding}
              aria-label={`Recusar o pedido de ${email} para ${producerName}`}
              onClick={() => decide(() => declineRequest(id))}
            >
              Recusar
            </button>
          </li>
        )}
      </ul>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
