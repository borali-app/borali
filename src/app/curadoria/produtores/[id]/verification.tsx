"use client";

import { useState, useTransition } from "react";
import { verifyProducer } from "../actions";

export function Verification({ producerId, verified }: { producerId: number; verified: boolean }) {
  const [error, setError] = useState<string>();
  const [changing, startChanging] = useTransition();
  const change = () => {
    if (!verified && !confirm("Os Eventos enviados por este Produtor vão direto para a agenda, sem Revisão. Confirmar?")) return;
    startChanging(async () => setError((await verifyProducer(producerId, !verified)).error));
  };
  return (
    <section aria-labelledby="verification">
      <h2 id="verification">Produtor verificado</h2>
      <p>
        {verified
          ? "Verificado: o que este Produtor envia entra na agenda sem Revisão. Dá para retirar do ar em editar Eventos."
          : "Não verificado: o que este Produtor envia passa pela Revisão. Marque só quem você conhece e confia."}
      </p>
      <button type="button" onClick={change} disabled={changing}>
        {verified ? "Tirar a verificação" : "Marcar como verificado"}
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
