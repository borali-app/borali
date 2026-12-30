import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { currentMember } from "@/lib/session";

export const metadata: Metadata = { title: "Tema visual", robots: { index: false } };

const blocks = [
  { className: "on-brand", name: "Marca", use: "cabeçalho e ação principal" },
  { className: "on-highlight", name: "Destaque", use: "Eventos de hoje e avisos" },
  { className: "on-accent", name: "Apoio", use: "alternar blocos, foco e caixas marcadas" },
  { className: "on-strong", name: "Contraste", use: "o que está ligado, como um Evento salvo" },
];

/** Every piece of the theme in one screen, to see the effect of a change in theme.css. */
export default function Theme() {
  return (
    <main>
      <Suspense fallback={<p>Carregando…</p>}>
        <Pieces />
      </Suspense>
    </main>
  );
}

async function Pieces() {
  await currentMember();
  return (
    <>
      <p>
        <Link href="/curadoria">Curadoria</Link>
      </p>
      <h1>Tema visual</h1>
      <p>As peças que as telas usam. Para mudar cores, letras e espaços, edite src/app/theme.css.</p>
      <h2>Cores</h2>
      {blocks.map(({ className, name, use }) => (
        <p key={className} className={`swatch ${className}`}>
          <strong>{name}</strong>: {use}
        </p>
      ))}
      <h2>Títulos</h2>
      <h1>Hoje tem coco</h1>
      <h2>Programação da São João</h2>
      <h3>Ação, maracatu e poesia</h3>
      <p>
        Texto comum, com um <a href="#botoes">link</a> e um{" "}
        <strong className="status status-cancelled">aviso de atenção</strong>.
      </p>
      <h2 id="botoes">Botões</h2>
      <div className="actions">
        <button type="button" className="primary">
          Ação principal
        </button>
        <button type="button">Ação comum</button>
        <button type="button" aria-pressed="true">
          Ligado
        </button>
        <button type="button" disabled>
          Indisponível
        </button>
      </div>
      <h2>Formulário</h2>
      <div className="form">
        <label>
          Campo de texto
          <input placeholder="Exemplo" />
        </label>
        <label>
          Lista
          <select>
            <option>Primeira opção</option>
          </select>
        </label>
        <fieldset>
          <legend>Opções</legend>
          <label className="option">
            <input type="checkbox" defaultChecked /> Marcada
          </label>
          <label className="option">
            <input type="checkbox" /> Desmarcada
          </label>
        </fieldset>
      </div>
      <h2>Destaque</h2>
      <section className="highlight" aria-label="Exemplo de destaque">
        <h2>Eventos de hoje</h2>
        <p>Um bloco que se separa do resto da página.</p>
      </section>
    </>
  );
}
