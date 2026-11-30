# Next.js com Serwist para o PWA

Usamos Next.js (App Router) num único app para a agenda pública e para a área do Curador, com Serwist gerando o service worker (offline e push). A agenda precisa de HTML renderizado no servidor para prévias de link no WhatsApp/Instagram e para SEO de eventos; uma SPA com Vite não atende bem. SvelteKit (PWA mais simples, ecossistema menor), TanStack Start (novo demais) e Astro (fraco para o painel interativo de Revisão) foram considerados e descartados.
