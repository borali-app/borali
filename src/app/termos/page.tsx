import type { Metadata } from "next";
import Link from "next/link";
import { TERMS_VERSION } from "@/lib/terms";

export const metadata: Metadata = {
  title: "Termos de uso para Produtores culturais",
  description: "O que vale para quem envia Eventos ao Borali.",
};

const CONTACT = "contato@eiborali.com.br";

/** When the text changes, change TERMS_VERSION too. */
export default function Terms() {
  return (
    <main>
      <h1>Termos de uso para Produtores culturais</h1>
      <p>Versão de {TERMS_VERSION.split("-").reverse().join("/")}.</p>
      <p>Valem para quem tem uma Conta de Produtor e envia Eventos ao Borali. Consultar a agenda não exige aceite.</p>

      <h2>O que você envia</h2>
      <ul>
        <li>Os dados do Evento precisam ser verdadeiros, e você precisa poder falar em nome de quem o realiza.</li>
        <li>
          Você precisa ter o direito de usar o flyer e as outras imagens, inclusive as fotos de pessoas que aparecem neles.
        </li>
        <li>Se algo mudar, como data, Local ou cancelamento, avise assim que souber, pela sua página de Produtor.</li>
      </ul>

      <h2>O que o Borali faz com o envio</h2>
      <ul>
        <li>Você continua dono do conteúdo e autoriza o Borali a mostrá-lo de graça na agenda e nas notificações.</li>
        <li>
          Os envios passam pela Revisão de um Curador, que pode corrigir ou recusar. Na recusa, você vê o motivo.
        </li>
        <li>
          O Borali pode marcar um Produtor como verificado: os Eventos dele e as mudanças que fizer neles entram na agenda sem Revisão. Essa marca pode ser
          retirada a qualquer momento.
        </li>
        <li>
          Um Curador pode corrigir ou retirar do ar qualquer Evento, mesmo depois de publicado.
        </li>
        <li>Na Revisão, enviar não garante publicação nem prazo. Mande com pelo menos 5 dias de antecedência.</li>
        <li>As imagens são apagadas 7 dias depois da última Sessão.</li>
      </ul>

      <h2>O que não entra</h2>
      <p>
        Conteúdo ilegal, discriminatório, enganoso ou que não seja um Evento cultural. O acesso de quem insistir pode ser
        removido.
      </p>

      <h2>Responsabilidade</h2>
      <p>
        O Borali divulga Eventos, mas não os realiza nem vende ingressos. A realização, os preços e a segurança são de
        responsabilidade de quem produz.
      </p>

      <h2>Mudanças e contato</h2>
      <p>
        Se estes termos mudarem, você verá e aceitará a versão nova no próximo envio. Dúvidas e pedidos de retirada:{" "}
        <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. Sobre os seus dados, veja a{" "}
        <Link href="/privacidade">política de privacidade</Link>.
      </p>
    </main>
  );
}
