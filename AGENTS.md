# GeraDocs — Frontend (Next.js)

Aplicação Next.js 16 (App Router) + React 19 + TypeScript strict + TanStack Query. Fase 1: interface completa sobre camada de dados mockada (sem backend). Veja `README.md` (arquitetura e convenções), `docs/estrutura.md` (organização de pastas — onde colocar cada tipo de código) e `docs/decisions.md` (decisões da fase).

## Comandos

- `npm run dev` — servidor de desenvolvimento
- `npm run check` — lint (ESLint + oxlint de aderência) + type-check; rode ao final de qualquer alteração
- `npm run build` — build de produção

## Regras essenciais

- **Design System é normativo**: antes de qualquer tarefa de UI, leia `design_system/readme.md` e o `.prompt.md` do componente relevante. Em conflito entre protótipo e DS, o DS vence.
- **Tailwind utility-first sobre tokens**: estilize por classes de token (`bg-royal`, `text-lg`, `rounded-card`). Os tokens do DS são declarados no `@theme` de `app/globals.css` (fonte única de verdade) e viram utilities. Proibido cor hex/arbitrária (`#...`, `bg-[#...]`) e tamanho de fonte arbitrário — o lint falha. Guia: `docs/estilizacao.md`.
- **Componentes do DS** importados só de `@/components/ui` (barrel). Ícones: `components/ui/icons.tsx` (linha estilo Lucide) — zero emoji na interface.
- **Dados só via hooks** de `lib/api/hooks.ts`; nunca importe `lib/mocks` em componentes. Trate loading/erro/empty em toda tela.
- **Conteúdo pt-BR**: Title Case em títulos, imperativos em ações, referências legais literais ("Art. 75, II, Lei 14.133/21"), IDs e valores monetários em monospace (`PROC-2024-089`, `R$ 485.000,00`), vocabulário de status fixo (Rascunho, Em Revisão, Aguardando, Aprovado, Rejeitado, Concluído).
- **Valores nunca aparecem crus**: todo valor monetário e quantidade leva separador de milhar e duas casas (`500.000,00`, nunca `500000`). Para exibir, use `formatBRL`/`formatNumeroBR` de `lib/format.ts`; para digitar, use `MoneyInput`/`QuantityInput` (mascaram sozinhos — o `onChange` devolve a string já formatada). Exceção: o preço de uma unidade abaixo de R$ 1,00 vai a quatro casas (`R$ 0,0749`), com `formatPrecoUnitario` e `<MoneyInput unitario>` (§176). Nunca reimplemente máscara ou parse de valor na tela.
- O protótipo Vite original que serviu de referência visual foi removido do repositório após a migração; a especificação visual vigente é o design system em `design_system/`.

## Fluxo de branches (obrigatório)

- `main` é a branch do ambiente principal: cada push nela publica no GitHub Pages. Nada entra nela direto, só pelo PR `dev` → `main`. O hook de pre-commit barra commit em `main`.
- `dev` é a branch de integração. Toda mudança passa por ela antes da `main`.
- Cada mudança tem a sua branch, criada da `dev` atualizada: `feature/<escopo>`, `fix/<escopo>`, `docs/<escopo>` ou `chore/<escopo>`.

Passo a passo de uma mudança:

1. `git switch dev && git pull --ff-only origin dev && git fetch --prune`
2. `git switch -c fix/<escopo>`
3. Commits pequenos, `npm run check` e testes, `git push -u origin fix/<escopo>` e PR para `dev`.
4. Com os checks do CI verdes: `gh pr merge <n> --rebase --delete-branch`.
5. PR `dev` → `main` com título `[dev](main) - <resumo>`. Com o CI verde: `gh pr merge <n> --merge`. **Nunca use `--rebase` nem `--delete-branch` neste PR**: o rebase deixa a `dev` divergente da `main`, e o `--delete-branch` apagaria a `dev`.
6. Depois da promoção, a `dev` acompanha a `main`: `git push origin origin/main:dev` (fast-forward) e acompanhe o deploy "Deploy to GitHub Pages".
7. Limpe o clone: `git switch dev && git pull --ff-only && git branch -D fix/<escopo> && git fetch --prune` (o `-D` é necessário porque o rebase recria os commits).

**A tarefa só termina quando a mudança está na `dev` e na `main` e a branch dela foi excluída no GitHub e no clone local.** No GitHub ficam apenas `main`, `dev` e branches com mudança ainda não lançada.

Cuidados:

- Commit enviado para uma branch depois do merge do PR dela não chega a lugar nenhum. Abra um PR novo para `dev` em vez de continuar na branch antiga.
- O CI roda nos PRs, não no push da `dev` nem da `main`. Um push direto nelas ficaria sem teste: tudo entra por PR. Para rodar à mão: `gh workflow run ci.yml --ref <branch>`.
- Antes de abrir uma branch, confira com `git branch -r` se não sobrou branch lançada. Se sobrou e todos os commits dela já estão na `main` (`git cherry origin/main origin/<branch>` sem linhas `+`), exclua: `git push origin --delete <branch>`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
