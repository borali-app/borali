import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Política de privacidade",
  description: "Que dados o Borali guarda, para quê e por quanto tempo.",
};

const CONTACT = "contato@eiborali.com.br";

export default function Privacy() {
  return (
    <main>
      <h1>Política de privacidade</h1>
      <p>Última atualização: 30 de dezembro de 2026.</p>
      <p>
        O Borali é uma agenda cultural aberta: dá para usar tudo sem conta e sem informar quem você é. Não vendemos dados,
        não mostramos anúncios e não usamos cookies de rastreamento.
      </p>

      <h2>O que fica só no seu aparelho</h2>
      <ul>
        <li>os Eventos que você salvou e as Categorias que você segue;</li>
        <li>cópias da agenda e dos Eventos salvos, para abrir sem internet;</li>
        <li>a Cidade que você escolheu;</li>
        <li>registros técnicos, como o de que o app já foi instalado.</li>
      </ul>
      <p>
        Ao abrir a lista de Salvos, o aparelho pede ao servidor os dados desses Eventos, sem que o pedido seja guardado.
        Para apagar tudo isso, limpe os dados do site no navegador ou desinstale o app.
      </p>

      <h2>Se você ativar as notificações</h2>
      <p>Para enviar os avisos que você pediu, guardamos no servidor, sem nome nem e-mail:</p>
      <ul>
        <li>o endereço de notificação que o seu navegador cria para este aparelho e as chaves que protegem as mensagens;</li>
        <li>a Cidade, os Eventos salvos e as Categorias seguidas;</li>
        <li>quando as notificações foram ativadas, o último uso e quais avisos já foram enviados.</li>
      </ul>
      <p>
        As mensagens chegam cifradas, pelo serviço do seu navegador (Google, Apple, Mozilla ou Microsoft). Tudo é apagado
        quando você desativa as notificações em Salvos ou depois de 90 dias sem abrir o Borali neste aparelho.
      </p>

      <h2>Visitas e segurança</h2>
      <ul>
        <li>
          <strong>Contagem de visitas:</strong> usamos o Umami, sem cookies. Ele recebe a página visitada, o site de onde
          você veio, o idioma e o tipo de aparelho e de navegador, e calcula uma localização aproximada a partir do
          endereço IP, que não entra nos registros de visitas. Os dados ficam lá por 6 meses. Se o seu navegador pede para
          não ser rastreado, a visita não é contada.
        </li>
        <li>
          <strong>Proteção contra abusos:</strong> ao entrar, usar as notificações ou pedir uma página de
          Produtor, contamos os pedidos de cada endereço IP. Ele é guardado embaralhado, de um jeito que não permite lê-lo, e apagado em até dois dias.
        </li>
        <li>
          <strong>Sugestão de Cidade:</strong> na página de escolha, sugerimos a Cidade mais próxima do lugar aproximado
          que a hospedagem calcula pelo endereço IP. Esse lugar não é guardado, e não pedimos a localização do aparelho.
        </li>
        <li>
          <strong>Hospedagem:</strong> como em qualquer site, a Vercel, que hospeda o Borali, recebe o endereço IP e pode
          mantê-lo por um tempo nos registros técnicos dela.
        </li>
      </ul>

      <h2>Sites de outras pessoas</h2>
      <p>
        Alguns flyers são carregados do site onde foram publicados, que recebe o seu endereço IP. Os botões de mapa,
        transporte, ingresso, agenda e compartilhamento abrem serviços com políticas próprias.
      </p>

      <h2>Artistas, produtores e perfis do Instagram</h2>
      <p>
        A agenda é montada com o que os próprios organizadores publicam: imagens e legendas de posts públicos, nomes de
        artistas e produtores, redes e contatos divulgados. O Google Gemini ajuda a ler os posts, e uma pessoa revisa cada
        Evento. As imagens publicadas são apagadas 7 dias depois que o Evento termina; o post original fica guardado sem
        acesso público, como registro da fonte. Se algo sobre você não deveria estar aqui, peça a correção ou a retirada.
      </p>

      <h2>Curadores, Admins e Produtores culturais</h2>
      <p>
        Quem cuida da agenda ou da página de um Produtor cultural entra, por convite, com e-mail ou com a conta Google. Guardamos o e-mail, o nome e a foto que o Google
        informa, as Cidades ou páginas de que a pessoa cuida e um cookie que mantém a sessão aberta. A tela de entrada e o pedido de
        página usam o Turnstile, da Cloudflare, para barrar robôs. O acesso é apagado a pedido.
      </p>

      <p>
        Quem cuida da página de um Produtor cultural recebe um e-mail por mês, com o convite para enviar a programação. Todo
        e-mail traz um link para desligar esse lembrete, sem precisar entrar. Guardamos o mês do último envio e a escolha de
        não receber, até a pessoa deixar de cuidar de páginas.
      </p>

      <p>
        Quem pede para cuidar de uma página informa nome, e-mail e uma rede social, que só os Curadores da Cidade veem, para
        conferir o pedido. Se ele é aprovado, fica só o e-mail, como conta. Se é recusado, tudo é apagado em 30 dias; sem
        resposta, em 90 dias.
      </p>

      <p>
        Quando um Produtor cultural envia um Evento, guardamos também o e-mail de quem enviou, a data e a versão dos{" "}
        <Link href="/termos">termos de uso</Link> aceita. O e-mail não aparece para o público. As imagens ficam em área
        privada até a Revisão; se o envio é recusado, elas são apagadas.
      </p>

      <h2>Quem processa os dados</h2>
      <p>
        Vercel (hospedagem), Supabase (banco de dados e login), Umami (visitas), Cloudflare (proteção contra robôs), Resend
        (envio de e-mails) e Google (leitura dos posts, busca de Locais e login). Essas empresas podem processar dados fora do Brasil.
      </p>

      <h2>Seus direitos</h2>
      <p>
        A Lei Geral de Proteção de Dados (LGPD) garante que você saiba que dados temos sobre você e peça cópia, correção ou
        exclusão. As notificações dependem do seu consentimento, que você retira quando quiser, em Salvos. A contagem de
        visitas e a proteção contra abusos se baseiam no legítimo interesse de manter o serviço funcionando.
      </p>
      <p>
        Para qualquer pedido ou dúvida, escreva para <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
      <p>Se esta política mudar, a data no início desta página muda também.</p>
      <p>
        <Link href="/">Voltar à agenda</Link>
      </p>
    </main>
  );
}
