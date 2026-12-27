/** The installed app has its own storage: what was saved in Safari does not go along. */
export function InstallInstructions() {
  return (
    <div role="status">
      <p>No iPhone e no iPad, as notificações só funcionam com o Borali instalado:</p>
      <ol>
        <li>Toque em Compartilhar no navegador.</li>
        <li>Escolha “Adicionar à Tela de Início”.</li>
        <li>Abra o Borali pelo ícone e salve seus Eventos por lá. O que você salvou aqui não vai junto.</li>
      </ol>
    </div>
  );
}
