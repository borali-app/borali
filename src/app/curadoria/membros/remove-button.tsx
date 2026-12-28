"use client";

import { useState, useTransition } from "react";
import { remove } from "./actions";

export function RemoveButton({ email }: { email: string }) {
  const [error, setError] = useState<string>();
  const [removing, startRemoving] = useTransition();
  const onClick = () => {
    if (!confirm(`Remover o acesso de ${email}? Vale na hora.`)) return;
    startRemoving(async () => setError((await remove(email)).error));
  };
  return (
    <>
      <button type="button" onClick={onClick} disabled={removing} aria-label={`Remover o acesso de ${email}`}>
        Remover acesso
      </button>
      {error && <span role="alert"> {error}</span>}
    </>
  );
}
