import type { Relogio } from "@/lib/relogio";

export function relogioFalso(instante: string): Relogio {
  return { agora: () => new Date(instante) };
}
