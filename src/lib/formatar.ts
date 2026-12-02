import type { StatusDoEvento } from "@/casos-de-uso/consultar-agenda";

export function formatarDataHora(instante: Date, fusoHorario: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: fusoHorario,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(instante);
}

export function formatarLocal(local: { nome: string; municipio: string | null }): string {
  return local.municipio ? `${local.nome}, ${local.municipio}` : local.nome;
}

export const nomeDoStatus: Record<StatusDoEvento, string> = {
  confirmado: "Confirmado",
  adiado: "Adiado",
  cancelado: "Cancelado",
};
