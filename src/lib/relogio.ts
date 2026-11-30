export type Relogio = {
  agora(): Date;
};

export const relogioDoSistema: Relogio = {
  agora: () => new Date(),
};
