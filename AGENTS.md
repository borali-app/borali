# AGENTS.md

Borali: agregador de agendas culturais por cidade (PWA). Leia `README.md` (decisões), `GLOSSARY.md` (vocabulário) e `docs/adr/` antes de trabalhar.

## Idioma

Código em inglês: identificadores, arquivos, banco (tabelas, colunas, enums, funções, policies), comentários, nomes de teste, mensagens de commit e branches. Use os nomes em inglês do `GLOSSARY.md`; termo novo entra lá com os dois nomes.

Em pt-BR: descrição de PR e issues, textos da interface (inclusive erros mostrados a quem usa), URLs e seus parâmetros (`/natal/eventos/1`, `/curadoria/revisao?cidade=natal`), dados (Categorias, Formatos, Regiões, conteúdo de fixtures) e a documentação. As migrations anteriores a `20261226150000_english_names.sql` ficam como foram aplicadas.

## Agent skills

### Issue tracker

Issues e specs ficam no GitHub Issues de `borali-app/borali` (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Os cinco labels canônicos, sem alteração. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` e `docs/adr/` na raiz. See `docs/agents/domain.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
