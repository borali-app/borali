# Visual do Borali

A direção é a **Lambe-lambe**: cartaz de rua, letras altas em maiúsculas, blocos de cor chapada, traço grosso e cantos retos.

## Onde mudar

| Quero mudar | Arquivo |
|---|---|
| Cores, tamanhos, espaços, traços, cantos | `src/app/theme.css` |
| As famílias de letra | `src/app/fonts.ts` (carrega) e `src/app/theme.css` (usa) |
| A cor da barra do navegador e do app instalado | `src/lib/theme.ts` |
| Os ícones do app | imagens em `public/icons` |

O resultado aparece em **Curadoria → Tema visual** (`/curadoria/tema`), com todas as peças juntas.

## Como o tema funciona

1. **Paleta:** `--orange`, `--yellow`, `--blue`… São as únicas cores escritas em código.
2. **Papéis:** `--color-brand`, `--color-highlight`, `--color-strong`… Dizem para que a cor serve, e só eles aparecem nas telas.

Para trocar um tom, mude a paleta. Para trocar qual cor faz o quê, mude o papel. Cada fundo `--color-x` tem o texto `--color-on-x`.

## Regras

- Nada de cor escrita em tela ou em `globals.css`: use um papel.
- Um botão principal por formulário. O envio já sai assim; para um botão comum, use a classe `plain`.
- `src/lib/theme.test.ts` falha se um texto ficar difícil de ler sobre o fundo ou se uma cor escapar do tema.
