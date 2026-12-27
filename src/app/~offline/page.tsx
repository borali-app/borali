import type { Metadata } from "next";
import { KeptPages } from "./kept-pages";

export const metadata: Metadata = {
  title: "Sem conexão",
};

export default function Offline() {
  return (
    <main>
      <h1>Sem conexão</h1>
      <p>Esta página não está guardada neste aparelho. Abra de novo quando a internet voltar.</p>
      <KeptPages />
    </main>
  );
}
