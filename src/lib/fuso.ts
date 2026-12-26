const deslocamento = (instante: number, fusoHorario: string): number => {
  const nome = new Intl.DateTimeFormat("en-US", { timeZone: fusoHorario, timeZoneName: "longOffset" })
    .formatToParts(instante)
    .find((parte) => parte.type === "timeZoneName")!.value;
  const [, sinal, horas, minutos] = /GMT([+-])?(\d{2})?:?(\d{2})?/.exec(nome)!;
  const total = Number(horas ?? 0) * 60 + Number(minutos ?? 0);
  return (sinal === "-" ? -total : total) * 60_000;
};

/** Converte um horário de parede ("2026-12-05T20:00") no fuso da Cidade em instante. */
export function instanteNoFuso(horario: string, fusoHorario: string): Date {
  const comoUtc = Date.parse(`${horario}Z`);
  if (Number.isNaN(comoUtc)) throw new RangeError(`Horário inválido: ${horario}`);
  const primeiro = comoUtc - deslocamento(comoUtc, fusoHorario);
  return new Date(comoUtc - deslocamento(primeiro, fusoHorario));
}

/** O inverso de instanteNoFuso: o horário de parede ("2026-12-05T20:00") de um instante na Cidade. */
export function horarioNoFuso(instante: Date, fusoHorario: string): string {
  return instante
    .toLocaleString("sv-SE", { timeZone: fusoHorario, dateStyle: "short", timeStyle: "short" })
    .replace(" ", "T");
}
