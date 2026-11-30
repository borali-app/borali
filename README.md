# Borali

Agregador de agendas culturais por cidade (começando por Natal/RN), em PWA com push notifications. Vocabulário em [GLOSSARY.md](./GLOSSARY.md); decisões arquiteturais em [docs/adr](./docs/adr).

## Decisões

- **Stack**: Next.js (App Router, TypeScript) + Serwist para PWA/service worker; Supabase (Postgres, auth, storage, cron); Vercel; Web Push (VAPID) ([ADR 0002](./docs/adr/0002-nextjs-com-serwist.md)).
- **Cidade**: abrange a região metropolitana (Natal inclui Parnamirim, São Gonçalo do Amarante, Macaíba, Extremoz); Local guarda o município real; um Evento pertence a uma única Cidade.
- **Coleta**: Instagram Graph API (Business Discovery), uma vez por dia; "colar link" manual como fallback; sem scraping ([ADR 0001](./docs/adr/0001-coleta-via-business-discovery-sem-scraping.md)).
- **Extração**: LLM com visão lê flyer + legenda e gera Rascunhos; um Post coletado pode gerar vários.
- **Deduplicação de coleta**: Posts coletados indexados pelo ID do Instagram com status `pendente | processado | descartado`; coleta ignora IDs já vistos.
- **Revisão**: obrigatória para tudo (Instagram e Produtores). Curador aprova como novo Evento, duplicata ou Atualização, ou rejeita. Rascunho rejeitado é apagado; o Post fica `descartado` com dados mínimos.
- **Papéis**: Admin (global: Cidades, Categorias, Curadores); Curador (por Cidade: Revisão e Perfis-fonte); Produtor cultural (fase 2, login por magic link); público sem conta.
- **Evento**: uma ou mais Sessões; Local via busca em mapa (Google Places) com fallback para texto livre; uma ou mais Categorias de lista global; Status Confirmado/Adiado/Cancelado; encerrado sai da agenda mas a página continua no ar.
- **Campos do Evento**: título, descrição, imagem (cópia no nosso storage), preço, link de ingresso, classificação indicativa, link de origem (+ campos a definir).
- **Push**: Lembrete de Evento salvo às 10h do dia (ou 3h antes se começar antes das 13h); Resumo semanal quinta 18h, filtrado por Categorias seguidas; push em cancelamento/mudança de Sessão. Permissão pedida ao salvar o primeiro Evento ou seguir uma Categoria; no iOS, instruções de instalação antes.
- **Público**: Cidade escolhida no primeiro acesso (sugestão por geolocalização), na URL (`/natal`); lista cronológica com filtros hoje / fim de semana / Categoria / gratuito; offline com a última semana vista e Eventos salvos.
- **Escopo**: só pt-BR; sem monetização no MVP (destaque pago previsto depois).
- **LGPD**: política de privacidade desde o lançamento; inscrições de push inativas há 90 dias são apagadas; métricas sem cookies (Plausible/Umami).
- **Métricas do MVP**: Eventos publicados/semana; tempo médio post → publicação; instalações do PWA e inscrições de push ativas.

## Pendentes

- Crédito ao Perfil-fonte e pedido de permissão antes de coletar.
- Campos adicionais do Evento.
- Lista final de Categorias.
