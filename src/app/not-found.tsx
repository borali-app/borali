import Link from "next/link";

export default function NotFound() {
  return (
    <main>
      <h1>Página não encontrada</h1>
      <p>Este endereço não existe ou o Evento saiu da agenda.</p>
      <p>
        <Link href="/">Ver a agenda</Link>
      </p>
    </main>
  );
}
