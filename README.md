# Borali

Agregador de agendas culturais por cidade (começando por Natal/RN), em PWA com push notifications. Vocabulário em [GLOSSARY.md](./GLOSSARY.md); decisões arquiteturais em [docs/adr](./docs/adr).

## Decisões

- **Stack**: Next.js (App Router, TypeScript) + Serwist para PWA/service worker; Supabase (Postgres, auth, storage); Vercel, com jobs no Vercel Schedules; Web Push (VAPID) ([ADR 0002](./docs/adr/0002-nextjs-com-serwist.md)). Tudo em plano gratuito no início ([ADR 0005](./docs/adr/0005-planos-gratuitos-no-inicio.md)).
- **Cidade**: abrange a região metropolitana (Natal inclui Parnamirim, São Gonçalo do Amarante, Macaíba, Extremoz); Local guarda o município real; um Evento pertence a uma única Cidade.
- **Coleta**: Instagram Graph API (Business Discovery), uma vez por dia; "colar link" manual como fallback; sem scraping ([ADR 0001](./docs/adr/0001-coleta-via-business-discovery-sem-scraping.md)).
- **Mapa Cultural de Natal** (Cadastro cultural da Funcarte): entra no MVP se a Funcarte liberar acesso à API a tempo, sem bloquear o lançamento. Eventos viram Rascunhos (com Revisão e deduplicação); Espaços viram Locais pré-cadastrados, sincronizados periodicamente e corrigíveis pelo Curador; Agentes não geram páginas em massa: a página de Produtor é criada ao associar o Agente a um Evento, e o ID do Agente serve para a verificação.
- **Origem do Rascunho**: Post coletado, Envio de Produtor ou Importação do Cadastro cultural; o crédito no Evento segue a origem (Perfil-fonte, Produtor ou Mapa Cultural de Natal).
- **Extração**: LLM com visão lê todas as imagens do post (carrossel inclusive; vídeos ficam de fora) + legenda e gera Rascunhos; um Post coletado pode gerar vários, cada um com a imagem de onde saiu.
- **Deduplicação de coleta**: Posts coletados indexados pelo ID do Instagram com status `pending | processed | discarded`; coleta ignora IDs já vistos.
- **Revisão**: obrigatória para tudo, exceto Eventos e edições de Produtor verificado, publicados direto e moderados depois ([ADR 0004](./docs/adr/0004-produtor-verificado-publica-sem-revisao.md)). Curador aprova como novo Evento, duplicata ou Atualização, ou rejeita. Rascunho rejeitado é apagado; o Post fica `discarded` com dados mínimos, e a coleta não o traz de volta; o Curador pode colar o link de novo.
- **Papéis**: Admin (global: Cidades e Regiões, Categorias, Formatos, Curadores); Curador (por Cidade: Revisão e Perfis-fonte); Produtor cultural (fase 2; cadastro com nome, e-mail, telefone, CPF, CNPJ opcional e registro cultural opcional, que torna Produtor verificado); público sem conta. Login de Curador, Admin e Produtor: Google (principal, sem custo de e-mail) e magic link como alternativa para quem não tem conta Google.
- **Evento**: uma ou mais Sessões; Local via busca em mapa (Google Places) com fallback para texto livre; uma ou mais Categorias e exatamente um Formato, de listas globais; Status Confirmado/Adiado/Cancelado; encerrado sai da agenda e só é listado no arquivo do Curador e na página do Produtor, mas o link continua abrindo; as imagens dele são apagadas após 7 dias.
- **Campos do Evento**: título, descrição (inclui serviços extras), imagem/banner (JPG/PNG/WebP, ≤ 5 MB, ≥ 1080 px de largura; recomendado 1080×1350; cópia no nosso storage), gratuito sim/não + valor mínimo e máximo opcional, couvert artístico, link de ingresso, link de origem / redes sociais, Produtor cultural.
- **Obrigatoriedade**: campos obrigatórios valem no formulário do produtor; Rascunhos do Instagram aceitam "não informado" e o Curador completa.
- **Push**: Lembrete de Evento salvo às 8h do dia da Sessão (job diário); Resumo semanal quinta 18h, filtrado por Categorias seguidas; push em cancelamento/mudança de Sessão. Permissão pedida ao salvar o primeiro Evento ou seguir uma Categoria; no iOS, instruções de instalação antes.
- **Público**: Cidade escolhida no primeiro acesso (sugestão pela localização aproximada do IP) e lembrada no aparelho, na URL (`/natal`); lista cronológica com filtros hoje / fim de semana / Categoria / gratuito; offline com a última semana vista e Eventos salvos.
- **Crédito e permissão**: Evento mostra o Perfil-fonte e o link do post; Curador pede permissão por DM antes de ativar um Perfil-fonte; quem recusa não é coletado.
- **Recorrência**: Evento pode ter regra semanal/quinzenal/mensal (fim opcional) que gera Sessões; as Sessões são criadas por um job diário para os próximos 60 dias; Curador pausa/encerra, o que tira as próximas datas e mantém as passadas. Programação fixa de um Local = Evento recorrente.
- **Produtor cultural**: página própria (`/natal/produtores/1`) com seus Eventos por vir e encerrados desde o MVP; cadastrado e associado pelo Curador no Evento, que pode ter vários, só da mesma Cidade.
- **Filtros do MVP**: data, Categoria, gratuito/pago, Região (Zonas de Natal + municípios metropolitanos), classificação indicativa, infantil. Destaque "eventos de hoje"; "adicionar à agenda" (Google Calendar / .ics).
- **Campos extras do Evento**: Acessibilidade do Evento (Libras, audiodescrição, legendas, sessão relaxada/abafadores), programação com ordem/horário das atrações, imagem do layout do local, classificação indicativa (escolha única: L/10/12/14/16/18), espaço kids, estacionamento (gratuito no local, pago no local, conveniado, na rua, sem), contato.
- **Acessibilidade do Local**: acesso sem degraus/rampa, elevador, banheiro acessível, vagas PCD, piso tátil, assentos reservados; cadastrada no Local e exibida/filtrada junto com a do Evento. Ambas aceitam "não informado". "Como chegar" abre Google Maps, Uber e 99 a partir do Local.
- **Categorias** (linguagem, uma ou mais): Música, Teatro, Dança, Comédia, Circo, Artes plásticas, Fotografia, Desenho, HQ, Audiovisual/Cinema, Literatura, Artesanato, Gastronomia, Games, Tecnologias digitais, Cultura Black, Indígena e quilombola, Manifestação religiosa, Carnaval, Museus e galerias, Educação, Empreendedorismo, Agricultura familiar.
- **Formatos** (exatamente um): Show, Festival, Feira, Exposição, Festa, Sarau, Oficina, Congresso/Seminário, Outro.
- **Edição pelo produtor**: gera Atualização que passa pela Revisão (exceto Produtor verificado).
- **Escopo**: só pt-BR; MVP cobre os "Deve ter" da pesquisa, sem conta do público; sem monetização no MVP (destaque pago previsto depois).
- **LGPD**: política de privacidade desde o lançamento; inscrições de push inativas há 90 dias são apagadas; métricas sem cookies (Umami Cloud).
- **Métricas do MVP**: Eventos publicados/semana; tempo médio post → publicação; instalações do PWA e inscrições de push ativas.

## Pendentes

- Qual é o "registro na prefeitura" usado para verificar Produtores (hipótese: ID de Agente no [Mapa Cultural de Natal](https://mapacultural.natal.rn.gov.br), da Funcarte; confirmar com a Funcarte e se a API pode ser usada para validação automática).
- Contato com a Funcarte para liberar a API do Mapa Cultural (bloqueia requisições automáticas hoje).

Fora de escopo: compra de ingresso, caronas, espaço de dúvidas, avaliação de eventos, lista de presença para produtores.

## Próximas fases

- **Conta do público**: perfil, presença (sim/talvez/não), "quem vai" (só contagem; nomes opt-in), eventos frequentados, favoritos, recomendações ([ADR 0003](./docs/adr/0003-mvp-sem-conta-do-publico.md)).
- **Produtores**: formulário, reivindicação da página do Produtor cultural, envio com ≥ 5 dias de antecedência, lembrete mensal por e-mail, termos de uso escritos antes.
- **Outros**: destaque pago, filtro por distância, mapa, newsletter por e-mail.

Pesquisa original de requisitos: [docs/pesquisa.md](./docs/pesquisa.md). Plano de custos: [docs/custos.md](./docs/custos.md).

## Desenvolvimento

Requisitos: Node 24+, pnpm e Docker.

```sh
pnpm install
pnpm db:start          # Supabase local (aplica as migrações de supabase/migrations)
cp .env.example .env.local   # preencha com os valores de `pnpm supabase status`
pnpm dev
```

Para entrar na curadoria (`/curadoria`), convide o primeiro Admin pelo SQL Editor; os próximos são convidados pela tela:

```sql
insert into public.member (email, role) values ('voce@exemplo.com', 'admin');
```

Localmente, o link de acesso por e-mail chega no Mailpit (`pnpm exec supabase start` sem `-x mailpit`). Em produção, configure no Supabase Auth o provedor Google, o SMTP, a URL do site com `/auth/confirmar` nas Redirect URLs e o hook `before_user_created` apontando para `public.only_invited`. Mantenha **Confirm email** ligado: o hook só confere o convite, quem prova a posse do e-mail é a confirmação.

O login usa o [Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile) contra robôs, com `TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET_KEY`; o `.env.example` traz as chaves públicas de teste. Em produção, **nesta ordem**: crie um widget com o domínio do site, cadastre as duas chaves na Vercel, faça o deploy e só então ligue o captcha no Supabase (Authentication → Attack Protection, provedor Turnstile, com a mesma chave secreta). Ligar o captcha antes bloqueia o login por e-mail. Sem nenhuma das chaves, o Turnstile fica desligado; com só uma, o login falha.

O uso das ações que gastam cota (extração, busca de Local) e do login é limitado por pessoa ou IP, em `src/use-cases/rate-limit.ts`. As chaves ficam no banco como hash.

Tabelas novas não dão nenhuma permissão a `anon` e `authenticated`: conceda na migration só o necessário.

As notificações precisam de `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`; gere o par com `pnpm exec web-push generate-vapid-keys`. Trocar o par invalida as inscrições existentes. Sem as duas chaves, salvar Eventos e seguir Categorias funciona, mas as notificações não são oferecidas. Eventos salvos e Categorias seguidas ficam no `localStorage` (`src/lib/device-data.ts`) e são espelhados na inscrição de push. Os Lembretes saem de `/api/cron/send-reminders`, às 11h UTC (8h em Natal, com até 59 min de atraso no plano Hobby); uma Cidade em outro fuso vai precisar do próprio horário.

Para extrair Rascunhos ao colar link de post, defina `GEMINI_API_KEY`. Sem ela, o post fica pendente e pode ser extraído de novo depois na tela de Revisão.

A coleta (`/api/cron/collect`) busca pelo Business Discovery os Posts dos últimos 7 dias de cada Perfil-fonte autorizado e extrai os pendentes até perto do limite de 300 s da função. Cada execução extrai ~40 Posts, no ritmo do plano grátis do Gemini; por isso o job está agendado 4 vezes por dia, e o que sobrar fica para a próxima execução. Ela precisa de `INSTAGRAM_ACCESS_TOKEN` (permissões `instagram_basic`, `instagram_manage_insights` e `pages_read_engagement`) e `INSTAGRAM_BUSINESS_ID`, da conta Instagram Business ou Creator do Borali. Com eles, colar link de perfil Business ou Creator também dispensa o flyer e a legenda.

Testes:

- `pnpm test`: casos de uso contra o Postgres do Supabase local, com relógio, LLM, storage e integrações externas falsos
- `pnpm build && pnpm test:e2e`: Playwright
- `pnpm lint` e `pnpm typecheck`

Jobs agendados ficam em `vercel.json`, como Vercel Schedules no fuso de Natal (plano Hobby: no máximo a cada 15 minutos, com início em até 15 minutos do horário), e exigem o cabeçalho `Authorization: Bearer $CRON_SECRET`.
