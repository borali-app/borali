# Plano de custos

Valores consultados em 30/11/2026 nas páginas de preço de cada serviço. Câmbio de referência: US$ 1 = R$ 5,57. Os preços mudam, então revise antes de cada fase. Decisão de base: [ADR 0005](./adr/0005-planos-gratuitos-no-inicio.md).

## Resumo por fase

| Fase | O que muda | Custo mensal estimado |
|---|---|---|
| 0. Desenvolvimento | Tudo em plano grátis | R$ 0 |
| 1. Lançamento em Natal | Domínio próprio | ~R$ 3,50 (domínio ~R$ 40/ano, confirmar no Registro.br) |
| 2. Crescimento | Supabase Pro (espaço, tráfego de imagens, backup, sem pausa) | ~R$ 145 (US$ 25 + domínio) |
| 3. Monetização (destaque pago) | Hospedagem com uso comercial: Vercel Pro (US$ 20) ou Cloudflare Workers Paid (US$ 5) | ~R$ 175 a R$ 255 |
| Fase 2 de produto (produtores) | Login com Google (sem custo) e e-mails pelo Resend (magic link alternativo e lembrete mensal) | R$ 0 até 3 mil e-mails/mês |

## Total estimado por fase

Valores somados, com câmbio de US$ 1 = R$ 5,57. O domínio (~R$ 40/ano) entra como R$ 3,33/mês. "Com Gemini pago" soma ~US$ 5/mês (R$ 27,85) para o caso de o plano grátis do LLM não dar conta.

| Fase | Itens pagos | Mensal | Mensal com Gemini pago | Anual | Anual com Gemini pago |
|---|---|---|---|---|---|
| 0. Desenvolvimento | nenhum | R$ 0 | R$ 0 | R$ 0 | R$ 0 |
| 1. Lançamento em Natal | domínio | R$ 3,33 | R$ 31,18 | R$ 40,00 | R$ 374,20 |
| 2. Crescimento | domínio + Supabase Pro (R$ 139,25) | R$ 142,58 | R$ 170,43 | R$ 1.711,00 | R$ 2.045,20 |
| 3. Monetização com Vercel Pro | fase 2 + Vercel Pro (R$ 111,40) | R$ 253,98 | R$ 281,83 | R$ 3.047,80 | R$ 3.382,00 |
| 3. Monetização com Cloudflare | fase 2 + Workers Paid (R$ 27,85) | R$ 170,43 | R$ 198,28 | R$ 2.045,20 | R$ 2.379,40 |

A fase de produto com produtores não soma custo enquanto o Resend ficar em até 3 mil e-mails/mês. Umami Pro (US$ 20) só entra acima de 100 mil eventos/mês e não está somado.

## Serviços

| Serviço | Uso no Borali | Plano grátis | Primeiro plano pago |
|---|---|---|---|
| Vercel Hobby | App Next.js, páginas públicas, cron | Grátis, só uso não comercial; Schedules (beta) no máximo a cada 15 min e 5.000 execuções/mês | Pro: US$ 20/mês |
| Supabase Free | Postgres, Auth, Storage | 500 MB de banco, 1 GB de arquivos, 5 GB de tráfego + 5 GB de tráfego em cache, 50 mil usuários/mês, 2 projetos; pausa após 1 semana sem uso; sem backup | Pro: US$ 25/mês (8 GB de banco, 100 GB de arquivos, 250 GB de tráfego, backup diário) |
| Gemini Flash-Lite | Extração de Rascunhos a partir de flyer + legenda | Grátis, com limites de requisição; no plano grátis o Google pode usar os dados para melhorar produtos (os flyers já são públicos) | 3.5 Flash-Lite: US$ 0,30 por milhão de tokens de entrada e US$ 2,50 por milhão de saída |
| Google Places (Autocomplete) | Busca de Local pelo Curador | 10 mil requisições/mês; exige cartão na conta de faturamento | US$ 2,83 por mil acima disso |
| Instagram Graph API | Coleta dos Perfis-fonte | Grátis (exige app Meta aprovado) | — |
| Web Push (VAPID) | Lembretes, Resumo semanal, avisos | Grátis (serviços de push dos navegadores) | — |
| Umami Cloud Hobby | Métricas sem cookies | 100 mil eventos/mês, 1 site, 6 meses de retenção | Pro: US$ 20/mês |
| Supabase Auth com Google | Login principal de Curador, Admin e Produtor | Grátis, sem envio de e-mail (dentro dos 50 mil usuários/mês do Supabase) | — |
| Resend Free | Magic link alternativo (para quem não tem Google) e lembrete mensal aos produtores | 3 mil e-mails/mês, 100/dia | Pro: US$ 20/mês |
| GitHub (Organization grátis) | Código, issues, CI | Repositórios privados ilimitados com cota mensal de minutos de Actions | — |
| Domínio | `borali.com.br` ou similar | — | ~R$ 40/ano (confirmar) |

## Estimativas de uso em Natal

- **LLM**: supondo 30 Perfis-fonte com ~3 posts/dia, são ~2.700 posts/mês. Com ~2.500 tokens de entrada (imagem + legenda + instruções) e ~500 de saída por post, o custo pago seria ~US$ 5/mês (~R$ 28). O plano grátis deve cobrir esse volume, desde que a coleta espalhe as chamadas dentro dos limites por minuto.
- **Armazenamento**: todo flyer é guardado em WebP de até 1080 px de largura (~150 KB). O do Post fica só até a Revisão do último Rascunho; ficam os dos Eventos aprovados. Com ~150 Eventos/semana, são ~100 MB/mês: 1 GB dura cerca de 10 meses.
- **Tráfego de imagens**: é o limite que deve estourar primeiro. 5 GB comportam ~33 mil visualizações de flyer em tamanho cheio por mês. Para adiar, gerar miniaturas (~30 KB) no upload para a lista da agenda e servir com cache de CDN de longa duração.
- **Banco**: Eventos ocupam pouco; 500 MB dão para anos.
- **Google Places**: algumas centenas de buscas/mês, longe das 10 mil grátis.

## Gatilhos para pagar

| Gatilho | Ação | Custo |
|---|---|---|
| Storage ou tráfego do Supabase acima de 80% da cota, ou necessidade de backup | Supabase Pro | US$ 25/mês |
| Projeto pausado por inatividade | Monitorar; se acontecer, Supabase Pro | US$ 25/mês |
| Limite do plano grátis do Gemini atrapalhando a coleta | Ativar o faturamento do Gemini | ~US$ 5/mês |
| Lançamento do destaque pago (uso comercial) | Vercel Pro ou migrar para Cloudflare Workers | US$ 20 ou US$ 5/mês |
| Métricas acima de 100 mil eventos/mês | Umami Pro, ou Umami auto-hospedado | US$ 20/mês ou R$ 0 |
| Nova Cidade | LLM e Places crescem de forma quase linear com o número de Perfis-fonte | ~US$ 5/mês por Cidade no LLM pago |

## Proteções contra cobrança inesperada

- Alerta de orçamento de US$ 1 na conta do Google Cloud (Places e Gemini).
- Limite de requisições por chave de API no Google Cloud.
- Revisão mensal das páginas de uso do Supabase e da Vercel (o controle de gastos da Vercel só existe no Pro).
- Chaves de API só no servidor, nunca expostas ao navegador.
