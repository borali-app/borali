import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sem conexão",
};

export default function SemConexao() {
  return (
    <main>
      <h1>Sem conexão</h1>
      <p>Você está offline. Assim que a internet voltar, a agenda é atualizada.</p>
    </main>
  );
}
