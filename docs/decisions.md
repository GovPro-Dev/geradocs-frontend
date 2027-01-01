# Decisões de Arquitetura — Frontend GeraDocs (Fase 1)

Registro curto das decisões relevantes da industrialização do protótipo (Vite → Next.js), conforme seção 9 do prompt da fase.

## 1. Estrutura de rotas (App Router)

Route group `(app)` para o shell autenticado (Sidebar + Header); `app/layout.tsx` só carrega fonts, providers e `globals.css`.

| Rota | View |
|---|---|
| `/` | Dashboard |
| `/processos` | Lista de processos |
| `/processos/novo` | Wizard de novo processo |
| `/processos/detalhe?id=` | Hub do processo (dados + pipeline de documentos) |
| `/processos/dfd?id=` | Verificação do DFD pela IA |
| `/processos/documento?id=&tipo=` | Editor de seções — atende os seis tipos de documento (ver §13) |
| `/processos/etp?id=` | Redirect para `/processos/documento?id=&tipo=etp` (compatibilidade — ver §14) |
| `/aprovacoes` · `/documentos` · `/configuracoes` | Aprovações · Documentos · Configurações |

O id do processo (e o tipo de documento) viajam como **query param**, não como segmento dinâmico `[id]`/`[tipo]` — imposição do static export para GitHub Pages, detalhada em §22.

A sub-rota opcional `/[tipo]/[secao]` foi dispensada nesta fase: a troca de seção é instantânea (estado local) e o deep-link relevante é para o processo, não para a seção.

## 2. Estilização: Tailwind CSS v4 utility-first sobre os tokens do DS

> **Atualizado (jul/2026):** a estilização migrou para **Tailwind CSS v4 utility-first**. A decisão detalhada e a garantia de fonte única de verdade estão no **item 10**; o guia prático em `docs/estilizacao.md`. O texto abaixo descreve a abordagem original (inline styles), preservado como histórico.

~~O DS GovPro/GeraDocs é distribuído como componentes com estilos inline referenciando tokens (`var(--...)`). Mantivemos esse padrão nos ports TSX e nas views~~ — substituído por classes utilitárias do Tailwind, cujos valores vêm do `@theme` (mesmos tokens). Os tints/gradientes que eram "Extensões do app" em `globals.css` viraram tokens do `@theme`; os pseudo-estados que eram classes `gd-*` viraram utilities `hover:*`.

## 3. Enforcement de aderência

- `eslint.config.mjs`: `eslint-config-next` (flat, nativo no Next 16) + `no-restricted-syntax` com severidade **error** proibindo hex cru, px cru em strings e `fontFamily` fora dos três tokens de fonte. Escopo: `app/`, `components/`, `lib/`.
- `.oxlintrc.json`: derivado do `_adherence.oxlintrc.json` do DS. O oxlint atual não suporta `no-restricted-syntax`; essas regras rodam no ESLint, e a validação de props dos componentes do DS é garantida pelo TypeScript strict (os ports são tipados). Mantido no oxlint o `no-restricted-imports` (importar DS só via `@/components/ui`).
- CI (`.github/workflows/ci.yml`): `lint` + `lint:ds` + `tsc --noEmit` + `next build`.

## 4. Camada de dados: mock em memória com contrato de API estável

- `lib/types.ts` — modelo de domínio congelado (Processo, SecaoDocumento, AchadoDFD, TransicaoAprovacao, Tenant, papéis).
- `lib/documentos/` — catálogo de documentos e estrutura seccional (ver §13). É domínio, não mock.
- `lib/mocks/fixtures.ts` — dados do protótipo. **Nunca** importado por componentes.
- `lib/api/client.ts` — funções assíncronas com latência simulada (300–700 ms) sobre um "banco" em memória mutável (criação de processo, salvar/gerar seção, decidir aprovação e parecer do DFD persistem durante a sessão). As assinaturas espelham o futuro cliente OpenAPI do Spring Boot: a integração troca apenas o corpo das funções.
- `lib/api/hooks.ts` — hooks TanStack Query (`useProcessos`, `useProcesso`, `useCriarProcesso`, `useParecerDFD`/`useAnalisarDFD`, `useSecoes`, `useAtualizarSecao`, `useGerarSecao`, `useGerarDocumento`, `useFilaAprovacoes`, `useDecidirAprovacao`, `useDocumentos`, `useConfigTenant`...). Única porta de entrada das views. Os hooks de seção são genéricos por `TipoDocumento` — não há hook por tipo.
- MSW foi dispensado nesta fase: o client mockado cumpre o mesmo papel com menos infraestrutura; se a integração preferir interceptação HTTP, basta trocar o corpo do client.

## 5. Server vs Client Components

Dados são mock no cliente → todas as views são Client Components (`"use client"`). Layouts (`app/layout.tsx`, `app/(app)/layout.tsx`) e `not-found.tsx` são Server Components. Estados de loading/erro/empty são tratados dentro das views via TanStack Query (com `components/shared/estados.tsx`); `loading.tsx` de rota não se aplica porque não há fetch no servidor.

## 6. Modalidade "Credenciamento"

O modelo congelado da spec lista 4 modalidades; o wizard do protótipo exibe 5 (inclui Credenciamento). Para não regredir visualmente, o union `Modalidade` inclui `"Credenciamento"` como superset documentado. O rótulo do card usa "Dispensa de Licitação" (como no protótipo), mas o valor de domínio é `"Dispensa Art. 75"` (vocabulário da spec).

## 7. Correções obrigatórias aplicadas (seção 3.3)

1. **Wordmark GeraDocs** na sidebar (chip gradiente 34px `--gradient-brand` + texto), substituindo "ContrataDoc". O rodapé configurável do tenant também diz "plataforma GeraDocs".
2. **Zero emoji**: ações rápidas, modalidades, cards de Documentos e metadados de Aprovações usam ícones de linha inline estilo Lucide (`components/ui/icons.tsx` — 24×24, stroke 2, round caps). Setas Unicode (→ ←) e ⌘K permanecem, conforme o DS.
3. **Focus ring global** via `:focus-visible` em `globals.css` (2px royal, offset 2px; electric sobre superfícies navy via `.gd-on-dark`).

## 8. Aprovações além do protótipo

O protótipo tinha só Aprovar/Rejeitar. A fase exige comentário obrigatório, ação de Solicitar Retificação e trilha de auditoria — implementados sobre `TransicaoAprovacao` (máquina de estados Rascunho → Em Revisão → (Retificação →) Aprovado | Rejeitado → Concluído), com histórico renderizado por processo e decisões persistidas no mock.

## 9. Responsividade mobile-first (camada `gd-*`)

A partir desta fase o app é compatível com celulares, tablets e laptops (pedido do produto; substitui o "desktop-first ≥1280px" do plano original). Como o estilo é inline com tokens (padrão do DS) e inline styles não suportam media queries, todo layout que varia por viewport vive numa camada de classes `gd-*` em `app/globals.css` — mobile-first, breakpoints 480 / 640 / 768 / 1024 px:

- **Shell**: abaixo de 1024px a sidebar vira drawer off-canvas (`.gd-sidebar`) aberto pelo hambúrguer do Header (`AppShell` guarda o estado; fecha ao navegar ou tocar no backdrop). No laptop permanece fixa de 240px.
- **Header**: busca global oculta abaixo de 768px (`.gd-hide-sm`); CTA "Novo Processo" vira só ícone abaixo de 640px (`.gd-hide-xs`); título com ellipsis.
- **Grids**: stats 1→2→4 colunas (`.gd-stats-grid`), infos de Aprovações 2→4 (`.gd-info-grid`), formulários 1→2/3 (`.gd-form-grid-2/3`), dashboard empilha a coluna lateral abaixo de 1080px.
- **Tabelas**: envolvidas em `.gd-table-wrap` (scroll horizontal) com `minWidth` na tabela — nada estoura a página.
- **Dois painéis** (`.gd-split`): ETP e Aprovações empilham no celular; o rail de seções do ETP vira faixa horizontal rolável de chips (`.gd-etp-list/.gd-etp-item`).
- **Wizard**: conectores do StepIndicator encolhem e só o rótulo do passo ativo aparece abaixo de 480px.
- Padding de página 16→20→28 (`.gd-page`); heros/banners com `flex-wrap`.

Verificação: screenshots via Chrome headless em 375 (via harness de iframe — o headless impõe janela mínima de 500px), 768 e 1366 px em todas as rotas.

## 10. Tailwind CSS v4 — adotado (utility-first sobre os tokens do DS)

**Decisão (jul/2026, a pedido do produto): migrar toda a estilização para Tailwind CSS v4, utility-first, mantendo os tokens do DS como fonte única de verdade.** Substitui a abordagem anterior (estilos inline com `var(--...)` + camada `gd-*`). Guia completo em `docs/estilizacao.md`.

Como a fonte única de verdade foi preservada:
- O bloco **`@theme`** de `app/globals.css` declara cada token do DS (cores, fontes, escala tipográfica, raios, breakpoints, larguras máximas). O Tailwind v4 gera as utilities correspondentes, cada uma resolvendo para a mesma CSS variable — trocar `--color-royal` no `@theme` muda o app inteiro. Não há duplicação de valores.
- Nenhum utilitário de cor "de prateleira" do Tailwind é usado (`text-slate-500` etc.): a paleta do tema é **só** a do DS, então as utilities disponíveis são as dos tokens (`bg-royal`, `text-tint-success-fg`).
- **Enforcement (lint, severidade error)**: `eslint.config.mjs` proíbe cor hex crua, cor arbitrária (`bg-[#...]`, `-[rgb...]`) e tamanho de fonte arbitrário (`text-[NNpx]`). Valores estruturais pontuais em brackets (`min-w-[560px]` de tabela rolável) são permitidos — equivalem às "dimensões pontuais" que antes eram números JS. O `no-restricted-imports` (barrel `@/components/ui`) segue no oxlint.
- **Exceções tokenizadas**: dois tamanhos do protótipo fora da escala fixa (16px de títulos de painel, 28px da nota do DFD) viraram tokens `--text-panel`/`--text-score` no `@theme`, em vez de valores arbitrários — mantêm a fonte única.
- **Responsividade**: migrada da camada `gd-*` para variantes nativas (`xs`/`sm`/`md`/`lg` = 480/640/768/1024). Mesmos breakpoints, mesmo comportamento (sidebar→drawer, tabelas com scroll, painéis que empilham).
- **Componentes reutilizáveis preservados**: cada componente do DS manteve sua API de props (variantes/tamanhos); só o interior mudou de objeto de estilo para mapa de classes utilitárias. Quem consome (`<Button variant="primary">`) não muda.
- **shadcn/ui** (skill instalada): continua **não adotado** — traria componentes Radix com estética própria, conflitando com "os componentes vêm do DS" e com o sistema flat. Tailwind é usado só como camada de estilização dos componentes do próprio DS.

**Anti-regressão**: `tsc`, ESLint, oxlint e `next build` verdes; screenshots headless em 1366/768/375 px comparados com o baseline pré-migração — sem regressão visual. Verificado que zero classes `gd-*` e zero `var(--...)`/hex sobraram no TSX.

## 11. Auditoria com skills instaladas (jul/2026)

Revisão multi-ângulo (skill code-review) usando as skills do repo (`.agents/skills/`) como critérios — `vercel-react-best-practices`, `web-design-guidelines`, `frontend-design`. Correções aplicadas: IDs de aprovações desalinhados com processos nas fixtures (contaminação cruzada de status), race do rascunho do ETP com refetch pós-salvamento (ressincroniza só na troca de seção + ref para callbacks), status "Completo" mantido ao esvaziar seção, página do DFD sem tratamento de erro/id inexistente, "Valor Total Estimado" fixo → derivado de quantidade × valor unitário, comentário de Aprovações apagado por onSuccess tardio, reseed do formulário de Configurações com o tenant canônico pós-mutação, `import "client-only"` no mock (impede vazamento de estado entre requests se algum RSC importar), `prefers-reduced-motion`, e deduplicações: `SettingsCard`→`SectionBlock` do DS, opções de ATA→`ChoiceCard`, `Th` compartilhado (4 páginas), `InlineSpinner` compartilhado, `formatDataHora` em lib/format. Pendências registradas (não bloqueiam a fase): título do Header por contexto de rota em vez de regex, associação programática label↔input no FormField.

## 12. Protótipo preservado

O protótipo Vite original foi mantido em `prototype/` como referência visual durante a migração e **removido do repositório** após a conclusão das 8 telas (permanece disponível no histórico do git, commit `131c240`). A especificação visual vigente é o design system em `design_system/` (renomeado de `GovPro___GeraDocs_Design_System/`).

## 13. Catálogo de documentos como fonte única (`lib/documentos/`)

Ao acrescentar Edital e Contrato, os metadados por tipo estavam **duplicados em seis lugares** (`TIPOS`/`SLUG`/`META_DOC` no hub, `SLUG_TIPO` no editor, `META_FASE` no DFD, `documentosGeraveis` no wizard, `tiposDoc` em Documentos, `TAMANHO_POR_TIPO` no client), com contagens de seções escritas à mão. Dois tipos novos significariam manter seis mapas em sincronia.

Criado `lib/documentos/`:

- **`catalogo.ts`** — `CATALOGO` (slug, título, descrição, ordem, fundamento, chip de cor, dependências, formato, tamanho), `ORDEM_FLUXO`, `REGRA_MODALIDADE` e os helpers `porSlug`, `ordenar`, `pendencias`, `totalSecoes`, `documentosDaModalidade`, `ehObrigatorio`.
- **`secoes.ts`** — a estrutura seccional de cada documento. **Saiu de `lib/mocks/fixtures.ts`**: a estrutura de um ETP é domínio legal, não dado de demonstração. O que sobrou em fixtures é o conteúdo já redigido do processo de referência (`conteudoDemoETP`).

Todas as telas passaram a ler daqui. Só permanece local no wizard o mapa de classes do estado selecionado (`CLASSES_SELECAO`), porque o Tailwind não enxerga classe montada em tempo de execução — as strings precisam ser literais.

**Ordem canônica e dependências** ficaram declaradas no catálogo e são a espinha do fluxo (Cotação → ETP → Mapa → TR → Edital → Contrato; TR requer ETP, Edital e Contrato requerem TR). Fundamentação em [`fluxo-contratacao.md`](fluxo-contratacao.md).

Uma dependência **só bloqueia se o processo contiver aquele documento**: no Leilão o Edital é obrigatório e não há TR, e ele não pode ficar preso esperando um documento que o processo nunca terá.

## 14. Editor de documentos unificado; rota `/etp` vira redirect

`/processos/[id]/etp` era um editor próprio, ~90% duplicado de `documento/[tipo]` (mesmo rail, mesmo save/advance, mesmo fluxo de regeração). Com seis tipos, a duplicação seria insustentável.

O editor genérico passou a ser o único. Os dois trechos que só o ETP tinha viraram **painéis acionados por metadado da seção** (`SecaoDocumento.painel`), em `components/documentos/paineis.tsx` — antes eram disparados por comparação de **título** (`active.titulo === "Soluções Disponíveis no Mercado"`, `titulo.startsWith("Estimativa")`), o que quebraria ao renomear uma seção.

O antigo `EstimativasSecao` renderizava quantidades **e** valor num bloco só. Como são incisos distintos (Art. 18, § 1º, IV e VI) e agora são seções distintas, virou dois painéis: `quantidades` e `valor`.

A rota `/etp` permanece como `redirect()` para `documento/etp`, para não quebrar links existentes.

## 15. Geração travada só pelas seções obrigatórias

Antes, "Gerar Documento" exigia **todas** as seções concluídas. Isso é incompatível com o **Art. 18, § 2º**, que torna indispensáveis apenas os incisos I, IV, VI, VIII e XIII do ETP e permite dispensar os demais mediante justificativa.

O gate (no hub e no editor) passou a exigir apenas as seções `obrigatoria`. As opcionais em branco são omitidas do documento, com aviso na interface. A `ProgressBar` continua medindo sobre o total.

## 16. Edital e Contrato — tokens `doc-*`

Dois tokens novos em `@theme` (`app/globals.css`), seguindo o padrão dos quatro existentes. O Contrato usa **ardósia** (`#334155`), e não verde: o verde institucional já é o status "Concluído" (`--color-status-done-fg` é exatamente `#15803D`), e um chip verde no documento leria como badge de status.

## 17. Extensões do barrel registradas (pendência antiga)

`docs/estrutura.md` exige registrar aqui todo componente de `components/ui/` que não esteja no DS. Ficaram sem registro: **`Dropdown`** (+ `DropdownOption`), **`MoneyInput`**, **`QuantityInput`** e **`CheckMark`** — todos em uso e sem `.prompt.md` no DS. Ficam registrados como extensões aprovadas. `CardPanel` é o inverso: está especificado em `SectionBlock.prompt.md` e não é exportado pelo barrel.

> `MoneyInput` e `QuantityInput` deixaram de ser extensões não documentadas: ganharam spec no DS (`components/forms/MoneyInput.prompt.md`) ao virarem componentes com máscara — ver §18.

## 18. Campos valorados se formatam sozinhos

`MoneyInput` e `QuantityInput` eram `<input>` de texto **sem máscara**: o que o usuário digitasse ficava como veio (`500000` continuava `500000`), e cada tela refazia o parse à mão com uma regex própria — três implementações ligeiramente diferentes, todas frágeis.

A formatação passou a ser **do componente**, não do chamador: a máscara agrupa os milhares a cada tecla e o blur fecha o valor em duas casas (`500000` → `500.000,00`). Texto colado sujo é aceito (`R$ 485.000,00` → `485.000,00`).

Consequência no contrato: `onChange` entrega **a string já formatada**, e não o `ChangeEvent` — mesmo padrão que o `Dropdown` já usava. Foi uma quebra de API deliberada, com 4 pontos de uso, porque o contrato anterior permitia que uma tela esquecesse de mascarar (e permitia mesmo: era exatamente o bug).

As primitivas de formatação ficam em `lib/format.ts` (`mascaraValorBR`, `normalizaValorBR`, `parseValorBR`, `formatNumeroBR`), ao lado de `formatBRL` — **nenhuma tela deve reimplementar parse ou máscara de valor**. Valores só de leitura (totais, estimativas) não são campos: renderize com `formatBRL` em monospace.

## 19. Verificação do DFD desacoplada do ETP; toggle de retificação removido

Dois ajustes de conformidade no fluxo do wizard.

**Verificação do DFD pela IA** deixou de ser apresentada como "Antes do ETP". Ela é a **etapa inicial** de qualquer processo: o que se verifica é a qualidade da *demanda* (DFD), que fundamenta qualquer documento subsequente — não só o ETP. Passou a ser **gateada na presença do DFD anexado**, não na seleção do ETP: sem DFD anexado (só Objeto da Demanda), o card aparece desabilitado com dica para anexar. Todos os textos que citavam ETP foram desacoplados ("antes de elaborar os documentos"). A mecânica de redirect já era desacoplada (vai para o primeiro documento do fluxo). Fundamentação em [`fluxo-contratacao.md`](fluxo-contratacao.md#verificação-do-dfd-pela-ia--quando-aparece).

**"Fase de Retificação"** era um toggle no wizard que gravava `Processo.fases.retificacao` e **nunca era lido** — flag morto prometendo uma fase inexistente (retificação-com-versionamento é Fase 2, ver §12 do plano e as lacunas em `fluxo-contratacao.md`). O toggle foi **removido do wizard**; o campo permanece no domínio como slot da Fase 2 (sempre `false` por ora). Não confundir com "Solicitar Retificação" na tela de Aprovações, que é decisão de aprovação e **funciona** — essa permaneceu intacta.

## 20. Fase 2 — fluxo de aprovação, versionamento e retificação por seção

Implementadas as lacunas que a análise da Fase 1 havia registrado. Detalhe de domínio e diagrama em [`fluxo-contratacao.md`](fluxo-contratacao.md#fluxo-de-aprovação-e-retificação-fase-2--implementada).

- **Máquina de estados** em `lib/processos/fluxo.ts` — tabela de transições + guardas, usando **apenas os seis status fixos** (o vocabulário é normativo). Substitui a lógica inline que existia só em `decidirAprovacao` e que não cobria envio nem conclusão. Novas transições: `envio` (rascunho→em_revisao e em_revisao→aguardando) e `conclusao` (aprovado→concluido).
- **Envio para aprovação** no hub, travado até os documentos obrigatórios da modalidade estarem gerados. **Conclusão** a partir de "Aprovado".
- **Parecer jurídico (Art. 53)** modelado como **gate no checklist**, e não como status novo — o vocabulário de `StatusProcesso` é fixo (§ da regra do DS). Emitido pelo papel Jurídico no estágio Em Revisão; exigido para encaminhar ao gestor.
- **Fila de aprovação derivada de `db.processos`** (`getFilaAprovacoes` projeta os processos no pipeline). Removida a fixture `aprovacoes` e a taxonomia `ItemAprovacao.tipo` (`"ETP" | "TR" | "ETP + TR"`), substituída por `documentos: TipoDocumento[]`. O checklist é computado do estado do processo. `Processo` ganhou `trilha`, `enviadoEm`, `prazo`, `parecerJuridico`.
- **Versionamento**: `gerarDocumento` incrementa `DocumentoGerado.versao` e guarda a versão anterior em `VersaoDocumento[]` — nunca sobrescreve sem rastro (rastreabilidade do controle). O histórico v1 das fixtures é semeado na init do client.
- **Retificação por seção**: `ApontamentoRetificacao` (documento + seção + texto), criado pelo gestor na fila e resolvido pelo elaborador no editor; regerar o documento resolve os apontamentos abertos e cria nova versão. Substitui o "parecer em texto livre único".
- **Fixtures alinhadas à conformidade**: cada processo do pipeline tem modalidade × documentos coerentes com `REGRA_MODALIDADE`, trilha realista e documentos obrigatórios gerados. Corrigida inconsistência do PROC-2024-087 (era Dispensa com Edital, o que a Lei não admite → passou a Pregão).
- **`fases.retificacao`** deixou de ser flag morto conceitualmente: a retificação é agora uma transição real da máquina de estados. O campo permanece no domínio; a fase preparatória de retificação é acionada pela decisão do gestor, não por um toggle no wizard.

## 21. Autenticação, multi-prefeitura e perfis de acesso (RBAC)

Login por CPF + senha, várias prefeituras e três perfis de acesso, **mockados** (consistente com a Fase 1 — backend real é fase futura). Detalhe em [`perfis-acesso.md`](perfis-acesso.md).

- **Três conceitos de papel coexistem, sem unificar:** `PerfilAcesso` (novo — `admin_geral`/`coordenador`/`servidor`, controla acesso), `PapelUsuario` (existente — papel no fluxo de aprovação) e (removido) o antigo `UsuarioTenant.perfil`. O identity model (`Usuario` com CPF/e-mail/prefeituraId) e a `Sessao` são novos; `UsuarioAtual`/`UsuarioTenant` saíram.
- **Multi-tenant:** `Tenant` ganhou `id` e passou a ser a Prefeitura; `Processo`/`DocumentoGerado` ganharam `prefeituraId`. As consultas do client filtram pela prefeitura da sessão (admin vê tudo). Fonte de dados: `db.prefeituras`, `db.usuarios`, `db.credenciais`, `db.sessaoUsuarioId`.
- **Auth client-side:** sessão em `localStorage` (`geradocs.sessao`); guarda em `components/layout/GuardaSessao.tsx` no `(app)/layout`. Route group novo **`(auth)`** para a tela de login fora do shell. Não há `middleware.ts` — coerente com o mock `client-only`. `validaCPF` valida dígitos; erro de login genérico (anti-enumeração).
- **RBAC como fonte única** em `lib/auth/acesso.ts` (`rotaPermitida`, `navPrincipal`, `navSistema`). Sidebar e Header derivam do perfil (o admin não vê o fluxo de processos; o servidor não vê Configurações/Admin).
- **CPFs de demonstração** (`11111111111`…) são sequências repetidas que a validação real reprova; liberados por `CPFS_DEMO` só nesta fase, listados no login.
- **Telas novas:** `(auth)/login`, `admin/prefeituras`, `admin/servidores`, `admin/PainelAdmin` (painel do sistema), `perfil` (Meu Perfil). A aba "Usuários" de Configurações deixou de ser stub — lista/adiciona servidores reais da prefeitura da sessão.
- **`Input` do DS ganhou `type`/`autoComplete`/`onKeyDown`** (extensão retrocompatível) para os campos de senha/e-mail do login.

## 22. Static export (GitHub Pages): id do processo vira query param

O deploy é **static export** (`output: "export"`, com o `basePath` `/GeraDocsFrontend` declarado pela publicação — veja §71) publicado no GitHub Pages via GitHub Actions. Nesse modo o Next só gera HTML para os params listados em `generateStaticParams`; **rotas dinâmicas com id de runtime são impossíveis** — um processo novo (`PROC-2024-090`) nunca existiria no build e o acesso caía em 404 (era o bug: o `generateStaticParams` fixo em `{ id: "1" }` derrubava todo processo que não fosse "1", inclusive os das fixtures).

Correção: o id do processo (e o `tipo` do documento) deixaram de ser **segmento dinâmico** e passaram a **query param**. As rotas de processo viraram páginas estáticas fixas:

| Antes (dinâmico, quebrava) | Depois (estático) |
|---|---|
| `/processos/[id]` | `/processos/detalhe?id=` |
| `/processos/[id]/dfd` | `/processos/dfd?id=` |
| `/processos/[id]/documento/[tipo]` | `/processos/documento?id=&tipo=` |
| `/processos/[id]/etp` | `/processos/etp?id=` (redirect) |

- Cada `page.tsx` é um Server Component que envolve o `ClientPage` em `<Suspense>` — exigência do `useSearchParams()` sob static export. Os `ClientPage` leem `searchParams.get("id")`/`get("tipo")` no lugar de `useParams()`.
- **Não recrie rotas `[id]`/`[tipo]` para conteúdo de runtime.** Qualquer tela nova que dependa de um id gerado em runtime segue este padrão (query param + página estática).
- **DFD continua separado de `documento/`** de propósito: o DFD é *insumo* (Art. 6º — anexo + verificação por IA que emite `ParecerDFD`), **não** um dos seis `TipoDocumento` geráveis (Cotação, ETP, Mapa, TR, Edital, Contrato). Ver §19 e [`fluxo-contratacao.md`](fluxo-contratacao.md#insumos-que-não-são-documentos-gerados). Unificar as duas rotas seria misturar um insumo com os documentos gerados.
- ~~Limitação conhecida do mock: o "db" em memória reseta a cada carregamento de página, então um processo recém-criado só existe na sessão que o criou.~~ **Resolvida em 22/08/2026, no Bloco 9.3.** Processo, documento e seções vivem no servidor; recarregar a página não perde mais nada. A jornada de ponta a ponta escreve no ETP, recarrega e confere que o texto continua lá — para que a limitação não volte sem ninguém notar.

## 23. Primeira integração real: autenticação e recuperação de conta

A decisão de autenticação mockada registrada no §21 foi substituída para o fluxo de identidade. Login, refresh, `/me`, logout, solicitação e conclusão da redefinição de senha agora usam o backend Spring Boot em `/api/v1`; os demais módulos continuam mockados até possuírem contratos implementados no backend.

- `lib/api/auth-client.ts` concentra transporte, Problem Details, renovação deduplicada e mapeamento dos enums/DTOs Java para o modelo da interface.
- O access token JWT existe somente em memória. O refresh token rotativo é enviado pelo backend em cookie `HttpOnly` e nunca fica disponível ao JavaScript ou ao `localStorage`.
- `getSessao` tenta renovar o token após reload e confirma a identidade em `GET /me`. Requisições autenticadas repetem uma única vez após `401`, evitando ciclos infinitos.
- A rota estática `/redefinir-senha?token=` completa o link enviado por e-mail. O backend deve apontar para a URL do ambiente: `http://localhost:3000/redefinir-senha` no local, e a URL publicada (com o prefixo do Pages) em produção.
- A sessão real alimenta temporariamente os módulos mockados pela fachada existente. Isso preserva telas e hooks, mas dados de processos/configurações ainda não representam persistência real.

## 24. Integração real da administração de acesso

As telas de Administração e a aba de Secretarias deixaram de manipular a base em memória. `lib/api/access-client.ts` é a camada anticorrupção que converte os DTOs do Spring para `Tenant` e `Usuario`, e reutiliza o transporte autenticado de `auth-client.ts`.

- Prefeituras, departamentos e usuários são consultados/criados pela API real e o cache é invalidado pelos hooks TanStack Query após cada mutação.
- "Remover" passou a significar **desativar**: não há exclusão local nem perda silenciosa de histórico. Como o backend exige concorrência otimista, a camada lê a versão atual e envia `If-Match` antes da desativação.
- O formulário envia a senha inicial escolhida pelo administrador (mínimo de 12 caracteres); não existe senha padrão no frontend. CPFs de listagem são tratados como mascarados, conforme a resposta do servidor.
- Identidade visual, cabeçalho/rodapé e PCA permanecem temporariamente locais na tela de Configurações, pois ainda não possuem contrato/persistência no backend. A interface não deve apresentar essas opções como integração concluída.

## 25. Vocabulário de status reduzido a três

O fluxo de aprovação entre setores sai do produto: na Prefeitura de Ecoporanga ele acontece no GPI da E&L, e a plataforma termina na elaboração do documento (ver [`fluxo-contratacao.md`](fluxo-contratacao.md) e o [plano das diretrizes](plano-diretrizes-reuniao.md)). Com isso, quatro dos seis status de `StatusProcesso` passariam a existir sem nada que os produza.

**Decisão (20/08/2026):** `StatusProcesso` passa a ser `rascunho` → `em_elaboracao` → `concluido`. `em_revisao`, `aguardando`, `aprovado` e `rejeitado` são removidos.

- **Por que remover em vez de deixar inertes:** vocabulário é contrato de leitura. Um status que ninguém alcança continua aparecendo em tipo, em filtro e em `switch`, e quem chegar depois vai tentar usá-lo — a alternativa "custo zero agora" cobra juros em cada tela nova.
- **Custo aceito:** filtros, badges, dashboard e fixtures mudam junto. Os testes do Bloco 3 da [ordem de implementação](../../geradocs-backend/docs/ordem-de-implementacao.md) entram antes justamente para tornar essa mudança verificável.
- **O que sobrevive:** a trilha de auditoria. `TransicaoAprovacao` vira `EventoProcesso` (criação, troca de modalidade, geração de documento, retificação, encerramento, reabertura) — é o único registro do que aconteceu **dentro** da plataforma, já que o GPI só registra o que vem depois.
- **Encerramento:** ocorre quando todos os documentos do processo foram gerados, com a válvula de escape padrão do produto — encerrar mesmo assim, mediante justificativa registrada.
- **Reversão:** se um dia um ente sem sistema de protocolo precisar do fluxo interno, ele volta como módulo próprio de workflow, não como ressurreição destes status. Ver ADR §20, que esta decisão substitui no que toca ao vocabulário.

## 26. Primeira integração real de processos de compra

Criação e listagem de processos passam a usar `GET` e `POST /api/v1/procurement-processes`. A camada `lib/api/procurement-client.ts` traduz o contrato do Spring para o tipo de tela `Processo`, mantendo as views dependentes apenas dos hooks existentes.

- O servidor atribui o número `PROC-AAAA-NNNNNN` de forma atômica no `POST`; o wizard não exibe previsão numérica que possa colidir com outra criação.
- O seletor de secretaria envia o identificador real do departamento. Organização, usuário responsável e isolamento por tenant são derivados da sessão pelo backend, nunca enviados pelo navegador.
- O processo nasce como `DRAFT`/Rascunho. Os filtros para estados ainda não implementados retornam vazio, em vez de simular um estado inexistente no servidor.
- Depois de criar, o usuário volta para a lista integrada. DFD, detalhe, edição e geração documental permanecem mockados até os respectivos contratos e persistência serem implementados; portanto o wizard não redireciona mais para uma tela que não encontraria o novo UUID no mock.

## 25. Decisões de produto que fecham a remoção do fluxo de aprovação

Tomadas em 21/08/2026, junto com a §24. Fecham as cinco perguntas que o [plano das diretrizes](plano-diretrizes-reuniao.md) deixou em aberto.

### 25.1 Apontamentos por seção e parecer jurídico saem do produto

> **Revisada em 12/12/2026** pela ADR-094 do back-end: o parecer e o despacho voltam como insumo que o servidor recebe e anexa, e os apontamentos como lista de trabalho do próprio servidor. O fluxo de aprovação continua fora (§24 a §26): nenhum status, fila, papel ou aprovação volta, e o parecer segue emitido e assinado no sistema do órgão.

Nenhum dos dois sobrevive à remoção do fluxo. O `ApontamentoRetificacao` não vira revisão interna e não há campo para anexar o parecer do Art. 53 — ele é emitido e guardado no GPI.

**Por quê:** ambos existiam como peças do fluxo entre setores. Mantê-los "por precaução", sem quem os produza, deixaria dois conceitos na interface que ninguém alimenta — e conceito órfão é lido por quem chega depois como funcionalidade a usar.

**Consequência:** a retificação passa a nascer de um comando explícito do próprio elaborador ("Retificar documento"), não de um apontamento recebido. É o que a §26 abaixo assume.

### 25.2 Documento de modalidade anterior é mantido e marcado

Trocada a modalidade, o documento já gerado que deixa de ser cabível — o Edital num processo que virou Dispensa — **permanece no repositório**, marcado como "de modalidade anterior".

**Por quê:** ele existiu, foi elaborado por alguém e integra o histórico do processo. Apagar ou esconder apagaria o rastro de trabalho real; a marcação diz o que mudou sem fingir que não aconteceu.

### 25.3 A errata é anexo da versão, não documento do catálogo

A errata ("Onde se lê… Leia-se…") fica pendurada na versão que a originou, sem id próprio no repositório de documentos.

**Por quê:** os seis tipos do catálogo participam da matriz modalidade × documentos e da ordem canônica do fluxo. A errata não pertence a nenhuma das duas: ela é derivada de uma correção, não um artefato exigido pela lei para instruir o processo. Dar-lhe id próprio obrigaria a inventar posição e obrigatoriedade que a Lei 14.133 não prevê.

### 25.4 O CPF continua obrigatório no cadastro

Mesmo quando a chave de login mudar para e-mail ou matrícula (Fase D do [plano de consolidação](../../geradocs-backend/docs/plano-consolidacao.md)), o CPF segue exigido no cadastro do servidor.

**Por quê:** ele identifica o servidor de forma inequívoca em documento oficial, e essa necessidade é independente de como a pessoa entra no sistema. A minimização de dado pessoal continua valendo no **uso**: CPF de terceiro segue mascarado nas respostas, e só o próprio usuário vê o seu por inteiro.

## 26. `PapelUsuario` sai do modelo; o perfil de acesso é a fonte única

Com o fluxo de aprovação fora do produto (§24 e §25.1), `PapelUsuario` — servidor de compras, secretaria demandante, comissão, jurídico, gestor aprovador — descrevia posições de um fluxo que a plataforma não executa mais.

**Decisão (21/08/2026):** o tipo é removido. `Usuario.papel` deixa de existir e `EventoDoProcesso.papel` passa a usar `PerfilAcesso`.

- **Por quê:** sem o workflow, os dois vocabulários descreviam a mesma coisa — quem é a pessoa no sistema. Dois vocabulários paralelos para o mesmo conceito é como um deles fica errado sem ninguém perceber: era exatamente o que estava acontecendo, com `papelDa()` caindo em `servidor_compras` para todo mundo cujo vínculo não trouxesse papel.
- **O que era o defeito concreto:** o backend tornou `workflowRoles` opcional no mesmo dia. Com a lista vazia — que passa a ser o caso comum — o fallback silencioso atribuiria "Servidor de Compras" ao jurídico, ao coordenador e a quem mais entrasse.
- **O que se perde:** a distinção entre secretaria demandante e servidor de compras, que hoje não é usada em lugar nenhum. Se voltar a fazer falta, volta como atributo do vínculo, com uso definido — não como enum que ninguém lê.
- **Atualização de 09/09/2026:** `WorkflowRole` foi removido do backend pela
  ADR-014. O front-end não deve voltar a enviar ou derivar comportamento de
  `workflowRoles`; perfil de acesso e membership vigente são a referência.

## Rebaseline Pós-Integração (09/09/2026)

Após a integração das linhas de desenvolvimento, o contrato OpenAPI gerado e
o backend atual passam a ser a fonte de verdade para clientes e telas. Etapas
históricas que dependiam de `workflowRoles`, inclusive a antiga proposta de
transferência organizacional, não devem ser retomadas sem redesenho. O plano
vigente está em [rebaseline pós-integração](../../geradocs-backend/docs/rebaseline-pos-integracao.md).

## 27. `lib/dominio/` — a regra sai do mock e da tela

Até 21/08/2026 a regra de negócio do front-end morava dentro de `lib/api/client.ts` (o banco em memória) e, em parte, dentro das próprias telas: o cálculo de progresso do documento, quais seções travam a geração, o que conta como pendência do processo e os indicadores do painel.

Isso quebrava a promessa registrada em [`estrutura.md`](estrutura.md) de que, na integração, "só os corpos destas funções trocam": a regra morreria junto com o mock, ou viraria duplicação silenciosa com o back-end.

**Decisão:** as regras passam para `lib/dominio/`, como funções puras — sem React, sem `fetch`, sem estado. `client.ts` e as telas passam a consumi-las.

| Módulo | O que guarda |
|---|---|
| `escopo.ts` | Quem enxerga qual prefeitura |
| `indicadores.ts` | Indicadores do painel e resumo do repositório |
| `processo.ts` | Pendências do processo e regra de encerramento |
| `secoes.ts` | Progresso, seções indispensáveis e quando o documento pode ser gerado |
| `versionamento.ts` | Incremento de versão, histórico e o rótulo `RETIFICADO` |
| `identidade.ts` | Primeiro nome e iniciais do avatar |
| `numeracao.ts` | `PROC-AAAA-NNN`, `DOC-AAAA-NNNN` e o título do arquivo gerado |

### O defeito que a extração revelou

`iniciaisDe` existia em **três cópias** — no mock, no cliente de autenticação e
no de acesso — e elas **divergiam**: para um nome de uma palavra só, duas
devolviam `"MM"` e a terceira devolvia `"M"`. O mesmo servidor aparecia com
avatares diferentes conforme a tela que tivesse carregado o dado.

Pior: havia um teste afirmando `"MM"`. Ele passava porque exercitava uma das três
implementações, sem que nada indicasse que existiam outras duas. A unificação o
derrubou, e a correção do teste é a prova de que a regra passou a ter um dono
só — `"M"`, porque repetir a mesma letra não é inicial de nada.

### A natureza da cópia

Quando o back-end assumir cada módulo, **estas regras passam a ser autoritativas no servidor**. A cópia daqui permanece apenas como *affordance* de interface — habilitar botão, mostrar pendência, calcular progresso — e **nunca como fonte de verdade**.

A distinção importa na hora de divergirem: se a tela diz que pode gerar e o servidor recusa, quem está certo é o servidor, e o defeito é da cópia. O caminho de correção é sempre alinhar o front ao back, nunca o contrário.

### O que ficou de fora, e por quê

`lib/api/client.ts` e `lib/api/hooks.ts` continuam fora do gate de cobertura. O motivo mudou: não é mais "serão apagados no Bloco 4/5", é que **o que sobrou neles não é domínio**. `client.ts` virou um armazenamento em memória com funções finas sobre arrays, e `hooks.ts` é invólucro do TanStack Query. Cobri-los a 100% mediria fixture e cola de framework, e o número subiria sem que nada ficasse mais verificado — enquanto cada módulo entregue pelo back-end apaga um pedaço deles.

## 28. A chave de login é um descritor, não um campo de CPF

Até 21/08/2026 a tela de login era uma tela de CPF: rótulo, placeholder, máscara, validação, `autoComplete` e a mensagem de erro estavam escritos literalmente em `app/(auth)/login/page.tsx`, e `client.ts` chamava `limpaCPF` antes de enviar. Trocar a chave — o que já se sabia necessário, porque nem toda prefeitura quer o CPF na porta de entrada — seria mexer nesses cinco pontos e torcer para não esquecer nenhum. Esquecer o `autoComplete`, por exemplo, faria o gerenciador de senhas oferecer o CPF salvo num campo de e-mail.

**Decisão:** `lib/auth/identificador.ts` descreve a chave inteira em um objeto — rótulo, placeholder, `inputMode`, `autoComplete`, máscara, normalização, validação e mensagem de formato. A tela renderiza o descritor e não sabe qual é a chave. O tipo ativo vem de `NEXT_PUBLIC_LOGIN_IDENTIFIER`, com CPF como padrão, e precisa coincidir com o `geradocs.auth.login-identifier` do back-end (ADR-015 lá).

**Consequências:**

- `autenticar()` envia `identifier` no lugar de `cpf`. O back-end aceita os dois durante a transição, mas o front já migrou.
- A normalização deixou de ser do `client.ts` e passou a ser do descritor: quem sabe o que fazer com o valor digitado é a chave ativa.
- A mensagem de credencial recusada passou a ser `«Rótulo» ou senha inválida.`, o mesmo texto que o back-end devolve no 401 — antes dizia "CPF" mesmo quando a chave não era CPF.
- `app/(auth)/login/page.test.tsx` roda a tela nas três chaves. Enquanto passar, "trocar a chave custa uma variável de ambiente" é fato verificado, e não intenção escrita aqui.

**Matrícula e decreto de nomeação** entraram em `Usuario` e no cadastro de servidores, com a busca da listagem passando a aceitar nome **ou** matrícula — atendendo ao caso levantado na reunião, o de localizar o servidor desligado pelo número que o RH usa. A busca vai ao servidor (com espera de 300 ms) porque quem conhece a matrícula de quem não está na página é ele; filtrar só o que já foi carregado esconderia justamente o servidor procurado.

**Divergência registrada:** o passo 6.6 do plano previa *edição* de matrícula em `perfil/`. Ela ficou somente leitura ali, editável apenas no cadastro em `admin/servidores`. O motivo é o próprio ADR-015: quando a matrícula for a chave de login, deixar a pessoa alterar a própria matrícula é deixá-la alterar o próprio identificador de acesso. É a mesma razão pela qual o CPF já era somente leitura nessa tela.

## 29. O contrato passou a afirmar, e os `??` sumiram

A §27 registrava que `client.ts` e `hooks.ts` ficavam fora do gate de cobertura, e a pendência do Bloco 2 registrava que a especificação OpenAPI não declarava campo obrigatório — o springdoc marcava **tudo** como opcional, porque não tem como saber o que é nulo de verdade.

As duas coisas se encontravam num sintoma só: o cliente gerado tratava como incerto o que o servidor sempre envia, e o mapeamento enchia o código de `??` para satisfazer o compilador em caminhos que nenhuma resposta real alcança. Cobertura de branch travada, e — pior — um contrato que não afirmava nada para quem integra.

**Decisão:** o back-end ganhou um `ModelConverter` que inverte o padrão — componente de record é obrigatório, a menos que anotado `@Nullable`. A ausência virou decisão declarada, visível em revisão. Os tipos foram regerados e os `??` sem caminho saíram.

**O que mudou de comportamento, e não só de tipo.** Três testes afirmavam que resposta incompleta devia ser preenchida com vazio: CPF, e-mail, cargo, e perfil de acesso caindo em `"servidor"`. Isso fazia sentido quando *tudo* era opcional no contrato. Deixou de fazer: hoje e-mail, perfil e situação são declarados obrigatórios, e resposta sem eles não é campo ausente — é servidor quebrado, proxy no caminho ou versão incompatível. Preencher com vazio montaria uma sessão que parece válida e não é, e o perfil assumido faria a pessoa entrar com menos acesso do que tem e abrir chamado de permissão. Agora vira `502` explícito.

Ficaram os `??` dos campos que são de fato opcionais: CPF de cadastro pendente, cargo, matrícula, decreto, último acesso e a organização do administrador global.

**Cobertura:** os quatro números — linha, branch, statement e função — estão em 100% e deixaram de ser catraca para virar piso. Uma queda é regressão, não flutuação.

**O que continua fora do gate, e por quê.** `client.ts` e `hooks.ts`. O motivo não é dívida: `client.ts` é o banco em memória que o back-end vem substituindo fatia por fatia — hoje são funções finas sobre arrays de fixture, e ele some junto com os Blocos 8 a 11; `hooks.ts` é invólucro do TanStack Query, e testá-lo mediria o TanStack, não o produto. Cobri-los levaria o número a 100% sem que uma regra a mais ficasse verificada.

## 30. Bloco 8 — o que a interface passou a dizer

Três das quatro fatias deste bloco têm a mesma forma: a plataforma **sabia** de algo e não dizia.

**Troca de modalidade.** *(Revisto em 14/10/2026, ADR-047 do back-end: a troca passou a acrescentar o que a nova modalidade exige e a não tirar nada — o que deixou de ser previsto continua no processo, sem ser cobrado no encerramento, e sai só se o servidor o retirar. O texto abaixo registra a decisão original.)* Trocar Pregão Eletrônico por Dispensa do Art. 75 faz o Edital deixar de existir naquela contratação. Se ele já foi gerado, continua no acervo contradizendo o processo — e esse aviso vem separado dos demais porque é o mais grave. `AlertaOrientacao` nasceu aqui e é o padrão de todos os alertas do produto: **orienta e deixa seguir**. Bloquear seria pior de duas formas — a regra pode estar errada para o caso concreto, e o servidor contornaria a plataforma por fora, perdendo o registro; e travar transforma orientação em obstáculo, que é o que fez o fluxo de aprovação sair do produto (§24).

**Rótulo RETIFICADO.** `rotuloDaVersao` existia desde o Bloco 5 e não era usado em lugar nenhum. Agora o rótulo vai ao badge, ao cabeçalho e — principalmente — ao **título do arquivo**: o documento sai da plataforma, é anexado ao processo no sistema da prefeitura, impresso, encaminhado. Fora daqui o badge não viaja junto; o título, sim. Retificar não é regerar, e só a retificação declarada entra na trilha: marcar toda regeração como retificação esvaziaria a palavra onde ela tem peso. Erro material e alteração substancial ficam separados porque a segunda costuma exigir republicação — e é isso que o controle pergunta.

**Dispensa de seção.** O Art. 18, § 2º admite dispensar incisos *mediante justificativa*. Sem registrá-la, a seção em branco some do documento e ninguém distingue o inciso que não se aplica daquele que ninguém preencheu. O parágrafo precisava de onde nascer: o documento gerado era só metadado. `corpoDoDocumento` monta as seções resolvidas na ordem e é o que o Bloco 11 vai serializar — a regra de produto fica no domínio, DOCX e PDF são trabalho de adaptador.

**Dado sintético marcado.** `tenantDa()` fabrica timbre, cabeçalho, rodapé e exercício do PCA. Configuração inventada exibida como real é pior que campo vazio: campo vazio a pessoa preenche; valor plausível ela confere uma vez, aceita, e o documento sai com um cabeçalho que ninguém decidiu — e que ela vai jurar ter configurado. A marca é discreta e presente: alerta grande em quatro campos vira ruído que se aprende a ignorar. A lista em `lib/dominio/sintetico.ts` é fonte única, cada entrada diz em que bloco o campo passa a vir do servidor, e um guarda-corpo quebra o build se um campo declarado não estiver marcado em tela nenhuma.

**Dois guarda-corpos novos.** O nº 7 (`aria-describedby` em botão travado por regra de negócio) estava como `it.todo` desde o Bloco 1, adiado por depender de estender o `Button` — o que o 8.1 precisou fazer de qualquer forma. Ao virar executável apontou **onze** botões, não os três previstos. O nº 8 é o de dado sintético. O arquivo de guarda-corpos não tem mais nenhuma pendência declarada.

## 31. O front-end sai do mock para processo, documento e seções

Até 22/08/2026 o processo, o documento e as seções viviam num banco em memória dentro de `lib/api/client.ts`. Era isso que fazia um processo recém-criado sumir ao recarregar a página — a limitação registrada na §22.

**Decisão:** esses três fluxos passam a usar a API real, pelos tipos gerados do contrato. `client.ts` continua existindo como fachada, e é isso que permitiu a migração não tocar em nenhuma tela: as páginas chamam as mesmas funções, que agora falam HTTP.

**O que mudou de dono:**

| Antes (mock) | Agora |
|---|---|
| Processo: criar, listar, ler, editar | Servidor |
| Documento: abrir, salvar seção, gerar seção, concluir | Servidor |
| Catálogo de seções (Art. 18) | Servidor |
| Regra de conclusão e corpo do documento | Servidor — a cópia do front continua como *affordance* |
| Acervo: identificador `DOC-`, formato, tamanho | Ainda local, até o Bloco 11 produzir o arquivo |
| Trilha do processo, parecer do DFD, indicadores, configuração do órgão | Ainda local |

**Três decisões que o código passou a expressar:**

- **A versão do documento vem do servidor.** Contá-la no cliente faria duas abas divergirem sobre qual é a versão vigente.
- **A geração devolve o texto para o rascunho e não o grava.** Quem decide se aquilo entra no documento é quem assina.
- **`If-Match` com a versão que a tela leu.** A API substitui o recurso inteiro, então o que não muda é reenviado como está — e um PATCH que omitisse o valor estimado o zeraria.

**O mock encolheu de verdade**, não só de fachada: saíram o armazenamento de seções, o conteúdo de demonstração do ETP e a geração de texto simulada. O que sobrou em `client.ts` é o que ainda não tem contrato — e some conforme os blocos seguintes entregam.

## 32. Previsão no PCA: a tela separa o que a plataforma encontrou do que o servidor afirmou

O Art. 18, § 1º, II exige **demonstração** da previsão no Plano de Contratações Anual. Demonstrar é apontar o item — "está no PCA" sem dizer onde não demonstra coisa alguma, e é isso que o painel do inciso II cobra.

**Decisão:** o painel tem quatro estados e nenhum deles é ambíguo. A plataforma encontrou o item no plano importado (por igualdade, por termos ou por aproximação); ou o servidor informou qual é. **`FORMA_DA_PREVISAO` dá rótulo e explicação a cada um**, e "Informado por você" nunca aparece com a mesma cara de "Encontrado no PCA". Fundir os dois faria a tela parecer ter conferido algo que ninguém conferiu — e é o documento do servidor que vai ao controle depois.

**Item fora do plano não trava.** Contratação fora do PCA existe e exige justificativa, não bloqueio. O painel alerta, diz por que não trava, e a citação sai mesmo assim: ela enumera o que ficou de fora e deixa a justificativa entre colchetes, visível. É o padrão do `AlertaOrientacao` (§24) aplicado a mais um lugar.

**A citação é composta no servidor.** A tela mostra o parágrafo para leitura antes de gravar — é texto que entra em processo administrativo —, mas quem o monta é o domínio, e é ele que o snapshot da versão congela. Montá-lo aqui criaria duas fontes para a mesma frase.

**A aba de PCA em `/configuracoes` deixou de mentir.** Ela dizia "PCA carregado com sucesso, 247 itens de contratação indexados" a partir de uma fixture, aceitava PDF, XLSX e DOCX que nada lia, e afirmava que "o modelo utilizará este PCA" quando nenhum modelo existe. Agora aceita **CSV**, envia o conteúdo do arquivo, e o número que exibe — *itens indexados* — é o que o servidor devolveu. Que só CSV seja lido está escrito na tela, com o formato da linha: limitação declarada é limitação; limitação escondida é defeito.

**`pcaAno` saiu de `DADOS_SINTETICOS`** — o exercício agora é o do plano importado, e não o ano do calendário. E `Tenant.pca` saiu do tipo: era configuração fabricada por `tenantDa()` que nenhuma tela consome mais.

**Três `saiEm` estavam errados e foram corrigidos.** Timbre, cabeçalho e rodapé diziam "Bloco 10", mas nenhum passo do Bloco 10 os entrega — eles nascem com os templates publicados, no 11.1. Indicadores e parecer do DFD diziam o mesmo e dependem de trabalho que ainda não tem passo, então foram para o Bloco 12. O guarda-corpo cobra que cada campo declare seu bloco de saída; ele não tinha como cobrar que o bloco declarado fosse o certo.

**Um defeito anterior apareceu no caminho.** Desde que o front deixou o mock (§31), as seções vêm da API — e a API não conhece `painel`, que é assunto da tela. O campo morria no mapeamento, e os painéis de quantidades, ATA e valor **não apareciam mais**. Nenhum teste percebeu porque nenhum testava a seção *depois* da volta pelo servidor. `painelDaSecao(tipo, codigo)` faz a junção pelo código, e o teste que o guarda diz por que existe.

**`FormField` ganhou `htmlFor`.** O rótulo não envolve o controle — vem antes, como irmão —, então sem ligação explícita não havia associação nenhuma. Os campos deste painel passaram a usá-lo, e os demais ficaram como dívida aberta. **Fechada no mesmo dia, no §33:** a ligação passou a ser automática, por contexto, e alcança os 49 campos.

## 33. O ciclo de vida do processo sai do mock, e a cobertura deixa de ter exclusões

Ao auditar o Bloco 10 a pedido, apareceram **três defeitos da mesma família**: o dado passou a vir do servidor e a escrita continuou na fixture.

| Onde | O que acontecia |
|---|---|
| **Encerrar / reabrir processo** | `processoOuErro` procurava em `processosFixture`. Todo processo criado pela API caía em "não encontrado" — o botão da tela de detalhe **estourava** |
| **Editar usuário** | `atualizarUsuario` procurava em `usuariosFixture`. A lista já vinha do servidor: editar qualquer pessoa real falhava |
| **Salvar a configuração do órgão** | Gravava na fixture e a tela dizia "salvo". Recarregar desfazia — e este é o pior dos três, porque **parecia funcionar** |

Os três foram para a API. O backend ganhou `CLOSED`, `POST .../closure` e `POST .../reopening`, com a regra de produto onde ela pertence: **documento pendente não impede o encerramento, exige justificativa** — e quem sabe o que falta é o servidor, que conhece os documentos concluídos. `exigeJustificativaParaEncerrar` saiu do front-end: manter a regra dos dois lados é como eles divergem.

**A cobertura não estava em 100%.** Estava em 100% *do que o gate media*. `lib/api/client.ts` e `lib/api/hooks.ts` estavam excluídos desde o Bloco 7, com justificativa registrada no §27 — um era "o mock encolhendo", o outro "invólucro do TanStack". As duas envelheceram: **22 das 58 funções da fachada já falavam com o servidor**, e as escolhas de invalidação dos hooks são regra de produto, não de biblioteca (citar o PCA grava texto no documento, e por isso precisa invalidar as seções e o corpo).

Excluídas, elas escondiam exatamente os defeitos acima. **As exclusões acabaram** — o gate cobre `lib/**` inteiro, em 100% de linha, branch, statement e função.

Cobrir revelou três trechos **sem caminho de execução**, e eles saíram em vez de ganharem teste: a busca da prefeitura por id em `montarSessao` (só quem está logado edita o próprio perfil), o fallback `?? []` do histórico de versões (todo documento tem histórico desde a criação) e um `pendingDocuments` público que ninguém chamava.

**Rótulo sem campo.** `FormField` renderiza o `<label>` como irmão do controle. Sem ligação explícita não havia associação nenhuma em **47 dos 49 campos do produto**. *Correção de 22/08/2026, medida depois:* o efeito não era "campo sem nome nenhum" — quase todo controle tem `placeholder`, e o leitor de tela anunciava o placeholder. O defeito é real e menor do que a primeira redação deste parágrafo dizia: placeholder **não é rótulo** — ele some quando a pessoa começa a digitar, e some justamente para quem precisa reler o que o campo pede. A ligação é por `aria-labelledby` a partir de um contexto, e não por `htmlFor`, porque um `FormField` pode envolver mais de um controle — dois elementos com o mesmo `id` seriam DOM inválido, e o segundo voltaria a ficar sem nome. `aria-label` escrito à mão continua vencendo. Um teste prova a ligação para **cada tipo de controle**, porque um controle novo entraria sem nome e ninguém notaria.

**Cinco `saiEm` apontavam para blocos errados.** Timbre, cabeçalho e rodapé diziam "Bloco 10", que não os entrega — foram para o 11.1, com os templates publicados. Parecer do DFD e indicadores não tinham bloco nenhum, e por isso o plano ganhou o **Bloco 12**, que é o endereço do que a interface ainda fabrica. O guarda-corpo exige o formato "Bloco N" e é o que impede a lista de virar permanente; ele não tem como cobrar que o bloco declarado exista.

## 34. O que os guarda-corpos não alcançavam

A segunda auditoria do Bloco 10 não procurou defeitos: procurou **o que os testes existentes não conseguiriam ver**. Achou três coisas.

**O e2e de acessibilidade nunca tinha visitado uma tela de formulário.** Visitava login, painel e lista. Agora visita também `/processos/novo`, `/configuracoes`, o editor de documento e o detalhe do processo — quatro páginas onde os campos vivem.

**Mas ele não teria pego o defeito de rótulo, e isso foi medido, não suposto.** Com a associação removida de propósito, o axe relata exatamente o mesmo resultado: ele aceita `placeholder` como nome acessível. Duas consequências. A primeira é que o parágrafo do §33 sobre "anunciados como caixa de edição e nada mais" estava **errado** e foi corrigido — o leitor de tela anunciava o placeholder. O defeito continua sendo defeito, porque placeholder some quando a pessoa começa a digitar, e some justamente para quem precisa reler o que o campo pede. A segunda é que o guarda daquela regra é o teste de unidade, controle a controle, e isso está escrito nos dois lugares para ninguém confundir de novo.

**A exceção de `color-contrast` descrevia um problema menor do que o real.** Ela dizia "12 no painel e 6 na lista, todas na sidebar navy" — porque a varredura nunca tinha visitado formulário. Nas telas novas aparecem violações em **superfície clara**, e piores que as da sidebar:

| Token | Sobre | Razão | Onde aparece |
|---|---|---|---|
| `text-text-faint` `#cbd5e1` | `#f1f5f9` | **1,35:1** | atalho ⌘K |
| `text-text-faint` `#cbd5e1` | branco | **1,48:1** | "Não definido" no resumo do processo |
| `text-text-muted` `#94a3b8` | `#f8fafc` | **2,45:1** | passos do formulário |
| `text-text-muted` `#94a3b8` | branco | **2,56:1** | rótulos do resumo |

A WCAG AA exige 4,5:1. **A decisão de quem mantém os tokens foi corrigir**, e ela veio no mesmo dia:

| Token | Antes | Agora | Pior razão em superfície clara |
|---|---|---|---|
| `--color-text-3` | `#64748B` | `#4E5A6E` | 4,34 → **6,37** |
| `--color-text-muted` | `#94A3B8` | `#556074` | 2,45 → **5,79** |
| `--color-text-faint` | `#CBD5E1` | `#5F6B80` | 1,35 → **4,91** |

`text-3` entrou junto sem ter sido pedido, e o motivo é que sem ele a escala ficaria fora de ordem — o nível mais escuro dos três seria o mais claro na tela. A escala continua com três níveis distintos; ela só deixou de ter níveis ilegíveis.

**`color-contrast` passou a valer no gate**, e a exclusão que sobrou é **por token, não por página**: só o que estiver sobre o navy (`text-on-dark-*`, de 2,65:1 a 3,73:1) fica de fora, porque corrigi-lo é mexer na paleta da sidebar. Excluir a `<nav>` inteira por seletor apagaria as outras regras graves justamente onde fica a navegação.

**O gate morde**: com o token antigo de volta, a suíte reprova em cinco telas.

**E ele achou um defeito de verdade no primeiro uso.** O cartão de documento bloqueado usava `opacity-70` no contêiner inteiro. A 70% os cinzas caem para ~3,2:1 — e o que ficava ilegível incluía a etiqueta "Requer ETP e TR", ou seja, exatamente a frase que explica por que o cartão está bloqueado. Trocado por `bg-ice`: a distinção visual continua, o texto volta a ser legível.

Esse defeito aparecia como **teste intermitente** — reprovava em duas de cada três execuções da suíte inteira e passava sempre quando rodava sozinho, porque quantos cartões estão bloqueados depende de a consulta de documentos ter respondido ou não. É o pior formato de defeito: some quando se vai investigá-lo. Cinco execuções seguidas da suíte, 20/20, depois da correção.

**Código morto que mentia.** `getProximoNumeroProcesso` devolvia `PROC-2024-091` de um contador de fixture, enquanto o servidor emite `PROC-2026-000014`. Nenhuma tela o usava — mas ele estava exportado, com hook e chave de cache, esperando alguém chamá-lo. Saiu, junto com `db.usuarios`, `db.prefeituras` e três contadores que ninguém lia mais.

## 35. O arquivo passa a existir na tela, e três rótulos meus estavam errados

O Bloco 11.1 fez o servidor imprimir DOCX e PDF de verdade. A tela continuou mostrando o que fabricava — e é a mesma família de defeito que este projeto já corrigiu três vezes: **o dado passou a existir de um lado e o outro seguiu inventando**.

| O que a tela mostrava | De onde vinha | Agora |
|---|---|---|
| Formato (`"DOCX + PDF"`) | Constante por tipo de documento, igual para todo processo | Os formatos que foram impressos |
| Tamanho (`"196 KB"`) | Constante por tipo, no catálogo | Os bytes que o servidor mediu |
| Identificador (`DOC-2024-0159`) | Contador local | O identificador da geração no servidor |
| Botão de download | `showToast("disponível na integração com o backend")` | Baixa o arquivo, autenticado |

**O download não podia ser uma âncora.** `href` apontando para a rota do arquivo daria **401** — a autorização vai no cabeçalho, e âncora não leva cabeçalho. Os bytes vêm por `baixarProtegido`, que passa pela mesma renovação de token das demais chamadas; o nome do arquivo vem do `Content-Disposition`, porque é o servidor que sabe o número do processo e a versão.

**Um indicador parou de interpretar de volta o que a interface tinha escrito.** `resumirDocumentos` somava armazenamento fazendo `parseInt("312 KB")` — número que a própria tela fabricou, formatado como texto e depois lido como número para virar métrica de painel. Agora soma os bytes.

**Três `saiEm` que eu mesmo tinha escrito estavam errados.** Em 22/08 movi timbre, cabeçalho e rodapé para o "Bloco 11", dizendo que "nascem com os templates publicados". O 11.1 publicou template de **layout** — margem, fonte, tamanho — e não configuração por órgão. Foram para o Bloco 12, que ganhou um passo (12.2b) descrevendo o que falta de verdade: onde o brasão mora, e como o layout do órgão convive com um template que é imutável de propósito.

**E faltava um guarda.** O `contracts/openapi_v1.json` daqui ficou dois passos atrás do que o back-end publicava, e nada avisou: `npm run tipos` é manual, e tipo velho não dá erro de compilação — ele descreve um servidor que não existe mais, e a tela só descobre em produção. Agora um teste compara os tipos gerados com o contrato versionado, e `npm run contrato:conferir` compara o contrato com o do back-end. O teste alcança a metade local; a outra depende dos dois repositórios lado a lado, e isso está escrito nele.

## 36. Primeiro acesso: a tela deixa de pedir a senha de outra pessoa

O back-end passou a sortear a senha de quem é cadastrado (ADR-021). A tela pedia essa senha ao coordenador — e ela ficaria valendo para sempre, conhecida por quem a digitou.

**O campo "Senha inicial" saiu dos dois formulários.** No lugar, depois de cadastrar, a senha sorteada aparece **uma vez**, com botão de copiar e o aviso de que não volta a aparecer. É o único instante em que ela existe fora do hash: quem fecha a caixa sem anotar precisa recadastrar ou usar a recuperação por e-mail — e o componente diz isso antes, não depois.

**A troca no primeiro acesso substitui a aplicação inteira**, e não é mais um aviso dentro dela. O servidor recusa qualquer outra rota enquanto a senha for provisória; sem esta tela, a primeira ação daria **403** e pareceria falta de permissão.

**É a única trava do produto que não "orienta e deixa seguir" (§24).** A diferença é de quem é a decisão. As outras travas tirariam do servidor uma escolha que é dele — encerrar processo com pendência, contratar fora do PCA. Esta não tira decisão nenhuma: ela impede que **outra pessoa**, quem cadastrou e leu a senha, trabalhe como se fosse ele.

**Os impedimentos são ditos, não só desabilitados.** Senha curta, confirmação diferente e "repetiu a provisória" têm mensagem própria no `aria-describedby` do botão — o guarda-corpo nº 7 aplicado a uma tela que, por definição, é a primeira que a pessoa vê.

## 37. O primeiro uso real: a senha que ninguém viu, o perfil que ninguém alcançava

O §36 foi escrito contra o contrato, não contra alguém usando o produto. O primeiro teste real derrubou três coisas dele.

**A senha sorteada nunca aparecia.** O banner das credenciais era montado **dentro** do painel de cadastro, e o mesmo `onSuccess` que o preenchia chamava `setNovo(false)` — ele nascia desmontado. O servidor era gravado no banco e ninguém conseguia acessá-lo. O mesmo defeito, linha por linha, estava na aba de servidores das Configurações. Agora o banner vive fora do painel, e há teste de tela que fecha o painel e cobra a senha na tela depois disso.

**A senha sozinha não era o que precisava ser entregue.** Mostrar só a senha obrigava quem cadastra a lembrar sozinho de que se entra com o CPF. O componente passa a mostrar o par — acesso e senha — com um botão que copia os dois de uma vez.

**A trava do primeiro acesso vira aviso (ADR-022).** A tela que substituía a aplicação inteira saiu; no lugar, uma faixa no alto com o caminho da troca a um clique e um "Agora não" que vale enquanto a aba estiver aberta. Isto reverte o §36 na parte da trava e realinha o primeiro acesso com a regra do produto (§24): a plataforma orienta e não trava. O §36 abria exceção a ela; esta seção fecha a exceção. O argumento de segurança do §36 continua verdadeiro — durante a janela, quem cadastrou pode agir como a pessoa —, mas a trava não fechava essa janela: ela começa quando a senha é entregue, fora do sistema, e recusar tudo a quem já provou a credencial só empurrava a pessoa a trocar sem ler o que assinou.

**Ninguém alcançava o próprio perfil.** O menu do usuário escondia "Meu Perfil" para o `admin_geral` — e a página, quando alcançada, editava um objeto em memória: recarregar apagava tudo. Agora o cartão do usuário na barra lateral leva ao perfil, para todo perfil de acesso, e a página mudou de natureza: **os dados cadastrais são leitura**. Nome, CPF, matrícula e decreto compõem o registro dos processos que a pessoa assina; quem os altera é a administração, em Servidores, e a tela diz isso. O que é da pessoa — a foto e a senha — ela muda ali.

**A foto de perfil não viaja no JSON.** Vem de rota autenticada, o que impede apontar o `src` de um `<img>` direto para ela: os bytes são buscados com o token e viram object URL, revogado quando a foto muda. Um componente só (`FotoDePerfil`) atende barra lateral, perfil e ficha do servidor — repetir esse arranjo em cada tela é como uma delas acaba mostrando iniciais para quem já pôs foto.

**A administração redefine a senha de quem esqueceu.** Ficha do servidor aberta pela listagem, com confirmação antes: a senha atual deixa de valer e as sessões abertas caem. A senha nova aparece no mesmo componente de credenciais, uma vez.

**Dois campos do contrato eram descartados na tradução.** `mapearSessao` não copiava `registrationNumber` nem `appointmentDecree`, e a tela de perfil mostrava "—" para dois dados que o servidor conhece desde sempre. É a mesma família de defeito do §33 e do §35 — o dado passou a vir do servidor e este lado continuou inventando —, agora com teste que fixa os dois campos.

**O piso da senha caiu de 12 para 8 caracteres**, por decisão do cliente (ADR-022). Os dois lados do limite estão em teste: enfraquecer um parâmetro de segurança sem verificação é como ele acaba enfraquecido de novo, sem ninguém decidir.

## 38. A linha inteira abre a ficha, e o CPF se revela sob pedido

**O nome deixa de ser hiperlink.** A linha inteira da tabela abre a ficha do servidor — clicar na matrícula ou na prefeitura faz o mesmo que clicar no nome. O nome continua sendo um `<button>`, agora sem sublinhado e na cor do texto: `<tr>` não recebe foco, e sem esse controle a ficha seria inalcançável pelo teclado. Ele não tem `onClick` próprio — o clique, inclusive o vindo do Enter, sobe para a linha; um segundo handler alternaria a ficha duas vezes e ela fecharia sozinha. O botão de desativar interrompe a propagação, senão desativar abriria a ficha de quem acabou de ser desativado.

**O CPF ganha um botão de revelar, e revelar é um pedido ao servidor (ADR-023).** Não é `toggle` de aparência: a listagem mascara no servidor, o número inteiro não chega à tela antes de alguém pedir, e cada pedido vira linha de auditoria com quem revelou, de quem e quando. Revelado, o botão sai — clicar de novo só geraria outra linha na trilha. Fechar a ficha volta ao mascarado: o número não fica guardado na aplicação.

A tela de servidores entrou na suíte de acessibilidade. É onde "abre no clique mas não no teclado" passaria despercebido.

**Duas correções no dia seguinte, do primeiro uso.** A caixa de credenciais mostrava como "Acesso" o CPF **mascarado** — `***.***.***-74` copiado e entregue não abre porta nenhuma. No cadastro, a chave passa a ser o CPF que quem cadastra acabou de digitar; na redefinição, a ficha revela o número (a mesma revelação da ADR-023, reaproveitada — uma linha na trilha, não duas). Se a revelação falhar, a senha continua aparecendo com a chave mascarada: perdê-la seria irreversível, e a chave a pessoa consegue de outro jeito.

E o botão do CPF virou de fato um botão de dois estados — antes ele sumia ao revelar, e não havia como voltar a esconder sem fechar a ficha. Ganhou `IconEyeOff`, `aria-pressed` e o par de rótulos. Ocultar não desfaz a revelação: mostrar de novo não repete o pedido ao servidor, porque a revelação já aconteceu e já está registrada.

## 39. Uma rolagem, um beco a menos e um número que não existe ainda

**O `sr-only` esticava o documento.** O shell é `h-dvh overflow-hidden` com o conteúdo rolando dentro do `main` — uma barra de rolagem, portanto. Havia duas, e a página terminava numa faixa branca. A causa: `sr-only` é `position: absolute`, e o `main` não era bloco de contenção de ninguém. Um aviso de leitor de tela no fim de um formulário longo aterrissava na sua posição estática, centenas de pixels abaixo da dobra, **fora** do `main` — e o documento crescia com ele. Medido: `documentElement.scrollHeight` 1077 numa janela de 720; com `position: relative` no `main`, 720. O ajuste é de uma palavra e vale para toda tela do shell, não só para o assistente.

**Palavra longa sem espaço arrastava a tela.** O resumo lateral repete o que foi digitado; sem `break-words`, 120 caracteres sem espaço empurravam o painel 549 px para fora. Rolagem horizontal esconde conteúdo sem avisar.

Nenhum dos dois aparece em teste de componente — jsdom não faz layout. Foram para o Playwright, e os três testes falham com a correção revertida.

**"Será definido pelo servidor" saiu.** Ambíguo justamente aqui: nesta plataforma *servidor* é a pessoa que usa o sistema. E vinha em monoespaçada destacada — a formatação reservada a identificador de verdade (`PROC-2026-000007`), o que fazia parecer que já existia um número. Virou "Gerado na criação", em texto secundário.

**Órgão sem secretaria era um beco.** O seletor trazia só "Selecione a secretaria...", "Continuar" ficava desabilitado e a tela não dizia por quê nem quem resolve. O servidor **exige** a secretaria — é dela que sai a lotação do processo —, então a saída não é liberar o passo, e sim dizer de quem é a próxima ação: o coordenador recebe o link para Configurações; quem não cadastra secretaria recebe o recado de pedir a ele. É a §24 aplicada a um caso em que orientar não é opcional.

## 40. A trilha do processo passa a existir (12.1)

O passo dizia que a trilha "vive em memória do navegador". Ao implementar, a premissa se mostrou pior: **nenhuma tela a mostrava**. `getTrilha`, `EVENTO_LABEL` e o campo `trilha` das fixtures eram código morto — dez processos de fixture carregavam uma trilha inventada que ninguém lia. A metade de front do 12.1 não foi trocar a fonte: foi a trilha passar a existir.

**Ela mostra o que o servidor registrou, e só.** Criação, edição, encerramento e reabertura, do mais recente ao mais antigo, com quem agiu, quando e por quê. Uma ação que a tela ainda não conhece não vira linha em branco: é filtrada, e há teste para isso — o servidor pode ganhar ações novas antes desta tela.

**Evento sem autor admite a lacuna.** Os eventos gravados antes de o nome passar a ser guardado aparecem como "Autor não registrado". Atribuí-los a alguém para não deixar o campo vazio seria inventar quem agiu — e verifiquei contra o servidor real que é exatamente isso que acontece com os processos que já existiam.

**Sumiram os registros paralelos.** Encerrar e reabrir gravavam um evento local *além* de chamar o servidor; retificação e regeração gravavam só local. Os dois primeiros eram duplicata — o servidor já registra, com a justificativa. Os dois últimos continuam registrados onde o servidor os grava: **no histórico de versões do documento**, que é onde pertencem. Duplicar em dois lugares é como os dois passam a divergir.

**A justificativa da troca de modalidade deixou de ser descartada.** A plataforma calcula qual documento deixou de ser cabível e por quê; esse texto ia para a trilha em memória e morria ali. Agora acompanha a edição como `changeNote` e é o servidor que o registra — a trilha dizia que o processo mudou sem dizer por quê, que é metade do registro.

## 41. O painel conta o acervo (12.3)

As contagens do painel e o resumo de Documentos saíam de `lib/mocks`: a tela mostrava zero com dois processos no banco, e listava um acervo que nunca existiu. Marcar como sintético segurou a mentira enquanto o servidor não respondia; agora ele responde.

**Duas chamadas, porque são dois assuntos.** Quantos processos existem e em que estado é pergunta da contratação; quantos arquivos foram impressos, quando e ocupando quanto é pergunta do acervo. Nenhum módulo do servidor conta pelo outro — a soma acontece aqui, que é onde o painel mora (ADR-025).

**O que sumiu junto.** O recorte por prefeitura feito nesta camada perdeu o objeto: quem recorta é o servidor, e há teste de integração cobrando que o acervo da vizinha não apareça. Saíram `escopoPrefeituras`, `prefeiturasVisiveis`, `noEscopo`, `calcularIndicadores` e `resumirDocumentos` — e os testes que verificavam o filtro removido. Manter o bloco exigiria remontar na fachada o filtro que acabou de sair, só para ter o que testar.

**O armazenamento vem em bytes.** Converter para MB é decisão de apresentação: fixá-la no servidor obrigaria a tela a desfazer a conta para mostrar KB quando for pouco.

**Um tipo de documento que a interface não conhece é filtrado, não vira linha sem rótulo.** O servidor pode ganhar um tipo antes desta tela — e há teste para isso.

O selo "ainda não vem do servidor" saiu do painel e da tela de Documentos, e `indicadores` saiu de `sintetico.ts`. O aviso não deve sobreviver ao dado real.

## 40. O timbre da prefeitura sai do mock e vai para o papel

Brasão, cabeçalho e rodapé eram fabricados por `tenantDa()` e "salvos" num objeto em memória: a prefeitura configurava, recarregava e sumia — e nenhum documento saía com aquilo. Agora vão ao servidor e saem impressos em todo DOCX e PDF (ADR-026).

**O brasão é arquivo, não `data:` URL.** Sobe por rota autenticada e volta por object URL, como a foto de perfil. A versão anterior lia o arquivo com `FileReader` e guardava a string na tela — o que explica por que ele nunca chegou a documento nenhum.

**O interruptor "Documentos Timbrados" saiu.** Ele não desligava nada, e era ele próprio configuração inventada: órgão sem timbre cadastrado gera documento sem timbre. A prévia deriva o estado do que existe — se há brasão ou texto, há timbre.

**O botão "Salvar Configurações" da aba de identidade saiu junto.** Enviar o brasão já grava; um botão que não grava é a mesma promessa vazia que o §37 tirou da tela de perfil.

Com isso `sintetico.ts` perde três dos quatro campos que ainda listava. Sobra `parecerDfd`, que espera um modelo de verdade — e nesse caso o aviso está certo: a tela mostra achados fixos e diz isso.

## 41. Os itens do DFD passam a ter onde ser informados

A tela dizia que o DFD estava anexado e a consolidação ficava vazia para sempre — não havia por onde informar item nenhum. E a frase que explicava isso dizia que a plataforma guardava o arquivo "como comprovação", o que soa como se o DFD não servisse para mais nada.

**O DFD é a base dos documentos do processo**, e será a base da geração de texto quando houver modelo. O texto foi corrigido para dizer isso.

**O que faltava é outra coisa: a lista de itens.** Quantidade por secretaria é dado estruturado, e é dela que saem a consolidação, o painel de quantidades do ETP e a Cotação. Ler item de PDF assinado é OCR — e adivinhar quantidade em documento que vira edital não é algo que a plataforma deva fazer. Então há onde informar.

O formulário é **um DFD por secretaria**, e não um só: a consolidação existe justamente para somar o que três secretarias pediram separado, e é a secretaria de origem que se pergunta quando os pedidos divergem. A quantidade usa o `QuantityInput` do DS e chega ao servidor como número — mandar `"1.200"` faria o servidor ler 1,2, que é o defeito que o import do PCA já teve uma vez.

O endpoint já existia desde o Bloco 7 (`POST /procurement-processes/{id}/dfds`, com itens). O que faltava era inteiramente a tela.

## 42. O arquivo do DFD passa a existir (13.2)

O §41 deu onde informar os **itens** do DFD. O arquivo continuava sendo só um nome: a plataforma anotava `DFD-CE-003.2026.pdf` e descartava os bytes. Quem fosse conferir o processo depois não tinha como rebaixá-lo, e o modelo de IA — que vai usar o DFD como base — não teria o que ler.

Agora o formulário de itens tem também o campo de arquivo (PDF ou DOCX), e a tela do processo lista os DFDs anexados com secretaria, data, tamanho e download.

**O arquivo é opcional, e isso é decisão, não omissão.** Há processo em que o servidor sabe o número do DFD e ainda não tem o PDF em mãos; exigi-lo transformaria um facilitador em bloqueio, que é o oposto do que o Bloco 13 existe para garantir. Quando não há arquivo, a linha diz "Sem arquivo anexado" em vez de oferecer um botão que não faz nada.

**Anexar de novo versiona, não substitui** (ADR-028). Por isso a tela mostra uma lista com a data de cada anexo: é ela que responde "qual DFD embasou o ETP daquela data" — a pergunta que um órgão de controle faz.

O download passa pela requisição autenticada e vira `blob:`, como o dos arquivos gerados: `href` direto na rota daria 401, e a pessoa veria um download quebrado sem explicação.

**Um efeito colateral no ambiente de teste.** O anexo virou `multipart/form-data`, e o primeiro teste com arquivo ficou pendurado até estourar o tempo. A causa não era o código: o `fetch` do ambiente é o do Node, e ele reconhece corpo multipart pelas classes dele — com o `Blob` e o `File` do jsdom no lugar, o envio nunca chega a virar requisição. A `FormData` foi junto pelo mesmo motivo, e é buscada pelo `Response` porque o jsdom tomou o nome global: instalar a cópia do `undici` do npm traria *outra* classe, que o `fetch` embutido não reconheceria. Está em `lib/teste/setup.ts`, comentado — a suíte inteira de JSON continuava verde, e só multipart depende disso.

## 43. A IA aparece como opcional, e não some quando não há modelo (13.5)

A tela oferecia "Gerar com IA" a todo mundo. Com `geradocs.ai.provider=none` — o padrão, e o que roda hoje — o clique devolvia `503`: **o servidor descobria por erro que o facilitador não existe.**

Agora o editor de seção mostra os dois caminhos lado a lado. "Escrever à mão" vem primeiro e diz o que é: o caminho normal, e completo. "Gerar com IA" vem ao lado, e quando não há modelo aparece desabilitado com o motivo escrito **antes** do clique, anunciado por `aria-describedby` — botão desabilitado sem motivo anunciado é motivo que só existe para quem enxerga a tela.

**"Escrever agora" é um botão de verdade**, e não um rótulo: ele leva o cursor ao campo. Apontar sem levar deixaria a ação pela metade.

**Enquanto a resposta de `/ai/status` não chega, o botão fica desabilitado**, com "Verificando...". Habilitar por otimismo devolveria exatamente o `503` que este passo existe para evitar.

**A tela não sabe qual provedor está ativo, e não deve saber.** O servidor responde só `{ available }` (ADR-029): publicar o nome convidaria a tela a ramificar por provedor, que é o que o registro do back-end existe para impedir. Quando o adaptador real entrar, esta tela passa a oferecer a IA **sem mudança de código**.

O handler padrão dos testes e a rota do e2e respondem `available: false`. É deliberado: o caminho feliz da suíte é a plataforma inteira funcionando **sem assistência nenhuma** — que é o estado em que ela está hoje e a garantia que o cliente pediu.

## 44. O "banco" do protótipo era estado morto — e escondia uma omissão na trilha

Auditoria de fechamento dos blocos. `lib/api/client.ts` ainda mantinha o banco em memória do protótipo: `processos`, `documentos`, `versoes`, `corpos`, `estatisticas`, `resumoDocumentos`, `sessao`. **Nenhum deles era lido.** As telas passaram a perguntar ao servidor entre os Blocos 9 e 12, e as escritas continuaram, alimentando um estado que ninguém consultava.

Estado morto não é inofensivo: o próximo a ler o arquivo acredita nele. As sete estruturas saíram, e `lib/mocks/fixtures.ts` caiu de 467 para 71 linhas — sobra o `parecerDFDBase`, único ainda declarado como sintético, que sai quando o modelo de IA entrar.

**Havia um leitor**, e ele revelou uma omissão real. `docsGeradosDo()` lia `db.documentos` para calcular o impacto da troca de modalidade. Recarregada a página, essa lista era vazia para todo processo real — mas o efeito não aparecia na tela, e sim na **ausência** dele: o campo `jaGeradosQueDeixamDeSerCabiveis` era calculado e **descartado** ao montar o texto da trilha.

Ou seja: a tela avisava "o Edital já gerado deixa de ser cabível", e a trilha — que é quem responde ao controle meses depois — não dizia nada. Duas correções, e a segunda é a que importa:

1. `docsGeradosDo()` passou a ler o acervo do servidor.
2. **O documento já gerado que perde cabimento entra no texto da trilha**, com ou sem justificativa. É o fato mais grave da troca: o arquivo continua no acervo contradizendo o próprio processo.

Junto saíram `proximaVersao`, `entradaDeHistorico`, `empilharVersao` e `notaDaVersao` de `lib/dominio/versionamento.ts`: quem monta o histórico é o servidor desde o Bloco 10, e a nota de cada versão vem pronta em `version.note`. Testar função que ninguém chama dá cobertura, não garantia — os testes delas saíram junto.

## 46. "Prefeitura" vira "Entidade", e o cadastro passa a pedir só o nome

Quem contrata o GeraDocs nem sempre é uma prefeitura: pode ser uma câmara, uma autarquia ou um consórcio intermunicipal. A interface — e o domínio inteiro do front — chamava todos de *prefeitura*, o que obrigava metade dos clientes a se reconhecer no nome errado, e o administrador da plataforma a cadastrar uma câmara num formulário intitulado "Cadastrar Prefeitura".

**Decisão: o conceito passa a se chamar `Entidade`,** do rótulo ao identificador. A troca é mecânica e vale para as duas pontas: `Tenant.orgao` → `Tenant.nome`, `Usuario.prefeituraId` → `entidadeId`, `usePrefeituras` → `useEntidades`, `/admin/prefeituras` → `/admin/entidades`. Nomes próprios ficaram intactos: a "Prefeitura Municipal de Ecoporanga" continua se chamando assim — o que mudou foi o substantivo genérico, não o nome de quem já está cadastrado.

A API nunca falou "prefeitura": o backend expõe `/organizations` desde sempre. Era o front que traduzia o contrato para um vocabulário mais estreito que ele.

**O cadastro de entidade pede só o nome.** Pedia também a unidade administrativa, e quem cadastra — o administrador da plataforma — não a conhece: quem sabe qual é a unidade, quais são as secretarias, qual o timbre e qual o PCA é o coordenador da entidade, e todos esses já são configuração dele. O campo continua no modelo, porque o servidor o guarda e a sidebar o mostra onde ele existe; o que saiu foi a pergunta feita a quem não tem a resposta.

**O cadastro pede o tipo, e é a única coisa além do nome.** O contrato já tinha `entityType` (`PREFEITURA`, `CAMARA`, `AUTARQUIA`, `FUNDACAO`, `CONSORCIO`, `OUTRO`) e o front o ignorava — e `Organization` no backend faz `entityType == null ? PREFEITURA`. Cadastrar uma câmara sem informar o tipo a gravaria como prefeitura: o erro de nomenclatura de volta, agora invisível, no banco. O tipo entrou no domínio (`Tenant.tipo`), sai na listagem e no resumo do painel, e é a razão pela qual o formulário tem dois campos e não um.

**O perfil "Administrador Geral" saiu do formulário de servidores.** A conta nasce com a inicialização do banco e é única; oferecê-la no seletor prometia um segundo administrador que não deve existir. Pela mesma razão o admin geral **não aparece na listagem de servidores**: ele não é servidor de entidade alguma, e listá-lo colocava um botão de desativar ao lado da única conta capaz de administrar a plataforma. Com isso a entidade virou obrigatória em todo cadastro desta tela — todo servidor tem lotação.

**O painel do sistema deixou de contar sem mostrar.** A lista de entidades dizia o nome e "2 servidor(es)"; para saber quem eram os dois era preciso ir a outra tela e filtrar. Agora a linha abre no clique e lista os usuários daquela entidade — nome, cargo, perfil e último acesso —, sem requisição nova: a lista de usuários já está em memória. Entidade sem ninguém cadastrado diz isso e oferece o caminho, em vez de abrir uma lista vazia.

**O resumo da entidade não conta secretarias.** Seria o número mais natural para exibir ali, e é exatamente o que a listagem de entidades não traz — `GET /organizations` não devolve os departamentos. "0 secretaria(s)" seria um número inventado para toda entidade do sistema.

## 47. Desativar deixou de poder quebrar o que estava inteiro

Três defeitos da mesma família, achados ao usar a área de administração.

**A unidade administrativa saiu.** Era o segundo campo do cadastro de entidade e não servia a nada: nenhuma tela a usava para decidir coisa alguma, a sidebar a exibia como legenda do nome e o cadastro a pedia a quem não a conhece. Saiu de `Tenant`, do cadastro e da listagem. No lugar dela, a sidebar mostra **o tipo da entidade** — que é o que responde "o que é este órgão". O campo continua existindo no servidor, e `atualizarEntidade` o reenvia como está: nenhuma tela o mostra, e apagá-lo de passagem seria decidir por quem não foi perguntado.

**Entidade com servidor vinculado era desativável — e foi.** A entidade sumia da listagem e os servidores dela continuavam lá, agora exibindo um UUID cru na coluna "Entidade", porque o nome vinha de uma busca que não achava mais nada. Os processos daquele órgão ficavam órfãos. Agora `DeactivateOrganizationUseCase` recusa enquanto houver usuário ativo vinculado, e a tela nem deixa clicar: o botão nasce desabilitado dizendo quantos servidores seguram a entidade.

**Servidor com processo em andamento também não é desativado.** Desativar revoga a sessão e tira a pessoa do sistema; o processo que ela conduzia ficaria aberto e sem responsável, com documentos pela metade e ninguém a quem cobrá-los. A regra é do backend, porque é lá que estão os processos: `access` declara a porta `ProcessWorkloadPort` e `procurement` — que já dependia de `access` — a implementa. A seta de dependência continua apontando para um lado só, e o `ArchitectureTest` cobra isso. Processo **encerrado** não segura ninguém: ele já saiu da plataforma.

**A recusa saiu do toast.** Quando o motivo é regra de negócio, três segundos não bastam: a tela de servidores passou a exibir a mensagem do servidor num aviso fixo acima da lista. "Não foi possível desativar" deixaria a pessoa sem saber o que fazer a seguir; "responde por 2 processo(s) em andamento" diz onde mexer.

**O identificador da entidade saiu das telas.** Aparecia sob o nome na listagem de entidades e como valor da coluna "Entidade" na de servidores. Ninguém digita um UUID em lugar nenhum do produto — e onde ele aparecia era justamente onde faltava um nome.

## 48. O cadastro de secretarias passa a ser feito com o teclado, e o nome deixa de ser imutável

A tela pedia mouse para cada secretaria: digitar, largar o teclado, clicar. E o que fosse cadastrado com um erro de digitação só tinha uma saída — desativar e cadastrar de novo, deixando na trilha do órgão uma secretaria extinta que nunca existiu de fato.

**Enter cadastra.** No campo, `Enter` faz o que o botão faz. Quem prefere o botão chega nele com um `Tab` — não há nada focável entre os dois — e o `Enter` de lá é o do próprio botão. O botão continua desabilitado com o campo vazio, então o `Tab` também não passa por ele à toa.

**O nome passou a ser editável, na própria linha.** Um lápis ao lado da lixeira abre o campo com o nome atual; `Enter` confirma, `Esc` desiste, e os dois botões (✓ e ✕) fazem o mesmo para quem está no mouse. A edição acontece **na lista**, e não num diálogo: o que muda é uma palavra, e tirar a pessoa da lista para isso a faria perder de vista o que já existe — que é justamente o que evita cadastrar duas parecidas.

**Confirmar sem mudar nada não vira requisição.** Gravar o que não mudou subiria a versão do registro e apareceria na trilha do órgão como uma edição que não houve.

**A sigla é reenviada como está.** O `PATCH` troca o recurso inteiro; mandar só o nome apagaria de passagem um campo que ninguém pediu para mudar. É o mesmo cuidado que `atualizarEntidade` tem com a unidade.

**`Input` do DS ganhou `ariaLabel` e `autoFocus`.** O campo da edição não vive dentro de um `FormField` — o rótulo dele é a linha que está sendo editada —, e sem nome acessível chegaria ao leitor de tela como "caixa de edição" e nada mais; `placeholder` não é nome. A precedência já existia no `useRotuloDoCampo`: `aria-label` escrito à mão vence o rótulo visível, porque `aria-labelledby` sobrepõe `aria-label` e deixar os dois faria o texto à mão ser ignorado em silêncio. O campo de cadastro, que também não tinha nome nenhum, ganhou o seu no caminho.

## 49. O PCA consultado é o do exercício do processo, e a tela mostra os exercícios

A tela de PCA mostrava **um** plano e dizia "PCA do exercício"; o servidor, por baixo, consultava `latestPlan` — o plano de **maior ano** já importado, qualquer que fosse o processo. As duas coisas juntas produziam dois erros silenciosos: um processo de 2026 verificado contra o PCA de 2027 recém-importado, e um processo de 2027 verificado contra o PCA de 2026 porque o do ano ainda não existia.

**A pergunta foi pesquisada antes de programar.** O PCA de um exercício é elaborado no ano anterior (Decreto 10.947/2022) e descreve o que o órgão pretende contratar **naquele** ano; o ETP demonstra a previsão "no plano de contratações anual, **sempre que elaborado**" (Art. 18, § 1º, II). Item não previsto entra no plano **do próprio ano**, por revisão justificada — não se recorre ao plano do ano anterior. Logo, citar o PCA de 2026 numa contratação de 2027 não é um arredondamento: é afirmar uma previsão que aquele plano não faz.

**Decisão: a verificação usa o plano do exercício do processo**, e o exercício é o ano em que o processo foi aberto — não o ano de hoje. Isso resolve o caso legítimo que existe (o processo aberto em dezembro de 2026 e concluído em janeiro de 2027 demonstra previsão no PCA de 2026) e **mantém a citação estável**: gerar de novo, em 2028, o documento de um processo de 2026 devolve a mesma citação. Amarrar ao calendário faria a citação de uma peça já assinada mudar de significado sozinha.

**Sem plano do exercício, não há queda para outro ano.** O painel do inciso II passou a dizer qual ano falta — "Nenhum PCA de 2027 anexado" —, porque "nenhum PCA anexado" mandava procurar um plano que podia até existir, só que de outro exercício. O caminho continua sendo o mesmo: informar o item à mão, com a justificativa visível.

**A tela virou a lista dos exercícios.** Todos os planos importados aparecem, o do ano corrente vem marcado, e a ausência dele é um aviso — não algo que se descobre processo a processo, no painel do inciso II. Importar sobre um exercício que já tem plano avisa antes do clique que a substituição é integral. Os exercícios anteriores continuam ali porque é neles que os processos daqueles anos demonstram a previsão.

`GET /pca-plans` nasceu para essa lista; `GET /pca-plan` passou a significar "o plano do exercício corrente", que é o que o nome sempre prometeu. `PcaVerificationResponse` ganhou `exerciseYear` — sem ele a tela não teria como dizer qual ano falta.

## 50. A tela de PCA aceita a planilha como ela existe, e devolve o arquivo importado

Três coisas faltavam à tela, e as três apareceram no uso.

**Só CSV.** O órgão que tem o plano em XLSX — a maioria — precisava abrir a planilha e salvar de novo antes de importar. Agora a tela aceita **XLSX e CSV**, e o que ela não lê continua escrito: PDF não é lido, e o XLS antigo precisa ser salvo como XLSX. O leitor é do back-end (ADR-032), sem biblioteca de planilha.

**O arquivo ia embora.** A plataforma guardava os itens lidos e o nome do arquivo; os bytes, não. Cada exercício agora tem **botão de baixar** a planilha que foi importada — é o que permite conferir depois o que entrou. Plano importado antes disso não oferece download e diz por quê: prometer um arquivo que não existe é pior que não oferecer.

**A substituição era invisível.** Um plano por exercício, e importar de novo substitui por inteiro — plano se revisa durante o ano, e isso é previsto. O que não podia era acontecer em silêncio: a tela avisa **antes do clique** qual plano será substituído, com nome, contagem de itens, quem importou e quando, e diz que a troca fica registrada na trilha do órgão com o arquivo que saiu e o que entrou.

Cada linha da lista passou a mostrar **quem importou**: substituir um plano é ato de gestão, e a tela diz de quem foi sem obrigar a abrir a trilha.

O upload virou multipart e manda o arquivo **como veio**. Ler o conteúdo no navegador para mandar como texto — o que a tela fazia — quebraria o XLSX, que é binário, e jogaria fora o original que agora será baixado.

## 51. A tela diz como a planilha é lida, porque a leitura mudou

O PCA de um município real era recusado pela importação (ADR-033 do back-end): o plano chega como planilha de planejamento — `OBJETO, MODALIDADE, MÊS, TOTAIS` e uma coluna por secretaria —, e a plataforma exigia cinco colunas na ordem que ela inventou.

A leitura passou a ser **pelo cabeçalho da primeira aba**, e o texto da tela diz isso: quais títulos a plataforma procura (`código`, `descrição` ou `objeto`, `unidade`, `quantidade`, `valor` ou `totais`), que as demais colunas são ignoradas, que sem cabeçalho reconhecível valem as cinco na ordem, e que linha sem objeto — como a de totais — não vira contratação.

Instrução de formato que não corresponde ao que o programa faz é pior que instrução nenhuma: manda a pessoa editar a planilha para atender a uma regra que já não existe.

## 52. A tela de PCA passa a ser uma coluna, com a importação em cima

Duas correções de layout, pelo mesmo motivo: a página gastava largura com o que se lê uma vez e apertava o que se usa sempre.

**A explicação do inciso II saiu da faixa lateral.** Ela ocupava 360px em toda a altura da página para dizer quatro linhas — e era a lista de planos, que cresce a cada exercício, que ficava espremida a ponto de truncar o nome do arquivo e de quem importou. Virou rodapé: continua acessível, em duas linhas, sem tomar a largura de quem trabalha ali todo dia.

**A importação subiu.** Importar é a ação da tela; a lista é o resultado dela. Com a lista em cima, quem vinha anexar o plano do exercício descia a página para achar o formulário — e a lista tende a crescer, o que pioraria a rolagem a cada ano.

## 53. A listagem de processos termina no status, e sem o identificador interno

**A coluna do ícone saiu.** A linha inteira já abre o processo; o botão de seta ao fim repetia a mesma ação e era a única coisa que empurrava a tabela para além da largura da tela — a rolagem horizontal existia para mostrar um ícone.

**O acesso pelo teclado continua.** O objeto virou botão de verdade dentro da primeira célula, como na tabela de servidores: sem ele, quem navega por teclado não teria como abrir processo nenhum, porque `<tr>` não recebe foco. Sem `onClick` próprio — o clique, inclusive o do Enter, sobe para a linha, que trata; um handler ali navegaria duas vezes.

**O identificador saiu da listagem.** Era o UUID do processo, em monoespaçado sob o objeto: ninguém o digita, ninguém o cita em ofício, e ele ocupava uma linha em toda a tabela.

**Fica registrado o que falta:** a API devolve `processNumber` — "PROC-2026-000007" —, e o front o descarta no mapeamento; `Processo.id` guarda o UUID, e o comentário do tipo ainda diz "Formato PROC-AAAA-NNN". É esse número que um servidor usa para se referir ao processo, e hoje nenhuma tela o mostra.

## 54. O número do processo aparece, e a trilha para de ocupar a tela

**O número do processo passou a existir na interface.** A API sempre devolveu `processNumber` — `PROC-2026-000007` — e o mapeamento o descartava; o que a tela mostrava era o UUID. É o número que o servidor usa em ofício, despacho e e-mail, e ele agora está na listagem (onde estava o UUID) e no cabeçalho do processo. O UUID continua sendo a chave da URL e da API: o que ele não é, é identificador para gente.

Do lado do servidor, a numeração virou sequencial **por entidade e por exercício** (ADR-034): era uma sequência única da plataforma, e a numeração de cada órgão nascia com saltos que denunciavam o volume dos outros clientes.

**A trilha fechada mostra só o último evento.** A pergunta de quem abre o processo é "o que aconteceu por último"; o histórico inteiro é consulta, e ocupava metade da tela para respondê-la — cinco eventos empurravam tudo o mais para fora da vista. Quantos eventos ficaram guardados vai escrito no botão, para que ninguém precise abrir só para descobrir se há mais.

**"Autor não registrado" não é defeito de hoje.** O nome de quem age é gravado com o evento desde 25/08/2026 (V025 e ADR-024), e há teste de integração cobrando isso na criação e no encerramento. Os eventos que aparecem sem autor no banco de desenvolvimento são anteriores àquela data: a coluna não existia quando foram gravados, e preenchê-los agora com o nome atual do cadastro seria reescrever a trilha.

## 55. A troca de modalidade encosta na modalidade

"Trocar modalidade" era um texto azul solto na linha do número e do status, ao lado da tag da modalidade. Competia com o "Editar Dados" — dois azuis no mesmo cabeçalho, e o secundário com mais palavras que o principal — e parecia link perdido, não ação de um campo.

Virou um botão de ícone **colado na tag da modalidade**, com rótulo acessível e dica no ponteiro. Quem procura trocar a modalidade olha para a modalidade; e o cabeçalho volta a ter uma ação principal só, que é o que o container pede. É o mesmo padrão do lápis que renomeia a secretaria (§48) — dois lugares onde se edita um campo, com a mesma cara.

Enquanto o painel de troca está aberto, o lápis some: a ação já está em curso, e oferecê-la de novo abriria a pergunta de o que o segundo clique faz.

## 56. A demanda consolidada vira um bloco só, e o formulário recolhe

Três cartões empilhados — consolidação, DFDs anexados e o formulário de itens — respondiam a uma pergunta encadeada: *o que foi pedido*, *de onde veio* e *como acrescentar*. Separados, pareciam três assuntos, e o formulário aberto o tempo todo empurrava os documentos do processo para fora da tela.

Agora é **um cartão com três seções**, e o formulário fica **recolhido atrás de um botão**. Informar item é ato pontual — uma vez por secretaria —, não estado permanente da tela. Enquanto não há nada consolidado ele abre sozinho, porque aí é o próximo passo; e é justamente aí que não há "Fechar", que deixaria a tela sem saída.

**O campo de arquivo não era redundante — o rótulo é que dizia "DFD" para duas coisas diferentes.** O cadastro do processo guarda o **nome** do DFD (o assistente de criação pede um arquivo e fica só com o nome dele); o arquivo em si é gravado aqui, por secretaria (ADR-028). O rótulo passou a ser "Arquivo assinado desta secretaria", e a dica diz o que estava implícito: *é o único lugar onde o arquivo fica guardado*.

**Fica registrado o que falta:** o passo 2 do assistente de novo processo usa `FileUpload`, que devolve só o nome — o arquivo escolhido ali é descartado. A tela promete um anexo que não acontece, e é por isso que os DFDs deste processo aparecem como "Sem arquivo anexado" com um nome de PDF assinado ao lado. Corrigir exige mudar a criação para multipart, como já foi feito no PCA.


## 57. O DFD escolhido na abertura sobe com o processo

O passo 2 do assistente pedia o arquivo do DFD e ficava **só com o nome**: `FileUpload` devolvia `arquivo.name` e os bytes eram descartados na hora. O processo nascia dizendo "DFD-2026-014.pdf anexado", a lista de DFDs mostrava esse nome com "Sem arquivo anexado" ao lado, e não havia o que baixar — a tela prometia um anexo que nunca existiu (§56).

A criação virou **multipart** (ADR-035), como já era o import do PCA: o JSON vai na parte `dados`, o arquivo na parte `file`, e o servidor grava o DFD como primeiro anexo do processo assim que ele é criado. `FileUpload` ganhou `onArquivo`, que entrega o `File` de verdade — o `onChange` de nome continua onde estava, porque as outras telas que o usam (a ATA, por exemplo) ainda só anotam o nome.

**O cabeçalho do processo passou a baixar o DFD.** O nome do documento estava ali desde sempre, sem ação nenhuma; agora tem um "Baixar" ao lado, pela mesma rota autenticada dos demais anexos (`BaixarDfd`, compartilhado com a lista).

**"DFDs anexados" continua existindo, mas só a partir do segundo anexo.** Com um anexo só, a lista repetia, uma linha abaixo, exatamente o que o cabeçalho já dizia — e era esse o incômodo. Do segundo em diante ela responde algo que o cabeçalho não responde: *de qual secretaria veio cada um* e *qual versão embasou o ETP daquela data*. Apagá-la de vez custaria a consolidação de demanda vinda de várias secretarias (ADR-028), que é a razão de o formulário de itens existir.

O campo de arquivo do formulário de itens deixou de ser "o único lugar onde o arquivo fica guardado" — agora é o DFD **daquela** secretaria, para a demanda que vem de mais de uma. A dica e o teste foram corrigidos junto: a afirmação de §56 valia até esta mudança.

## 58. Os DFDs anexados viram um cadastro, e cada item sabe de qual DFD veio

O processo do cliente chegou com **seis DFDs**, cinco com exatamente o mesmo nome e nenhum arquivo guardado. Não foi uso errado: era o que a tela permitia. Informar itens só sabia *criar* um DFD, e a identificação vinha preenchida com o nome do arquivo do processo — então cada correção de quantidade e cada secretaria nova produziam mais uma linha idêntica, que não podia ser aberta, corrigida nem removida.

**Sim, mais de um DFD por processo faz sentido** — é a demanda consolidada. Três secretarias pedem o mesmo material, cada uma formaliza o seu DFD com os seus itens, e o órgão compra uma vez. O que não fazia sentido era tratá-los como uma pilha de anexos.

**O bloco virou cadastro.** Cada linha traz a secretaria que pediu, quantos itens trouxe e se tem arquivo; abrindo, mostra os itens daquele DFD e as ações sobre ele — informar/editar itens, anexar ou substituir o arquivo, baixar, remover. É o mesmo formato do cadastro de secretarias (§48), e aparece já a partir do primeiro DFD: o cabeçalho do processo mostra o nome e o download, mas não tem por onde corrigir nem remover nada.

**Todo item pertence a um DFD, e o formulário passou a dizer a qual.** O primeiro campo é o DFD destes itens: um dos já registrados, ou "registrar um novo". Escolhendo um existente, os itens dele entram no formulário e salvar **troca** os itens daquele DFD — nenhum outro é criado. Escolhendo novo, pede secretaria, identificação e o arquivo (opcional).

**A identificação deixou de ser adivinhada.** O campo pergunta como o processo se refere ao DFD — nº, ofício ou o nome do arquivo — e só se preenche sozinho com o nome do arquivo escolhido, quando há um. Era o preenchimento automático com o nome do DFD do processo que fabricava as linhas iguais.

**O DFD pode chegar depois.** Registrar o documento é um ato; informar o que ele pede é outro; e o PDF assinado é um terceiro, que às vezes só aparece no fim do processo. Os três são independentes agora — "Sem arquivo anexado" tem botão, e "Sem itens" também. No servidor, isso é ADR-036.

## 59. O DFD sai do bloco principal: ele é o cadastro, e nada mais

O cartão de dados do processo tinha um campo "Documento de Formalização de Demanda (DFD)" — um nome de arquivo, um só, editável junto com a descrição. Era o que restava de quando o caso previsto era um DFD por processo. Com o cadastro no lugar (§58), esse campo virou **um segundo lugar dizendo a mesma coisa, e dizendo menos**: numa demanda de três secretarias ele mostra o DFD de uma e cala os outros dois, e não havia como declarar ali nenhum dos demais.

**O campo saiu.** O cabeçalho do processo agora traz o que é do processo — descrição, secretaria requisitante, valor, responsável, objeto da demanda. Os DFDs ficam onde eles são vários: no cadastro, um por secretaria, com arquivo, itens e ações próprias. O download que estava no cabeçalho foi junto — cada linha do cadastro tem o seu.

**O assistente de novo processo continua aceitando um DFD**, e ele entra como o primeiro registro do cadastro, nomeado pelo próprio arquivo. Sem um campo no processo para declarar o nome, o nome do arquivo é o que existe — e é o que a pessoa reconhece.

**A consolidação vazia parou de falar em "o DFD do processo".** O que falta ali é sempre a mesma coisa, com DFD registrado ou sem nenhum: os **itens**, que não saem de um PDF assinado. A mensagem agora aponta para onde eles são informados — o cadastro logo abaixo, com o vínculo item ↔ DFD explícito.

No servidor, isso é ADR-037: `dfdFileName` saiu do processo, e a migração converte o nome que estava declarado em um registro do cadastro, para nenhum processo perder o que afirmava.

## 60. Registrar DFD e cadastrar item viram duas operações, e o vínculo fica explícito na tabela

O formulário anterior fazia as duas coisas de uma vez: escolher o DFD *e* digitar itens no mesmo lugar. Parecia econômico e era confuso — o DFD de uma secretaria entra no meio do processo, o de outra depois, e os itens de cada um chegam num terceiro momento. Um formulário só obrigava a pensar nos dois ao mesmo tempo.

**Agora são dois blocos, na ordem dos atos.**

**DFDs do processo** é o cadastro do documento: quem formalizou, como o processo se refere a ele e o arquivo assinado — que é opcional e pode ser anexado depois, na própria linha. Nenhum campo de item. Podem ser registrados quantos forem, a qualquer momento do andamento. A linha mostra quantos itens estão vinculados àquele DFD, e remover avisa quantos vão junto.

**Itens da demanda** é a tabela de todos os itens do processo, com uma coluna **DFD de origem** — a identificação e a secretaria. É o vínculo pedido: cada item diz em qual DFD foi pedido. "Adicionar item" pede descrição, unidade, quantidade e o DFD, escolhido entre os já registrados; com um DFD só, ele já vem escolhido. Editar permite **mudar o vínculo**, e aí o item sai de um DFD e entra no outro numa operação só — deixar as duas metades pela metade contaria a quantidade duas vezes na consolidação.

**Sem DFD registrado não há "Adicionar item".** Um item solto não teria como dizer qual secretaria o pediu, que é exatamente a pergunta que a consolidação responde.

Do lado do cliente, `registrarDfd` deixou de aceitar itens: a função de registro e a de troca de itens (`atualizarItensDoDfd`) são as duas operações, e nada mais mistura as duas. A gravação de item passa pela lista inteira do DFD alvo, montada na tela a partir da que está lá — o que mantém a troca atômica por DFD.

**A consolidação vazia deixou de dizer o que falta.** Com o cadastro de DFDs e a tabela de itens logo abaixo — cada um já anunciando o que falta e onde informá-lo —, o aviso no lugar da tabela era uma terceira voz sobre o mesmo assunto. Sem item, a consolidação simplesmente não desenha nada.

**A trilha abre pelo cartão inteiro.** Mirar a linha "Ver N evento(s) anterior(es)" era pedir precisão para uma ação que vale em qualquer ponto do cartão. O botão continua lá — é por ele que o teclado e o leitor de tela chegam, com `aria-expanded` anunciando o estado —, e o clique no cartão é a mesma ação com alvo maior. O botão para a propagação: sem isso, o mesmo gesto abriria e fecharia a trilha.

## 61. As telas ocupam a largura da janela

Toda página do aplicativo era `max-w-content` — 1200px — **sem centragem**. Em tela larga, ou com o zoom do navegador reduzido (que para a página é a mesma coisa), o conteúdo travava nos 1200px e ficava colado à esquerda: o resto da janela virava faixa branca. Não era escolha de leitura, era um teto sem o `mx-auto` que o acompanharia.

As telas passaram a `w-full`. O que limita linha de leitura continua limitando onde faz sentido — a verificação do DFD tem `max-w-review` (820px), porque ali se lê um parecer corrido —, e os tokens que ninguém usava saíram do `@theme`.

**Vai coberto por e2e**, e não por teste de componente: só com uma janela de verdade dá para medir que o conteúdo tem a mesma largura do `main`. Três telas — painel, listagem e documentos — verificam isso a 1900px.

**O painel perdeu duas caixas.** "Documentos Pendentes" repetia em prosa o número que o cartão de estatística já dá, e "Ações Rápidas" levava as três opções ao mesmo lugar que o botão do topo. Ocupavam um terço da largura para não dizer nada novo; sem elas, os processos recentes ficam com a linha inteira. A listagem do painel também passou a mostrar o **número do processo** no lugar do UUID, como a de processos já fazia (§54).

## 62. A rolagem termina onde o conteúdo termina — e agora há teste que cobra isso

Relato de que algumas telas rolam além do conteúdo, parando numa faixa vazia. **Não consegui reproduzir** com os dados de teste: uma varredura das doze telas do aplicativo, em 1500×800 e em 2000×1195, não encontrou sobra nenhuma entre a área rolável do `main` e o ponto onde o conteúdo acaba.

O que ficou desta investigação:

**A varredura virou teste.** As doze telas passaram a ser verificadas em e2e — para cada uma, a área rolável do `main` não pode passar do elemento visível mais baixo, e o documento não pode rolar. Se o defeito voltar (ou aparecer numa tela nova), ele falha aqui em vez de ser notado por acaso.

**`sr-only` ficou ancorado no topo.** A classe é `position: absolute`, e um elemento absoluto vai para a sua posição estática — no fim de um formulário longo, centenas de pixels abaixo. Foi exatamente esse o defeito que o `relative` do `main` corrigiu na época; `top: 0; left: 0` resolve na origem, para qualquer aninhamento. Medi que **não** é a causa quando existe um painel com `overflow` no caminho — ele recorta o elemento antes —, então isto é endurecimento, não a correção do relato.

**Os painéis que rolam ganharam `relative`.** No editor e na sidebar: sem isso, o bloco de contenção de um filho absoluto salta para o `main`, e ele é colocado na posição estática que tem dentro do conteúdo rolado.

## 63. O brasão da entidade aparece na barra lateral

A entidade cadastrava o brasão no timbre e a barra lateral continuava com o ícone genérico. A causa não era a barra: ela já sabia desenhar a imagem — lia de `entidade.logoDataUrl`, um campo do tipo `Tenant` que **os dois mapeadores preenchiam com `null`, sempre**. A ponte nunca teve de onde tirar o dado: o brasão é do timbre, e vem por rota autenticada, em bytes.

A barra passou a lê-lo de onde ele existe — `useTimbre` para saber se há um, `useBrasao` para os bytes —, e os campos mortos saíram do tipo. Um campo que só sabe dizer `null` não é um dado ausente: é uma promessa que a interface acredita e o usuário não vê cumprida.

É a mesma imagem do cabeçalho dos documentos, e não uma segunda cópia: cadastrar em um lugar aparece nos dois.

## 64. O tom de atenção volta para a paleta da plataforma

> **Revista na §94 e restabelecida na §95 (28/10/2026):** o amarelo da marca chegou a ser o tom de atenção, mas os avisos voltaram para o neutro de ardósia desta seção.

Os avisos vinham em âmbar `#FFFBEB` com texto `#92400E` — amarelo com o texto tirando para o vermelho. Era herança do protótipo e não existia em lugar nenhum do produto: a interface é navy, petróleo, royal, elétrico e ardósia, e no meio dela aquele par parecia de outro sistema.

**A correção foi no token, não nas telas.** `tint-warning-*` passou a ser ardósia `#F1F5F9` com texto petróleo `#0D3B66` e borda `#CBD5E1`; `--color-warning` virou royal, e `--color-warning-strong`, petróleo. Os dez lugares que usam essas utilities — o aviso de senha provisória, o `InfoBanner` de atenção, a `Tag`, o `StatCard` "Em Elaboração", o painel do PCA, o parecer do DFD — mudaram junto, sem uma linha de JSX tocada. É para isso que os tokens existem.

O status **"Em Revisão"** era o mesmo par âmbar e foi junto, para o tom elétrico da marca: distinto de "Aguardando" (royal) e de "Rascunho" (ardósia).

**Ficou de fora, e é deliberado:** os acentos por tipo de documento (`doc-mapa` é âmbar, `doc-cotacao` violeta, `doc-edital` rosa). Eles não são alerta — são identidade, e formam um espectro em que cada documento se distingue dos outros. Trocá-los por tons da marca faria Mapa colidir com ETP. Se o incômodo se estender a eles, é outra conversa e outro critério.

**Quem escreve à mão não precisa de um cartão dizendo isso.** A seção do editor tinha dois cartões lado a lado — "Escrever à mão" e "Gerar com IA" —, e o primeiro só levava o cursor ao campo de texto que está logo acima, aberto e vazio. Anunciar o que a tela já permite é instrução, não caminho, e custava metade da largura da seção. Ficou só o da IA, que precisa existir mesmo indisponível: é ele que diz, antes do clique, que esta instalação não tem modelo configurado (ADR-029).

## 65. As seções do ETP passam a partir do que o processo já registrou

Levantamento pedido pelo cliente: o que, entre as seções, se fundamenta em informação anterior. O achado que mudou a pergunta veio antes da resposta — **os painéis de Quantidades e de Valor eram fixture do protótipo**. `useState("150,00")`, `useState("3.233,33")`, e o total `R$ 484.999,50` aparecendo idêntico em toda contratação, sem relação com o processo e sem ser salvo em lugar nenhum. Só a memória de cálculo ia para a seção. Não era "falta pré-preencher": era número inventado numa peça que vai ao controle.

O que ficou, na ordem em que foi construído:

**Unidades canônicas.** A unidade era texto livre no item do DFD e uma lista de quatro opções no painel — duas fontes que não conversavam, e por isso "UN" e "Unidade" viravam divergência entre secretarias que pediram a mesma coisa. Agora é uma lista só, agrupada por natureza (contagem, massa, volume, comprimento e área, tempo e serviço), guardando a sigla — que é o que cabe na coluna de 20 caracteres do servidor. **"Outra" com campo livre existe de propósito**: unidade de contratação municipal tem exceção, e recusá-la transformaria orientação em obstáculo. Unidade antiga fora da lista continua aparecendo como foi gravada.

**Quantidades (inciso IV) saem da consolidação.** Tabela item × unidade × origem × total, somada pelo servidor, com "—" no total quando as unidades divergem: mostrar um número ali seria a plataforma afirmando o que ninguém pode usar. A memória de cálculo é escrita como rascunho, dizendo de onde veio cada quantidade, e deixa entre colchetes o critério — que é de quem conduz o processo.

**Valor (inciso VI) sai dos itens.** O preço unitário, que o servidor já modelava e a interface ignorava, passou a ser coletado no item — opcional, porque a secretaria nem sempre tem preço na hora do DFD. O total é comparado com **o valor declarado na abertura**, e a diferença é dita: escondê-la deixaria a estimativa se contradizer em silêncio. Item sem preço vira pendência nomeada, e não zero — zero é um preço.

**Necessidade (inciso I) ganha rascunho.** A plataforma afirma só o que está registrado — objeto, secretarias requisitantes, itens — e marca entre colchetes o problema, a consequência de não contratar e o alinhamento com o planejamento. Escrever a necessidade por inferência e apresentá-la como pronta seria assinar no lugar de quem responde.

**O que não é pré-preenchido, e é deliberado:** parcelamento, riscos, impactos ambientais e posicionamento conclusivo. São juízo, não dado. A plataforma entrega os números; a conclusão é de quem assina.

## 66. O rascunho não substitui a IA — e a IA parte do rascunho

Três correções que vêm da mesma observação do cliente: *"um botão de rascunho não substitui o botão de gerar com IA"*.

**A chave duplicada.** `ML` era mililitro **e** metro linear na lista de unidades. O React reclamava de chave repetida e a segunda unidade sumia do dropdown. Metro linear virou `M LIN`, e agora há teste cobrando siglas únicas — o teste antigo só cobrava nomes.

**Os dois botões ficam lado a lado.** O rascunho serve a quem não usa o modelo; a IA, a quem usa. Eles ocupam a mesma linha, dentro do cartão da IA, em todas as seções que sabem montar um rascunho: necessidade, quantidades e valor.

**Nenhum dos dois some depois que a seção tem texto.** O card da IA aparecia só com a seção vazia — o que tirava justamente o caminho de "redija a partir do que eu rascunhei". Agora fica sempre; com modelo ausente, desabilitado com o motivo escrito (ADR-029).

**O que já está escrito vai no pedido de redação.** `POST .../sections/{code}/generate` passou a aceitar `draft`, e a tela manda o conteúdo da seção — rascunho da plataforma ou texto do servidor. É a regra que o cliente pediu para valer em todas as seções: o modelo parte do que existe em vez de descartá-lo. O provedor de template, que não redige, devolve o rascunho junto do aviso — perder o texto de quem pediu ajuda seria o pior resultado possível.

## 67. A seção do PCA passa a ser editável, e o que você informa vale

Dois relatos sobre a mesma tela, e os dois procedem.

**"Informar outro item do plano" não fazia nada.** Era verdade: a busca vinha antes da declaração, então informar o item de uma demanda **já encontrada** gravava a anotação e descartava o resto no mesmo instante. A tela oferecia a ação e dizia "registrada como sua" enquanto nada mudava. Agora o que o servidor informa **vence a busca** — ela casa por termos e erra, e quem responde pelo documento é ele. O rótulo continua distinguindo "Encontrado no PCA" de "Informado por você": fundir os dois faria a plataforma parecer ter conferido o que ninguém conferiu.

**Sobre a lei, você está certo.** Não constar do PCA não impede a contratação. O Art. 18, § 1º, II pede que o ETP **demonstre** a previsão *ou* justifique a ausência dela, e o plano é revisável no exercício. Por isso informar um item que não existe no plano importado sempre valeu — e agora tem efeito de verdade —, e por isso a plataforma nunca travou aqui.

**"O que vai para a seção" virou campo editável.** Era um bloco de leitura, e "Citar na seção" escrevia o parágrafo **direto no documento** — texto de processo administrativo entrando sem ninguém ler, sem como ajustar. Agora o botão preenche o campo, você revisa, edita e grava com o Salvar de sempre. É o mesmo comportamento da IA (§66), e a rota que gravava sozinha saiu do servidor (ADR-039).

Com o campo aberto, a seção também aceita o que a plataforma não sabe propor: a justificativa da contratação não prevista, escrita à mão. E o par de botões da §66 está lá — citar não substitui a IA, e a IA parte do que estiver escrito.

## 68. Salvar deixa de apagar a dispensa

Relato: dispensar a seção, clicar em "Salvar e Avançar", e nada acontecer. Reproduzido em e2e: o `PUT` da seção troca o par (texto, justificativa), e o salvamento mandava `dispensationJustification: null` — **apagando a dispensa registrada segundos antes**, em silêncio. A seção voltava a "não iniciada" e o progresso caía. Valia para os dois botões, "Salvar" e "Salvar e Avançar", e para toda seção dispensável.

Agora, enquanto o texto continua em branco, o salvamento reenvia a justificativa que está lá. Escrever na seção continua desfazendo a dispensa — é o que escrever significa, e aí a justificativa sai porque a seção passou a ter conteúdo.

**A dispensa também passou a valer onde não valia.** Ela só era oferecida no editor genérico; a seção do inciso II (Demonstração da Previsão no PCA) é dispensável pelo Art. 18, § 2º e tem painel próprio — ficava sem o caminho. Agora o bloco é renderizado uma vez, abaixo do conteúdo, para **toda** seção dispensável, tenha painel ou não.

Vai coberto por e2e com um servidor que guarda o que recebe: em teste de componente o `PUT` some no mock, e o defeito — que era exatamente o servidor receber o campo errado — passaria batido.

## 69. A revisão e a geração viram uma etapa, e não a última seção

O Posicionamento Conclusivo — inciso XIII do ETP — carregava seis coisas que não são dele: o aviso de obrigatórias faltando, o "Acrescentar seção", a prévia do documento, o aviso de lacunas silenciosas, o "Finalizar e Gerar" e, por consequência, a perda do "Salvar e Avançar" que todas as outras seções têm. A seção da lei estava fazendo o papel de tela de fechamento.

Três efeitos, todos ruins: para olhar o documento inteiro era preciso **abrir um inciso**; escrever a conclusão competia com revisar o todo na mesma tela; e a última seção era a única que não se comportava como seção.

**Agora é uma etapa.** "Revisão e Geração" fecha a trilha, sem número, sem fundamento legal e fora da contagem de progresso — porque não é um inciso do documento. Ela é **alcançável a qualquer momento**: revisar o documento inteiro não deveria depender de chegar ao fim dele. O cabeçalho dela não tem "Salvar" nem "Orientações", que são ações de seção.

**A geração saiu das seções.** Havia um atalho de "Finalizar e Gerar" que aparecia em qualquer seção assim que as obrigatórias estivessem resolvidas — gerar sem passar pela prévia. Agora o documento se gera de um lugar só, depois de a pessoa poder ver o que vai sair.

A última seção voltou a ser seção: "Salvar e Avançar" leva à etapa final, que é o passo seguinte e antes não existia. Vale para todos os documentos — a trilha é a mesma para ETP, TR, Edital, Contrato, Mapa de Riscos e Cotação.

**No DS**, os variants `success` e `dark` ganharam estado desabilitado, que só o `primary` tinha: o "Finalizar e Gerar" travado continuava verde, convidando um clique que não acontecia.

## 70. A fonte de pesquisa de preços passa a ser escolha da lei, e persiste

Três coisas na mesma tela do editor.

**O número do processo no lugar do UUID.** O painel do editor mostrava `1b10c406-6c87-42d7-99de-962d41e6e5f2`. Ninguém identifica processo por UUID — nem para conferir, nem para falar com alguém. Agora mostra `PROC-2026-000007`, como o resto da plataforma. O UUID continua onde ele serve: na URL.

**A fonte de pesquisa de preços virou lista, obrigatória e gravada.** Eram três opções soltas na tela, escolhidas com radio, e a escolha vivia só na memória da aba: trocar de seção apagava a marcação. Pior, a escolha ia para a memória de cálculo — o texto que a seção guarda — sem o fundamento legal.

Agora são os **cinco parâmetros do Art. 23, § 1º, da Lei 14.133/21**, detalhados pela **IN SEGES/ME nº 65/2021**, na ordem de preferência que a IN estabelece: Painel de Preços e Banco de Preços em Saúde primeiro (inciso I); contratações similares da Administração (II); tabela de referência do Executivo federal e mídia especializada (III); base nacional de notas fiscais eletrônicas (V); e a pesquisa direta com no mínimo três fornecedores **por último**, de propósito — a IN manda evitar que ela seja fonte única. Cada opção mostra seu fundamento junto: parafrasear artigo de lei em documento de contratação é defeito, não estilo.

**"Outra (informar)" existe de propósito.** Contratação municipal tem exceção — cotação de consórcio intermunicipal, tabela estadual —, e recusá-la transformaria orientação em obstáculo. O que a plataforma não faz é inventar o artigo dela.

**A escolha não ganhou armazenamento próprio: ela é a linha da memória de cálculo.** É lá que o controle vai procurar de onde saiu o preço, e guardá-la em outro lugar criaria um segundo registro da mesma coisa — que divergiria. Por isso ela volta marcada ao reabrir a seção: é lida de volta do texto gravado. E o rascunho só é oferecido depois da escolha: sem a fonte não há memória a montar, porque o parágrafo afirma de onde vem o preço.

**O "Salvar" do cabeçalho não é o "Salvar e Avançar" — mas se chamava igual.** A dúvida era legítima: dois botões, mesmo verbo, mesma tela. Eles fazem coisas diferentes. "Salvar e Avançar" declara a seção **Completo** — é o que conta no progresso e o que libera a geração do documento. O de cima guarda o texto **sem afirmar que a seção está pronta**, que é o que se quer ao parar no meio de um parágrafo. Remover seria tirar o único jeito de guardar trabalho inacabado. Ele ficou, com o nome do que faz: **"Salvar Rascunho"**.

**E havia uma perda de trabalho por trás disso.** Trocar de seção — pela trilha ou por "Seção Anterior" — recarregava o rascunho da seção de destino e **descartava em silêncio** o que estava escrito e não salvo. O "Salvar" do cabeçalho era a única defesa, e só para quem soubesse que precisava dela. Agora a troca grava antes o que está na tela, como rascunho: nunca "Completo", que continua sendo o que só "Salvar e Avançar" declara. Coberto por e2e com servidor que guarda o que recebe — inclusive o `status`, que é onde os dois botões diferem.

## 71. O `/GeraDocsFrontend` some da URL de desenvolvimento

`localhost:3000` respondia 308 e a aplicação só abria em `localhost:3000/GeraDocsFrontend`. O prefixo estava fixo no `next.config.ts`, e por isso valia em toda parte — inclusive na máquina de quem desenvolve, onde ele não tem função nenhuma. Um detalhe da hospedagem aparecendo em toda URL do dia a dia.

Ele existe por um motivo só: o GitHub Pages serve projeto sob o nome do repositório, e não na raiz do domínio. Então quem publica é que o declara — `NEXT_PUBLIC_BASE_PATH` no `deploy.yml` —, e o `next.config.ts` só o aplica quando ele vem. Localmente a URL é a que se espera: `localhost:3000/processos/detalhe?id=…`.

**De quebra, a caixa estava errada.** O prefixo era `/GeraDocsFrontend` e o repositório é `geradocs-frontend`; o endereço publicado é `alexandre-cardozo.github.io/geradocs-frontend/`. Funcionava porque o Pages é tolerante com a caixa do segmento do repositório — não porque estivesse certo. Agora o prefixo é o nome do repositório, literal.

O `playwright.config.ts` e o `e2e/api.ts` leem o mesmo env var, de modo que a suíte roda igual com prefixo ou sem. E o link de redefinição de senha do backend (`PASSWORD_RESET_FRONTEND_URL`) passou a apontar para `http://localhost:3000/redefinir-senha` no ambiente local.

## 72. As correções do ETP valem para os seis documentos — o que já valia e o que faltava

Pergunta legítima depois de várias rodadas de ajuste no ETP: o que foi corrigido ali chegou ao TR, ao Edital, ao Contrato, ao Mapa de Riscos e à Cotação? A resposta se divide em duas metades.

**O que já valia, porque mora no editor.** O editor (`/processos/documento`) é **um só** para os seis tipos: muda o catálogo de seções, não a tela. Então estas correções nunca foram do ETP —

- a dispensa que sobrevive ao salvamento (§68) e a dispensa oferecida em **toda** seção dispensável, tenha painel ou não — o Contrato tem três (matriz de riscos, subcontratação, proteção de dados), o Edital e o Mapa uma cada;
- a etapa final separada da última seção (§69);
- o número do processo no lugar do UUID, o "Salvar Rascunho" e a troca de seção que não descarta o texto (§70);
- o botão de IA que nunca some e parte do texto já escrito (§66);
- paleta, largura e rolagem.

Isso era conclusão de **leitura de código**, e a suíte inteira exercitava só o ETP. Agora o e2e roda a dispensa e a troca de seção também no **Contrato** — três seções dispensáveis e nenhum painel, que é justamente o caminho genérico.

**O que faltava: os painéis.** Painel só existia no ETP, e painel é onde vive o pré-preenchimento a partir do que o processo já tem. Havia seções, em outros documentos, pedindo **exatamente a mesma coisa** que um inciso do ETP — e obrigando a redigitar à mão número que a plataforma já tinha. Número digitado duas vezes diverge, e aí duas peças do mesmo processo se contradizem.

O painel passou a acompanhar a **matéria** da seção, e não o documento:

| Documento | Seção | Painel | Por quê |
|---|---|---|---|
| TR | Definição do Objeto (Art. 6º, XXIII, 'a') | quantidades | a alínea define o objeto "com natureza, quantitativos e unidades de medida" |
| TR | Fundamentação da Contratação ('b') | necessidade | referencia o ETP e demonstra a mesma necessidade pública |
| TR | Estimativa do Valor ('i') | valor | os mesmos preços unitários e a mesma memória de cálculo do inciso VI |
| Cotação | Metodologia e Preço de Referência (Art. 23, caput) | valor | o preço de referência sai da mesma apuração — e agora com a fonte da lei (§70) |

Os painéis já se rotulavam pela seção que os hospeda, então cada documento cita o **seu** fundamento. E os dados que eles leem são do **processo** (DFDs, itens, valor declarado), não do documento — por isso serviram sem adaptação.

**PCA e ATA continuam só no ETP:** são os incisos II e V, sem correspondente nos demais.

**O que ficou de fora, de propósito.** A Cotação tem duas seções sobre fontes — "Fornecedores e Fontes Consultadas" (Art. 23, § 1º) e "Preços Coletados" (§ 2º) — que pedem **várias** fontes, cada uma com data de coleta, validade da proposta e fornecedor identificado. O campo do §70 escolhe **uma**. Portar não resolveria: é um cadastro de coletas, não um campo, e inventá-lo aqui seria desenhar por analogia. Fica registrado como lacuna conhecida. Pelo mesmo motivo, "Adequação Orçamentária" do TR ('j') não recebeu o painel de PCA: a seção é sobre dotação orçamentária — que a plataforma não conhece —, e um painel que preenche metade dela faria a seção parecer pronta sem estar.

## 73. A dotação orçamentária deixa de ser texto e vira cadastro do processo

Três seções, em três documentos, pediam o **mesmo crédito** e não tinham de onde tirá-lo: a Adequação Orçamentária do TR (Art. 6º, XXIII, `j`), a Dotação Orçamentária do Edital (Art. 150) e a cláusula do contrato (Art. 92, VIII). Escritas à mão, três vezes, as três divergem — e aqui a divergência custa caro: o **Art. 150 torna a ausência da indicação dos créditos causa de nulidade do ato**, e o Art. 92, VIII exige o crédito "com a indicação da classificação funcional programática e da categoria econômica", nome por nome.

**Agora o crédito é declarado uma vez, no processo.** Unidade orçamentária, programa de trabalho, natureza da despesa, fonte de recurso, ficha (opcional — nem todo ente a usa), exercício e valor. Várias por processo, como os DFDs: a despesa de uma contratação compartilhada corre por mais de um programa de trabalho, e a de um contrato plurianual por mais de um exercício.

**O painel confronta o total com o valor estimado.** É isso que faz a palavra "adequação" significar alguma coisa: declarar o crédito e não confrontá-lo com a despesa deixaria a seção afirmar uma adequação que ninguém verificou. Quando os créditos não cobrem, o rascunho deixa a diferença **em colchetes** em vez de afirmar suficiência que os números não sustentam.

**No TR a seção tem duas metades, e agora tem as duas.** A alínea `j` pede a dotação *e* a previsão no PCA vigente; o Art. 150 e o Art. 92, VIII pedem só o crédito. Por isso a verificação do PCA aparece no TR e não no Edital nem no Contrato — foi exatamente por isso que, na §72, o painel de PCA não foi plugado ali sozinho: preencheria metade e a seção pareceria pronta.

**Três ações de auditoria e não uma**, pela mesma razão do DFD (§68): declarar, corrigir e retirar mudam a cobertura da despesa de formas diferentes. A trilha nomeia o programa de trabalho que saiu — quando um crédito deixou de constar, e por ordem de quem, é pergunta que alguém vai fazer.

Cobertura: 807 testes de unidade (100% em `lib/**`), 53 e2e — incluindo a travessia que teste de componente não alcança: declarar no processo e ver o crédito aparecer na cláusula do contrato. No backend, 860 testes com JaCoCo 100% em `domain` e `application`.

## 74. A pesquisa de preços passa a existir — e a Cotação deixa de ser folha em branco

As cinco seções da Cotação eram escritas inteiramente à mão, e a estimativa de valor do ETP somava o `unitPrice` que a secretaria digitou no DFD. Esse número é exigido — **Decreto 10.947/2022, Art. 8º, IV** —, mas a própria norma o chama de estimativa **preliminar**, obtida por **procedimento simplificado**, e ele serve ao PCA. O valor da contratação vem do **Art. 23 da Lei 14.133/21** e da pesquisa de preços, que a plataforma não tinha onde guardar. Era a maior lacuna de conformidade do fluxo, não uma falta de conforto.

**A série de preços coletados.** Uma linha por preço obtido — que é o que a **IN SEGES/ME nº 65/2021, Art. 3º** chama de "série de preços coletados": item, fonte, preço, data **e hora** da coleta (a hora é exigida para mídia e sítio eletrônico pelo Art. 5º, III), fornecedor com CNPJ e validade da proposta (Art. 5º, § 2º). Fornecedor, documento e validade ficam opcionais porque dependem da fonte: o Painel de Preços não tem CNPJ de fornecedor, e exigi-los de todas obrigaria a inventar dado para registrar um preço legítimo.

**Quatro seções leem da mesma série**, em vez de pedir o mesmo número quatro vezes:

| Seção | O que o painel entrega |
|---|---|
| Fornecedores e Fontes Consultadas (Art. 23, § 1º) | as fontes efetivamente usadas, com quantos preços vieram de cada, e o aviso quando nenhuma é parâmetro prioritário — o Art. 5º, § 1º manda priorizar os incisos I e II e justificar quando não for possível |
| Preços Coletados (§ 2º) | o cadastro da série, agrupada por item |
| Análise Crítica | menor, média, mediana e maior por item; aviso de série curta (Art. 6º, § 5º) e marcação do que destoa |
| Metodologia e Preço de Referência | os três métodos que o Art. 6º admite — média, mediana, menor — e o total apurado |

**A plataforma não descarta preço.** O Art. 6º, § 2º admite desconsiderar valores inexequíveis, inconsistentes ou excessivamente elevados, mas o § 3º exige critério "fundamentado e descrito no processo". Então ela **aponta** o que destoa da mediana e deixa o critério em colchetes, para quem responde pelos autos escrever. O percentual de triagem não é critério legal — a IN não fixa nenhum —, e a tela diz isso.

**O método escolhido não tem armazenamento próprio:** ele é a linha da memória de cálculo, como a fonte de pesquisa do §70. Guardá-lo em outro lugar criaria um segundo registro da mesma decisão, e os dois divergiriam.

**No DS**, o `Input` passou a aceitar `date` e `datetime-local`. Campo de texto com máscara própria seria reimplementar calendário — e a máscara divergiria do que o servidor grava.

> Revisto pelo §166: "Preços Coletados" cita o Art. 23, § 1º; o preço destoante sai do cálculo em "Desconsiderar", com o motivo; e o preço de referência e o total vêm calculados do servidor da API.

## 75. Os três valores do processo param de ser três números soltos

A pergunta era direta: o preço do DFD é necessário, ou informação desnecessária? E o valor total digitado na abertura?

**Os dois ficam — porque são coisas diferentes**, e o defeito era tratá-los como a mesma:

| Valor | Quem declara | Fundamento | O que é |
|---|---|---|---|
| Preço unitário do item, no DFD | secretaria requisitante | **Decreto 10.947/2022, Art. 8º, IV** | estimativa **preliminar**, "por meio de procedimento simplificado" |
| Valor total, na abertura | quem abre o processo | valor do PCA / soma dos DFDs | referência de planejamento |
| Valor estimado da contratação | a pesquisa de preços | **Art. 23, Lei 14.133/21** | o que vai ao ETP VI, ao TR `i`, ao edital e ao contrato |

Retirar o preço do DFD quebraria a peça que alimenta o PCA — a norma o exige. O que estava errado era o **papel** que ele ganhou: o painel de valor do ETP somava o palpite da secretaria e o apresentava como o valor estimado da contratação.

**Agora a estimativa prefere o preço apurado na pesquisa** e cai para a preliminar só enquanto a coleta não existe — dizendo qual das duas está usando, na tela e no texto da seção. Cada linha da memória de cálculo diz de onde veio o preço: da pesquisa, com quantos preços e por qual método, ou da estimativa preliminar do DFD. E, enquanto houver item sem pesquisa, o rascunho deixa a pendência em colchetes.

**O método é o que a Cotação declarou**, e não um padrão da tela do ETP: se o ETP somasse pela média enquanto a Cotação adotou a mediana, duas peças do mesmo processo apresentariam valores diferentes para a mesma contratação. Ele é lido da seção de metodologia da Cotação, e só quando ela é um dos documentos escolhidos.

**O valor da abertura deixou de ser inerte.** Ele era digitado uma vez e nunca mais conversava com nada — verifiquei: nenhuma regra o consultava. Agora o processo mostra os três lado a lado, aponta a divergência e oferece **adotar** o que a demanda sustenta. Oferece, e não troca: quem responde pelo processo é quem decide qual valor ele declara.

**Fica anotado, e fora desta entrega:** o valor do processo também deveria conferir a modalidade contra os limites do Art. 75 (dispensa por valor), alertando sem bloquear. Hoje ninguém confere.

## 76. O preço coletado ganha o documento que o comprova

O **Art. 3º da IN SEGES/ME nº 65/2021** exige que a pesquisa contenha a memória de cálculo "e os **documentos que lhe dão suporte**". A série existia desde a §74, mas o lastro de cada preço não: quem fosse conferir a contratação tinha o número e não tinha de onde ele saiu.

**Imagem entra aqui e não entra no DFD.** O preço obtido em sítio eletrônico, que o Art. 5º, III admite, só se comprova pela **captura da página com data e hora visíveis** — é a evidência típica de uma coleta. Proposta formal chega em PDF, contratação similar em planilha. Por isso os tipos aceitos aqui são PDF, DOCX, XLSX/XLS, CSV, PNG e JPEG, e não os três do DFD.

**A coleta nasce sem documento, de propósito.** O preço é anotado na hora da consulta e o comprovante às vezes chega depois — exigi-lo no registro transformaria orientação em obstáculo, e a pessoa acabaria não registrando o preço. A tela mostra a pendência (`Sem documento de suporte`) sem bloquear nada.

**Substituir é permitido, e a trilha nomeia o documento trocado** — como no DFD (ADR-028). Sobrescrever o lastro de um preço em silêncio é o que não pode acontecer.

Tabela separada de `price_quotes`, pela mesma razão do DFD: a série é lida inteira a cada abertura das seções da Cotação, e coluna `bytea` em entidade JPA entra no `select` por padrão — seriam dezenas de MB para desenhar uma tabela de preços.

## 77. O valor da dispensa passa a ser conferido contra o limite (Art. 75, I e II)

A plataforma deixava marcar "Dispensa de Licitação" em processo de qualquer valor e não dizia nada. Um processo de R$ 1,2 milhão saía com ETP, TR, Edital e Contrato citando um fundamento que o próprio valor contradiz. Contratação direta fora das hipóteses legais é **nulidade do ato** e responsabilização de quem lhe deu causa — e a plataforma tinha os dois números na mão.

**Três decisões que uma conferência ingênua erraria:**

**Os limites são dado, não constante.** O Art. 182 manda atualizá-los pelo IPCA-E, e o decreto sai na última semana de dezembro — em 2026 são os do Decreto nº 12.807/2025 (R$ 130.984,20 e R$ 65.492,11); em 2025, os do 12.343/2024. Constante no código ficaria errada todo 1º de janeiro. Exercício sem linha cadastrada **não vira palpite**: a tela informa que os limites daquele ano ainda não foram cadastrados, porque limite errado é pior que limite ausente — o ausente ela avisa, o errado ela afirma.

**São dois limites, e qual se aplica não é inferível.** O inciso I vale para obras e serviços de engenharia; o II, para as demais compras e serviços — metade do primeiro. "Reforma da cobertura da escola" e "aquisição de telhas" começam parecidos e caem em incisos diferentes, então é declaração de quem abre o processo.

**O Art. 75 tem dezoito incisos e só dois têm teto.** Emergência, fornecedor exclusivo, guerra: nenhum tem limite de valor. Alertar sobre valor numa dispensa por emergência seria alarme falso — e alarme falso é como se aprende a ignorar alarme. Por isso o fundamento é um campo só, com três opções, e o alerta só existe nas duas primeiras.

**O exercício é o da abertura do processo, e não o do calendário.** Uma contratação aberta em 2026 se submete aos limites de 2026 mesmo que o documento seja gerado de novo em 2028 — amarrar ao relógio faria a conferência de um processo encerrado mudar de resultado sozinha. Mesma razão do exercício do PCA.

**Declarar o inciso pode acontecer depois.** Exigi-lo na abertura faria a pessoa inventar fundamento para poder seguir. Quando falta, o próprio alerta oferece declará-lo ali — e "pendente" só existe dentro da dispensa: dizer que falta o inciso de um pregão seria pendência inventada.

**E ela informa, nunca impede.** Quem escolhe o fundamento é quem responde pelo processo, e há razão que a plataforma não vê. O que ela não pode é calar sobre uma subtração que sabe fazer.

## 78. Consórcio e agência executiva dobram o limite (Art. 75, § 2º)

O parágrafo duplica os valores dos incisos I e II para "compras, obras e serviços contratados por consórcio público ou por autarquia ou fundação qualificadas como agências executivas". Sem isso, a conferência da §77 apontaria como irregular uma contratação que a lei permite — e alerta falso é como se aprende a ignorar alerta.

**Consórcio dobra pelo próprio tipo**, que a lei nomeia sem condição e que o cadastro de entidades já guarda. **A qualificação da autarquia e da fundação é declarada**, não deduzida: nem toda autarquia é agência executiva, e presumir que sim liberaria o dobro para quem não tem direito a ele. Esse é o erro perigoso — o outro lado erra para o lado seguro, apontando algo que a pessoa vai conferir; este afirma regularidade onde ela não existe.

Por isso a marcação só aparece para autarquia e fundação: oferecê-la a uma prefeitura seria escolha sem efeito, e ao consórcio seria redundante.

**A regra vive uma vez**, no domínio de acesso, com uma variante estática para o módulo de contratação — que precisa da resposta e não do agregado. Duas regras iguais divergem na primeira mudança.

O campo é opcional no corpo da requisição: ausente é "não", e exigi-lo quebraria todo cliente que já existia.

## 79. O somatório do exercício — onde o fracionamento aparece

O erro mais comum da dispensa por valor não é o processo grande demais. É o **fracionamento**: dez dispensas de vinte mil do mesmo objeto ao longo do ano. Nenhuma estoura o teto sozinha, e juntas estouram.

O **Art. 75, § 1º** manda considerar, para efeito dos incisos I e II, "o somatório do que for despendido no exercício financeiro pela respectiva unidade gestora". Quem olha um processo por vez não vê isso — **a plataforma vê, porque ela vê todos**. É a única parte desta conferência que nenhuma planilha faz sozinha.

A soma é por **entidade, exercício e inciso**, com o processo atual incluído. Não mistura entidades, porque o parágrafo fala da respectiva unidade gestora; não mistura incisos, porque os limites são dois. Fora dos incisos I e II não há somatório — somar o exercício de uma dispensa por emergência seria somar contra um limite que não existe.

**O que ela não afirma:** que houve fracionamento. A caracterização depende de os objetos serem "de mesma natureza", e isso é juízo de quem conduz os autos — a plataforma enxerga o inciso, não o objeto. O alerta diz o que somou e pede a conferência, em vez de acusar.

E, como o resto da §77, informa e não impede.

## 80. Auditoria do fluxo: o que a plataforma decidia no lugar do servidor

Validação do fluxo inteiro — sessões do editor, geração e processo — com um objetivo declarado: encontrar onde a plataforma decide no lugar de quem responde pelos autos.

**Primeiro, a boa notícia, e ela era suposição até agora.** A geração só tinha sido exercitada com o ETP; os outros cinco documentos nunca haviam saído da plataforma como arquivo. Agora os seis atravessam o caminho inteiro em teste — abrir o processo, escrever as indispensáveis, concluir, gerar em DOCX e PDF, **baixar** —, e o DOCX é aberto para conferir que o texto escrito, o título da seção e o número do processo chegaram ao arquivo. Os seis passam. "O fluxo está completo" deixou de ser leitura de código.

Três irregularidades apareceram no percurso.

### O documento dependente não tinha botão nenhum

O TR se fundamenta no ETP, o Edital tem o TR como anexo. A tela transformava isso em **trava**: enquanto a dependência não estivesse *gerada*, o cartão do documento não tinha ação alguma — não dava para abrir, nem para ler o que já estava escrito, nem para adiantar a redação.

Mas a ordem é do fluxo, não da lei: nada impede redigir o TR antes de gerar o ETP, e é assim que se trabalha quando o prazo aperta. Travar transformava orientação em obstáculo — exatamente o que fez o fluxo de aprovação sair do produto (§24). A dependência **continua dita**, agora como o que ela é: "Fundamenta-se em Estudo Técnico Preliminar". O botão voltou.

### Documento entrava no processo e não saía

Dava para acrescentar documentos ao processo e não havia como retirar nenhum — nem o que entrou por engano, nem o que a modalidade deixou de pedir. E enquanto ficasse na lista, contava como pendência no encerramento **para sempre**.

Retirar passou a existir. O que **não** sai é o documento já concluído: o arquivo foi gerado, baixado e provavelmente protocolado, e sumir da tela o documento que o próprio processo produziu deixaria o acervo com um arquivo sem origem. O servidor recusa dizendo por quê, e a tela nem oferece nesse caso.

### O rascunho divergia da versão gerada em silêncio

Depois de concluir um documento, editar o texto continuava permitido — e deve continuar: retificar é ato previsto. Mas nada avisava. O arquivo anexado ao processo dizia uma coisa, o editor mostrava outra, e a tela exibia "Finalizado" sobre um texto que já não era o do arquivo.

O documento agora declara `changedSinceVersion`, comparado pelo **mesmo hash que prova a versão** — forma canônica do corpo, que é o que sai impresso. O editor diz: há alterações depois da versão gerada, e o arquivo que está no processo ainda é o anterior.

### O que a auditoria confirmou como correto

- **Seção indispensável não admite dispensa**, e a dispensa exige justificativa — é o Art. 18, § 2º, e a recusa acontece no servidor, não só na tela.
- **Encerrar com documento pendente é permitido**, mediante justificativa.
- **A trilha da seção** não copia o texto: quem responde "o que estava escrito" é o snapshot da versão. Só a justificativa da dispensa vai literal, porque ela **é** a decisão.
- **Reabrir processo encerrado** existe.

## 81. O atalho de gerar leva à prévia

Na tela do processo, um documento com todas as indispensáveis resolvidas oferecia **"Gerar Documento"** — e gerava na hora, ali mesmo.

Era o mesmo atalho que a §69 tinha tirado de dentro das seções, sobrevivendo do lado de fora. Lá o argumento foi: gerar de qualquer seção, assim que as obrigatórias estivessem resolvidas, era gerar **sem passar pela prévia** — e o documento passou a se gerar de um lugar só, depois de a pessoa poder ver o que vai sair. O botão do processo restaurava exatamente o que aquela decisão removeu.

Agora ele se chama **"Revisar e Gerar"** e abre o editor já na etapa de Revisão e Geração, onde estão a estrutura, a prévia do corpo inteiro e o aviso de lacunas silenciosas. A geração continua a um clique — só que depois da leitura, e não no lugar dela.

O editor passou a aceitar `&etapa=revisao` para abrir direto na etapa final. É a mesma etapa alcançável pela trilha; o parâmetro só evita que quem veio do processo tenha de procurá-la.

## 82. Rotas com barra final — o login no celular voltava para a tela de login

Relato (08/10/2026): no celular, em homologação, a pessoa entrava com a credencial certa e a tela de login reaparecia vazia. No computador, não.

**Causa.** O site é publicado sob `basePath` (`/geradocs-frontend`) e, sem `trailingSlash`, o Next buscava os dados de navegação da raiz em `/geradocs-frontend.txt` — fora do site, 404 no Pages. Diante do 404, o Next desiste da navegação interna e **recarrega a página**. Toda ida para "/" recarregava: depois do login, pelo menu e pela guarda de RBAC. O access token vive só na memória e ia junto; a sessão dependia então do cookie de renovação, que é de outro site (`onrender.com`). O Chrome do computador o envia; o WebKit — motor de todo navegador no iPhone — o bloqueia. Sem renovação, a guarda devolvia ao login.

**Correção.** `trailingSlash: true`: cada rota vira pasta (`/login/index.html`) e os dados da raiz passam a ser `/geradocs-frontend/index.txt`, que existe. Vale também em desenvolvimento, para a URL local ser a da publicação. As URLs antigas, sem barra, continuam abrindo: o Pages redireciona a pasta para a versão com barra.

**Efeito colateral corrigido junto.** Com `trailingSlash`, o `usePathname` passa a devolver a barra (`/processos/`). O cabeçalho, o item ativo do menu e o RBAC comparam a rota por igualdade, e o título caía em "GeraDocs". A moldura lê agora a rota por `useRotaAtual` (`components/layout/use-rota-atual.ts`), que tira a barra final.

**Por que o e2e não pegou.** Ele rodava só contra o `next dev`, onde a raiz responde. A mesma suíte agora roda também contra o export estático, servido como o Pages serve (`scripts/servir-publicacao.mjs`, `E2E_PUBLICADO=1`), no CI. Contra o build anterior, o teste de login reprova; o teste do título reprova sem `useRotaAtual`.

**A config do repositório não chegava à produção.** O primeiro deploy da correção passou no CI e não mudou nada no Pages. O `actions/configure-pages`, com `static_site_generator: next`, não reconhece `next.config.ts`: cria um `next.config.js` em branco, injeta `output`, `basePath` e `images`, e o Next lê esse no lugar do nosso. Até aqui a config injetada era equivalente e ninguém notou. A opção saiu do `deploy.yml`, que agora reprova a publicação se `out/login/index.html` — fruto do `trailingSlash` — não existir.

**O que continua em aberto.** Recarregar a página (F5, nova aba) ainda perde a sessão no iPhone, porque o cookie de renovação segue sendo de terceiros. A saída é a da ADR-013 do backend: front e API sob o mesmo domínio registrável.

## 83. A forma de cálculo e a fonte da estimativa passam a ser do processo

Revê o §70 e o §74, que guardavam a fonte de pesquisa e o método de apuração **só no texto** da memória de cálculo. Dois defeitos saíram disso. Quem escrevia a memória à mão — ou não tinha itens para a plataforma escrevê-la — escolhia a fonte, salvava e a perdia, porque a linha nunca entrava no texto. E o ETP não tinha seletor de método: seguia o que a Cotação escrevera, com a média como padrão silencioso; um parceiro pediu a escolha entre média e mediana no ETP.

**A escolha é do processo** (ADR-051 do back-end): ETP, TR e Cotação estimam a mesma contratação, e cada um apurar por um método diferente faria as peças do mesmo processo apresentarem valores diferentes.

- **Onde se escolhe:** nas seções de valor — Estimativa do Valor do ETP e do TR, e Metodologia e Preço de Referência da Cotação —, que é onde o efeito no total aparece na hora. O seletor diz "Vale para Cotação, ETP e TR deste processo" e grava ao escolher; a fonte digitada à mão grava quando a pessoa para de digitar.
- **Na capa:** um resumo só de leitura ("Estimativa de valor: Mediana · Painel de Preços"), com o caminho até a seção (`?painel=valor` abre o editor nela). Seletor na capa trocaria o método sem mostrar o efeito.
- **Documento já gerado:** trocar o método pede confirmação, dizendo que o arquivo gerado não muda e que refletir a troca é retificar.
- **A memória continua sendo texto da pessoa.** Quando ela cita outra fonte ou outro método — ou não cita —, a tela avisa e oferece "Atualizar a Memória" (ou "Incluir na Memória"), que troca só essas linhas.
- **Processos anteriores:** a fonte e o método que o texto já declara vão para o processo na primeira abertura.
- A conciliação de valores da capa passa a apurar pelo mesmo método.

## 84. Menos texto na tela

As funcionalidades foram chegando cada uma com a sua explicação, e as telas ficaram carregadas: avisos de quatro linhas, dicas de campo que repetiam o rótulo, parágrafos que justificavam o produto ("a plataforma não descarta…", "quem assina responde…"). A revisão passou por todos os avisos, dicas e textos de apoio, com três regras:

- **Sai** o que repete o que a tela já mostra (o rótulo, o botão, o próprio dado), o que explica por que a plataforma age de certo jeito e o que só antecipa um passo seguinte óbvio.
- **Fica, em uma frase,** o que pede ação ou decisão — pendência, divergência, limite ultrapassado, documento que precisa ser retificado.
- **A referência legal continua literal**, mas entre parênteses ao fim da frase, e não como explicação do artigo.

O porquê de cada regra continua nos comentários do código e neste documento — que é onde quem mantém o produto o procura, e não na tela de quem preenche o processo.

## 85. A estrutura do documento segue a minuta da AGU quando ela existe

O back-end passou a ter **modelos de estrutura** (ADR-052): a lista de seções de um documento vem da minuta-padrão da AGU que se aplica à modalidade, e a Estrutura GeraDocs (o catálogo de sempre) fica para quem não tem minuta e para os documentos já em andamento. Fase 1: Edital (pregão e concorrência por menor preço, concorrência por técnica e preço, credenciamento) e Aviso de Contratação Direta.

**Na tela:**

- **Uma minuta aplicável:** o servidor já abre o documento nela; o editor só mostra qual é, no topo da lista de seções.
- **Mais de uma** (Edital da concorrência): antes da primeira seção, a etapa **Modelo do Documento**, com um cartão por minuta. Nada de escolher por padrão: a escolha muda a estrutura inteira.
- **Trocar Modelo**, no topo da lista de seções, abre a prévia do que acontece com o texto (mantidas, reunidas, em branco, sem lugar) antes de confirmar. Em documento já gerado, a prévia diz que a próxima geração será retificação — e a etapa final passa a pedir a natureza e o motivo, porque o servidor recusa concluir sem eles.
- **Texto da minuta:** a seção que o tem oferece **Usar o Texto da Minuta** como ponto de partida — nunca preenchido sozinho, porque é texto federal (Compras.gov.br, SICAF) que o município adapta. As notas explicativas da AGU ficam recolhidas em **Notas da AGU**, para não repetir o problema do §84.
- **Textos de outro modelo:** o que a troca não teve onde pôr aparece recolhido **só na seção do mesmo assunto**, com **Inserir nesta Seção** — o objeto da minuta anterior, na seção do objeto. O que não tem seção correspondente fica na etapa final, em **Textos Sem Seção Correspondente**. Nada some, e nada aparece onde não pertence.
- **A escolha da minuta ocupa a largura da área de trabalho**, como as demais telas do editor.

**Os painéis se ligam pelo assunto da seção, e não só pelo código:** o código passou a ser próprio de cada modelo (`PC03`), e o painel de dotação precisa aparecer onde o assunto é dotação, em qualquer modelo. O número impresso também vem do servidor: o preâmbulo da minuta não tem número, e as cláusulas seguem a numeração da AGU.

## 86. A natureza do objeto escolhe o TR e o Contrato da AGU

Fase 2 do §85 (ADR-053 do back-end). A AGU tem dois TRs (compras; serviços e obras) e quatro contratos (compras; serviços sem e com dedicação exclusiva de mão de obra; obras e serviços de engenharia). O que separa um do outro é a **natureza do objeto**, que passa a ser um campo do processo:

- **Novo Processo e capa:** "Natureza do Objeto", opcional ("Não informar agora"), com a dica de que é ela que escolhe a minuta.
- **Declarada,** TR e Contrato em branco já abrem na minuta certa. **Sem ela,** a etapa Modelo do Documento oferece as opções.
- **Painéis do TR na minuta:** quantidades (condições gerais), necessidade, valor e dotação, ligados pelo assunto da seção — o mapa agora é por tipo de documento, porque o "objeto" do TR tem painel e o do Edital não.
- **Contrato:** o título da cláusula já traz o ordinal ("Cláusula Primeira – Objeto"), e por isso o trilho mostra um traço no lugar do número.

## 87. A IA revisa o documento na etapa final, e nada entra sem aceitar

Fase 3 do §85 (ADR-054 do back-end). A redação da IA passou a levar a minuta da seção, as outras seções já escritas, os dados do processo e os trechos das normas vigentes do órgão. Na tela:

- **Revisão com IA**, no topo da etapa final, antes da geração: revisa seção por seção as que têm texto, com o andamento ("Revisando 3 de 12") e **Parar**.
- **A sugestão aparece marcada sobre o texto atual**, por palavra: o que sai riscado, o que entra destacado — com "Removido:"/"Incluído:" para leitor de tela. Por palavra, e não por letra: quem assina lê frases.
- **Aceitar** grava a seção; **Descartar** tira a sugestão. Nada é gravado sozinho: a revisão é sugestão, e quem decide é quem assina.
- Sugestão que só muda espaços não conta; a seção sem mudança entra na contagem "sem alteração", e a que falhou é dita pelo nome, sem interromper as outras.
- **Sem modelo de IA**, o botão fica desabilitado com o motivo antes do clique, como o Gerar com IA da seção.
- A geração do arquivo continua determinística: a IA só sugere texto, não monta o documento.

## 88. Justificativa do Art. 19, § 2º, versão nova da minuta e modelo do órgão

Fase 4 do §85 (ADR-055 e ADR-056 do back-end). A lei pede que a não utilização das minutas seja justificada por escrito e anexada ao processo (Art. 19, § 2º, Lei 14.133/21). Na tela:

- **Seção alterada:** quando o texto salvo deixa de fora cláusulas obrigatórias da minuta, a seção diz quantas ("deixa de fora 1 de 3 cláusulas"), lista quais em **Cláusulas Fora do Texto** e oferece **Justificativa da Alteração**. Adaptar (colchetes, alternativas, "se for o caso") não conta. Justificada, o aviso vira informação.
- **Etapa final — Minuta da AGU:** o documento que não segue a minuta existente pede a **Justificativa de Não Utilização da Minuta**; as seções alteradas aparecem com o estado (justificada ou não) e **Abrir Seção**. No modelo do órgão, mostra a justificativa dele.
- **Orienta, não trava:** nada disso impede concluir ou gerar. Cada justificativa vai para a trilha do processo, com o texto.
- **Versão nova da minuta:** a linha do modelo mostra "Versão set/2026 disponível"; **Trocar Modelo** passa a oferecê-la, com a prévia de sempre.
- **Modelos do Órgão** (navegação principal): o coordenador publica um modelo sobre uma minuta da AGU — título, justificativa obrigatória e o texto-padrão de cada seção, que começa com o da minuta —, publica a versão seguinte e desativa. O servidor consulta. O modelo ativo aparece na escolha da minuta como "Modelo do órgão", ao lado das da AGU; com ele, o documento em branco passa a pedir a escolha.

**Adendo (verificação pós-lançamento):** a prévia da troca passou a dizer quantas seções **voltam com o texto que já tinham** — ao voltar à minuta anterior, ela mostrava "0 seções recebem o texto" e listava quase tudo como "sem lugar", embora nada se perdesse. O texto igual ao que já está na seção de destino deixa de contar como sem lugar.

## 89. Normas e Modelos do Órgão ficam nas Configurações, só para o coordenador

As duas telas definem o **conteúdo** dos documentos do órgão — as normas que a IA segue e que a etapa final cita como ato normativo, e as minutas adaptadas que estruturam os documentos. São especificação técnica da entidade, mantida por quem responde por ela. A decisão anterior (ADR-043 do back-end) as pôs no menu principal para o servidor consultar e baixar as normas; a consulta isolada não justificava a tela no menu de quem elabora.

- **Coordenador:** "Normas do Órgão" e "Modelos do Órgão" abrem a seção Configurações, antes de Timbre, Secretarias, PCA e Usuários.
- **Servidor:** as duas rotas deixam de existir para ele. Ele continua usando o que elas definem onde serve: a lista de normas vigentes no ato normativo da etapa final, o modelo do órgão na escolha da minuta, os trechos das normas na redação com IA. A API de consulta segue aberta ao servidor por isso; cadastrar, alterar, publicar e desativar já eram só do coordenador.

## 90. A prévia da troca de minuta diz as duas estruturas antes do destino do texto

A prévia contava as seções da **minuta nova** ("1 recebe o texto · 19 ficam em branco"), mas a pessoa pensa no documento que tem: com o Contrato de obras (18 seções) indo para o de mão de obra (20), parecia que 17 seções se perderiam, e o trilho passava de "1 de 18" para "1 de 20" sem explicação.

- **Primeiro a estrutura:** "18 seções hoje → 20 seções na nova minuta", contadas como o trilho conta — as seções criadas pelo servidor acompanham a troca e entram nas duas contas.
- **Depois o texto já escrito**, só o que acontece: recebe o texto da seção do mesmo assunto, junta o texto de mais de uma, volta com o texto que já tinha; o que não tem seção do mesmo assunto fica guardado. Sem nada escrito: "só a estrutura muda".
- As seções em branco vêm por último ("19 seções começam em branco"), em vez de dividir a linha com o que recebe texto.
- Os cartões da troca dizem quantas seções cada minuta tem, e a confirmação diz quantas o documento passa a ter. Concordância de número em tudo ("1 seção", e não "1 seções").

## 91. Orientação do servidor à IA, por seção, com curadoria do sistema

No cartão "Gerar com IA" de cada seção, **Orientar a IA (opcional)**: um campo recolhido para quem elabora dizer o que a seção deve enfatizar (ADR-057 do back-end).

- **Só para aquela seção:** a orientação vai no pedido da seção aberta e não é gravada; trocar de seção a deixa para trás, e nenhuma outra seção a recebe.
- **Curadoria do sistema, sem aprovação de ninguém:** o servidor confere a orientação antes de mandar ao modelo. O que é claramente problemático — dado pessoal, tentativa de mudar as regras da IA, pedido vedado em contratação pública, ofensa — volta recusado, com o motivo no próprio campo, para reescrever. O que é sensível mas pode ser legítimo (marca, exclusividade, urgência, contratação direta) segue, e o aviso com o artigo aparece no campo.
- **Na tela:** contador de 500 caracteres, contado como o servidor conta; o aviso "Não inclua dados pessoais"; o campo só aparece com IA disponível.
- A falha da geração sem orientação passou a aparecer como aviso — antes, o clique falhava em silêncio.

## 92. A marca passa a ser GovPro + GeraDocs (opção A · Faceta)

A empresa deixou de se chamar LAHHM e passou a ser **GovPro**; o GeraDocs é um produto dela. A marca aprovada em 28/10/2026 (opção A · Faceta, manual em `marcas-govpro-geradocs/marca-aprovada/`) substitui as artes antigas em todo o aplicativo.

- **Logo oficial em SVG:** login, redefinir senha e barra lateral usam `public/geradocs-logo-white.svg` (símbolo + nome em Montserrat, já em curvas). O nome deixou de ser texto digitado em Plus Jakarta Sans ao lado do símbolo: a marca tem fonte própria, e redigitá-la em outra fonte seria uma segunda marca. O crédito da empresa usa `public/govpro-logo-white.svg` ("GeraDocs é uma solução GovPro").
- **Favicon** (onde mora mudou no §137): `app/icon.png` e `app/favicon.ico` com o símbolo em fundo totalmente transparente, miolo da folha inclusive — o selo azul-marinho virava um quadrado escuro na aba clara; `app/apple-icon.png` continua no selo, porque o iOS não aceita transparência.
- **Identificação:** login e redefinir senha com o logo, o slogan "Contratações públicas inteligentes" em Montserrat com a faixa da marca embaixo (azul, amarelo e verde, a do papel timbrado) e as faixas diagonais de canto; a referência à Lei 14.133/21 passou para o cartão. Na barra lateral, uma linha só, da altura do cabeçalho: o logo do GeraDocs (22 px), um filete e o logo da GovPro (12 px), sem texto entre eles, de ponta a ponta da barra — as mesmas pontas da faixa da marca —, centralizados na altura; a faixa da marca na linha do filete do cabeçalho — a marca identifica sem disputar atenção com a navegação. A Montserrat (`font-marca`) entra só nos textos que acompanham o logo.
- **Carregamento:** **`MarcaCarregando`** (`components/shared/marca-carregando.tsx`) desenha o símbolo em varredura circular, o mesmo movimento do GIF da marca, mas em SVG transparente. Entra no `LoadingState` das telas e no splash do `GuardaSessao`; o `InlineSpinner` e os botões continuam com o giro discreto. Fica registrado como extensão aprovada do DS (§17).
- **Tokens `--color-marca-*`:** as cores do símbolo, só para o desenho da marca; a interface continua nos tokens de antes.
- **Design system:** `design_system/assets/` traz as artes novas em SVG e PNG; as artes LAHHM foram excluídas. O namespace do bundle virou `GovProGeraDocsDesignSystem_11bcef`.

## 93. Retificar acontece no editor, junto da versão nova

A retificação existia em dois lugares, cada um com metade dela. Na capa do processo, "Retificar" abria um painel que pedia a natureza e a descrição mas não deixava mudar o texto — e gerava a versão nova com as seções como estavam: sem edição prévia, a v3 saía com o mesmo texto (o mesmo hash) da v2, declarada como correção. No editor, o texto mudava, mas "Regerar" criava a versão nova sem perguntar nada. O painel da capa ainda perdia quem elaborou: concluía sem os dados da etapa final, e o servidor punha no arquivo quem clicou.

- **Um caminho só:** "Retificar", na capa e no acervo, leva ao editor (`?retificar=1`), que avisa que é uma retificação e aponta para Revisão e Geração. A retificação se declara lá, onde o texto editado já pode ser lido e onde se escolhe quem elaborou e a portaria.
- **Toda versão nova diz como entra no histórico:** depois da primeira geração, a etapa final pergunta se a v{n+1} é **Regeração** (ajuste antes de o documento sair da plataforma, sem registro de retificação) ou **Retificação** — erro material ou alteração substancial, com o que foi corrigido. O botão fica travado até a escolha, e diz por quê. Regerar continua possível: marcar toda versão como retificação esvaziaria a palavra (§30).
- **Sem edição, aviso:** com as seções iguais às da versão gerada, a etapa diz que a nova sairia com o mesmo texto. Orienta e deixa seguir — trocar só quem elaborou ou a portaria também é motivo de versão.
- **Modelo trocado depois de gerar** (ADR-052 do back-end): a mesma etapa, sem a opção de regeração. Antes, um painel substituía a etapa inteira, sem prévia nem elaboração.
- **A errata foi para o acervo**, ao lado do histórico do texto: ela compara versões já geradas, e no painel da capa aparecia antes de a versão nova existir.
- **Pendente:** o rótulo `v2 · RETIFICADO` ainda vale para toda versão a partir da segunda, inclusive regeração. Distinguir pede que o servidor diga se a versão vigente foi retificação declarada.

## 94. A interface passa a usar a paleta e a fonte da marca

Auditoria de 28/10/2026 nas 19 telas: login e barra lateral já estavam na marca nova (§92), o resto ainda falava a paleta anterior. Como toda cor do app sai de um token, a adequação é **troca de valores** — nenhum componente nem disposição mudou.

- **Azuis da marca:** `royal` #2563EB → **#1F5FD6** (hover #1650C4), `electric` #38BDF8 → **#4C93FF**, `petroleum` #0D3B66 → **#0E3A94**, `text-1` → **#0A1F44**. Os nomes ficam; royal e electric eram o azul 600 e o céu 400 do Tailwind e, ao lado do logo, apareciam como um segundo azul. Contraste do primário: 5,17 → 5,73:1.
- **Verde da marca = sucesso:** `success` #10B981 → **#0B7A38** e pontos de Aprovado/Concluído **#14A04B**. O botão "Finalizar e Gerar Documento" tinha texto branco a **2,54:1** (reprovava AA); agora 5,45:1.
- **Amarelo da marca = atenção** (revisa a §64; **desfeito nos avisos pela §95**): fundo #FFF8E1, borda #FFE08A, texto #5C4300 (8,75:1), ícone e ponto #8F6300 (5,0:1). "Aguardando" deixa de ser o mesmo azul de "Em Elaboração" — isso continua valendo.
- **Neutros com o viés azul do manual:** `ice` #F4F7FC, `border` #DCE3EE, `border-soft` #EEF2F8; os cinzas de texto seguem acima de 4,5:1.
- **Degradês e superfícies escuras** nos azuis da marca (`gradient-*`, `on-dark-*`).
- **Montserrat** (`font-display`) nos títulos, cartões e números dos indicadores, com o peso 800 adicionado aos arquivos locais; rótulos em caixa-alta na Montserrat 600 por uma regra de base em `.uppercase` (quem declara a própria fonte, como `font-mono`, continua com ela). O corpo segue em Inter.
- **Foco:** o anel global de `:focus-visible` já existia; com os tokens novos é o azul da marca (5,7:1 no branco) e o azul-claro sobre o navy.
- **Consistência:** a trilha da tela do DFD mostra o número do processo (com link para a capa) em vez do identificador interno; quatro raios fora da escala voltaram para ela.
- **Design system em dia:** `tokens/colors.css` e `typography.css` espelham o `@theme`; componentes de referência, kit, cards, bundle e standalone trocaram as cores antigas pelas da marca; `readme.md` descreve a paleta e a fonte novas.

## 95. Os avisos voltam para o neutro de ardósia

Vista no app, a §94 deixou todos os avisos amarelos — o aviso de retificação, a etiqueta "Alterado após a última geração", o "Em revisão" dos documentos, o placar do DFD, o aviso de senha provisória e o card "Coordenadores". Com fundo inteiro, o amarelo da marca chamava atenção demais para avisos de rotina, que aparecem em quase toda tela.

- **Atenção volta ao par da §64:** fundo #F1F5F9, borda #CBD5E1, texto #0D3B66 (10,45:1), forte #071A3D, chip #E2E8F0. O ícone de atenção (`warning`) passa a ser o azul da marca #1F5FD6, no lugar do royal antigo.
- **"Aguardando" continua amarelo** (`status-waiting-*`): é um selo pequeno, e o que a §94 resolveu ali — ele era igual a "Em Elaboração" — continua resolvido.
- **Ponto das seções "Em andamento"** no editor usava o token de "Aguardando" e ficou amarelo ao lado da etiqueta azul; passa a usar `status-progress-dot`, o azul de "Em Elaboração".
- **Design system:** `tokens/colors.css`, `readme.md`, a guideline de cores semânticas, os componentes de referência (DocPill, Tag, ValidationMsg, StatCard), o kit, o bundle e o standalone usam o mesmo par; os âmbares que sobravam do protótipo saíram junto.
- O resto da §94 (azuis, verde de sucesso, neutros, Montserrat) fica como está.


## 96. Texto informativo curto, ou nenhum

Aviso que só informa compete com o que pede ação. Levantamento de 29/10/2026 nos 61 avisos e nos textos de ajuda das telas: ficam os que pedem ação ou têm efeito legal (erros, pendências obrigatórias, justificativas com fundamento, fracionamento, senha que "aparece só agora"); os demais saem ou encolhem.

- **Saem:** a caixa "Seção Concluída" e o "Texto suficiente para fundamentar a seção." no editor (o ✓ da lista já diz que está concluída, e a frase aparecia com qualquer texto, sem verificar nada); "O número é gerado ao criar o processo."; as duas notas de que a busca de ATAs roda depois; a faixa "DFD anexado." (o campo já mostra o arquivo); "O DFD será analisado pela IA." e "A verificação é opcional." na tela do DFD; o rodapé de contagem do painel do admin, que repetia os cards.
- **Encolhem:** retificação ("Ao terminar, conclua em Revisão e Geração."), "Alterado desde a última geração.", banner do DFD, encerramento do processo, geração concluída, nova versão sem edição, errata sem diferença, preço preliminar sem pesquisa, demanda sem itens e limites de dispensa não cadastrados.
- **Ficam como estão, por decisão:** o cartão "Gerar com IA" indisponível (ADR-029) e o parecer simulado da ATA no painel de adesão — este último ainda não consulta o servidor e deve ser tratado à parte.

## 97. A prévia abre como o papel: nome por extenso, introdução e OBJETO

O arquivo gerado passa a abrir com o nome do documento por extenso e, nos documentos do planejamento (ETP, Mapa de Riscos, Cotação e TR), com **INTRODUÇÃO**, **PROCESSO:** e **OBJETO:** antes da primeira seção (ADR-059 do back-end). É o desenho que os órgãos usam nos seus ETPs.

- **A prévia da etapa final mostra a abertura** como o servidor a devolve (`opening` do documento): o título em maiúsculas, a introdução, o número do processo e o objeto com o rótulo em negrito. Nas minutas da AGU (Edital, Aviso, Contrato), só o título — elas já abrem com o preâmbulo e o objeto.
- **O objeto vem do Objeto da Demanda; sem ele, da descrição do processo.** Quando é a descrição que vai ao papel, a etapa final diz em uma linha, com o atalho "Preencher na capa". Orienta e deixa gerar: a descrição existe sempre, e o "OBJETO:" nunca sai em branco.
- **A versão guarda o objeto** ao ser concluída: editar a capa depois muda a próxima versão, não a já gerada. As versões concluídas antes continuam saindo como saíam.

## 98. O contexto da contratação monta o ETP com o que ele precisa tratar além do Art. 18

O ETP de uma locação de veículos com motorista saía igual ao de uma compra de canetas. A ADR-061 do back-end resolve com um catálogo curado de **contextos da contratação** (motorista, veículos, locação de imóvel, obra, TI, medicamentos, alimentação escolar, entre outros). É complemento, e a tela o trata assim:

- **Natureza e contextos na mesma forma.** A Natureza do Objeto deixou de ser lista suspensa: é escolha única em pílulas (`role="radio"`), com "Não informada" explícita, na capa e no Novo Processo. A dica diz o que ela é, que minuta da AGU usa e os tópicos que traz ao ETP. Mão de obra dedicada e obra saíram dos contextos, porque a natureza já diz isso e traz os tópicos delas.
- **A capa é feita de campos, em linhas que ocupam a largura toda.** Primeiro o que se lê (Status, Valor Estimado, Última Movimentação com data e hora), depois o que se escolhe em lista (Modalidade, Secretaria, Responsável), e por fim Fundamento da Dispensa (só na dispensa), Natureza, Contextos e Objeto da Demanda, um por linha. Status, modalidade, natureza e contextos aparecem em etiqueta. Cada linha é um `dl` próprio, para os pares rótulo e valor continuarem válidos para leitor de tela.
- **Valor, responsável e inciso da dispensa também se editam na capa.** O valor usa o campo de moeda (só dígitos, duas casas, em reais) e precisa ser maior que zero para salvar. O responsável é escolhido entre quem está logado e os colegas do órgão; o servidor confere que é servidor ativo com vínculo ativo, e a troca vai para a trilha. O inciso do Art. 75 saiu do aviso com botão próprio: o aviso agora aponta para "Editar Dados", e a antiga etiqueta "Dispensa sem limite de valor" virou o próprio valor do campo ("Outra hipótese do Art. 75, sem limite de valor").
- **Documentos do Processo sem buracos e com os obrigatórios à vista.** Um cartão por documento, cada um com metade da linha; o anexo vem logo depois do principal, numerado sob ele (4.1), e os cartões de uma linha têm a mesma altura. "1 de 2 obrigatórios" mora no cabeçalho do bloco, com a lista na dica e a legenda "* obrigatório nesta modalidade"; o título do cartão exigido leva o asterisco, como campo obrigatório de formulário, sem crescer o cartão.
- **A capa se edita num lugar só.** "Editar Dados" abre descrição, secretaria, modalidade (com a forma da dispensa e o impacto da troca), natureza, contextos e objeto da demanda; um "Salvar" grava tudo: o PATCH do processo e, se mudaram, os contextos. Saíram o lápis da modalidade com o painel próprio de troca e o lápis com Salvar próprio dos contextos. Responsável e Última Movimentação, que não se editam, saem de vista durante a edição.
- **Na capa, "Contextos da Contratação" é um campo**, como a natureza: etiquetas dos declarados, ou "Nenhum informado". Nada vem marcado nem sugerido: quem escolhe é o servidor. Em "Editar Dados" os contextos viram pílulas (`role="checkbox"`); o que cada um acrescenta fica na dica da pílula, e não em texto na tela. A mudança vai para a trilha.
- **No documento, os subtópicos entram sozinhos.** Marcar o contexto inclui os tópicos dele como subtópicos da seção de origem. Quem exclui um vê uma linha "1 subtópico do contexto da contratação foi removido", com **Escolher** e **Restaurar**; a linha some quando não há o que restaurar.
- **Subtópico é complemento.** O trilho o mostra recuado e menor, com o ✓ quando concluído; "Seção N de M" conta só as seções; o cabeçalho diz "Subtópico 3.7 de Requisitos da Contratação". O progresso conta seções e subtópicos ("12 de 15 seções e subtópicos concluídos"), porque o subtópico vai ao papel.
- **O número vem do servidor e segue a estrutura.** A seção acrescentada depois da 1 vira a 2 e as seguintes andam uma casa; o subtópico continua os itens do texto da mãe (depois do 3.6, o 3.7). O trilho, a prévia e o arquivo mostram o mesmo número. Na prévia, o título do subtópico sai um nível abaixo do da seção.
- **Acrescentar seção** fica recolhido atrás de um botão na etapa final, e a recusa do servidor aparece. As acrescentadas ficam agrupadas pela seção-mãe, com ações de ícone: renomear (o lápis abre o título no lugar; Enter salva, Esc cancela), subir, descer e excluir, que valem dentro do grupo. A estrutura muda também depois de concluído, como o texto. No trilho, a seção acrescentada leva o rótulo "Adicional" (antes "Sua").
- **"Gerar com IA" e a revisão com IA funcionam nas seções acrescentadas.** Antes o servidor respondia que a seção não existia.

## 99. A etapa final avisa num lugar só, junto do botão de gerar

A etapa final tinha três mensagens sobre o mesmo assunto, em lugares diferentes: "Seções obrigatórias pendentes" no topo, "Em branco e sem dispensa" perto do botão e a etiqueta "Seções opcionais em branco serão omitidas do documento" depois dele. Agora é um aviso só, azul, logo acima do botão, com até três linhas:

- **Para gerar, falta preencher:** as indispensáveis em branco. Só elas travam a geração, e o botão as anuncia ao leitor de tela.
- **Ficam fora do documento, em branco e sem dispensa:** as dispensáveis do catálogo. Não travam; se não se aplicam, dispensam-se com justificativa. A citação do Art. 18, § 2º só aparece no ETP, que é o documento de que ela trata.
- **Acrescentadas em branco, também ficam fora:** as seções e subtópicos que o servidor acrescentou. Antes elas caíam na linha de cima, que mandava dispensá-las, e o servidor recusa dispensar seção acrescentada: ela se preenche ou se exclui.

A regra mora em `pendenciasDaGeracao` (`lib/dominio/secoes.ts`), e vale igual para todos os documentos.

A dispensa também deixou de citar o Art. 18, § 2º fora do ETP: no quadro "Dispensar esta seção", na prévia e no papel (o servidor imprime, a prévia repete), a seção de Contrato, TR, Edital ou Aviso sai como "não se aplica a esta contratação", com o fundamento dela. No ETP, o texto é o de sempre.

## 100. A memória de cálculo sai em tabela, na prévia e no papel

Os ETP, TR e pesquisas de preços dos órgãos trazem a memória de cálculo em tabela, e a plataforma escrevia lista. As minutas da AGU já tinham tabelas, que saíam no papel com as barras. A ADR-062 do back-end define o formato e o desenho no PDF e no DOCX; aqui:

- **O formato é texto.** A tabela é um bloco de linhas com as células separadas por `|`, e a primeira linha é o cabeçalho. As regras moram em `lib/dominio/tabela.ts` (`partesDoTexto`, `tabelaEmTexto`) e são as mesmas do servidor. O campo de edição continua texto: quem corrige um valor corrige na linha.
- **A prévia desenha a tabela** (`TextoComTabelas`): cabeçalho destacado, número à direita, linha de total em negrito e rolagem lateral no celular. Vale também na errata e nos textos de outro modelo; o trecho recortado para inserir continua em texto.
- **Os painéis escrevem tabela:**
  - quantidades: Item, Secretaria, Quantidade, Unidade, com o total do item quando mais de uma secretaria o pediu;
  - valor: Item, Quantidade, Unidade, Preço unitário, Origem do preço e Valor total, com a linha de total;
  - Cotação: a série de preços (a coluna da validade só quando alguma proposta a tem), a análise crítica e o preço de referência. As notas entre colchetes vão em parágrafo depois da tabela, porque colchete dentro de célula some na leitura;
  - dotação: a coluna da ficha só quando algum crédito a tem, e o total quando há mais de um crédito;
  - a citação do PCA vem do servidor no mesmo formato.
- **O que a estimativa relê continua legível.** A frase "Adotou-se como método de apuração a ..." fica fora da tabela, e a origem do preço traz o método por extenso na célula, que `metodoCitado` lê e `memoriaEmDia` troca como antes.
- **O Aviso de Contratação Direta ganhou o painel de valor** em "Do Valor Estimado", como o ETP e o TR. O sigilo do orçamento continua possível, porque o texto é livre.

## 101. A tabela se edita em grade, leva o CATMAT/CATSER e é conferida depois da IA

Continuação do §100, com a ADR-063 do back-end:

- **Editor de tabela** (`TabelasDaSecao`). Embaixo do campo de texto de toda seção, inclusive os dos painéis, uma linha compacta com um "Editar tabela N" por tabela do texto e "Inserir tabela", sem rótulo. O editor abre ali mesmo, em grade: cabeçalho e linhas, acrescentar linha e coluna, tirar linha (enquanto sobra uma além do cabeçalho) e coluna (enquanto sobram duas). "Salvar tabela" devolve ao texto no formato de sempre; "Inserir no texto" põe a nova no fim (sem linha em branco, §102); excluir pede confirmação. O texto da seção só grava com o salvar da seção, como qualquer edição. As regras moram em `lib/dominio/tabela.ts` (`tabelasDoTexto`, `substituirTabela`, `inserirTabela`, `problemaDaTabela`).
- **CATMAT/CATSER no item do DFD.** Campo opcional no formulário de itens, só dígitos e até nove. Aparece sob o nome do item na lista, na consolidação e no painel de quantidades, e vira coluna nas memórias de quantidade e de valor quando algum item o tem. Códigos diferentes para o mesmo item entram nas incongruências da consolidação.
- **O que a IA devolve é conferido.** `avisoDasTabelas` compara as tabelas antes e depois: na revisão com IA, a sugestão que muda ou tira tabela vem com aviso; no "Gerar com IA", o aviso sai assim que a resposta chega. Não trava nada: a revisão pode corrigir um número de propósito, e quem decide é quem assina.

## 102. O texto da seção não tem linha em branco

Pedido de quem usa: os tópicos seguem um depois do outro, sem buraco, na tela e no papel.

- **No editor.** O rascunho abre sem as linhas em branco (`semLinhasEmBranco`, em `lib/dominio/tabela.ts`), e é assim que a seção grava. O texto que a plataforma escreve também vem sem elas: painéis, "Inserir tabela", texto da minuta, texto de outro modelo, "Gerar com IA" e a sugestão da revisão com IA. A digitação fica livre; a linha em branco que alguém deixar some ao gravar.
- **Entre duas tabelas a linha em branco fica.** É ela que separa uma tabela da outra; sem ela, as duas viravam uma.
- **Na prévia.** Cada linha é um parágrafo, com o mesmo respiro curto do PDF entre eles, e a linha em branco do texto antigo não abre espaço.
- **Não precisa regravar nada.** O texto já gravado com linhas em branco sai junto na prévia, no PDF e no DOCX (ADR-062 do back-end), e só a diferença de linha em branco não conta como alteração por gravar.
- **Editor de tabela** com todos os botões numa linha só.

## 103. O exercício da dotação se escolhe numa lista

- **Lista de anos, e não campo livre.** "Exercício" é um `Dropdown` com o ano atual (Brasília) já marcado, o anterior e os quatro seguintes, que são os do plano plurianual. O ano de uma dotação já gravada fora dessa faixa continua na lista, para a correção não trocar o ano sem pedido (`exerciciosDaDotacao`, em `lib/processos`).
- **De onde vinha o "2100".** O back-end aceita exercício de 2000 a 2100, uma peneira contra erro de digitação. Com o campo livre, "30906" chegava ao servidor, e o toast mostrava a mensagem padrão da validação, que não dizia o campo. Agora a lista não deixa digitar, e o servidor diz "O exercício precisa estar entre 2000 e 2100." para quem chamar a API direto.

## 104. O teto de IA da entidade aparece antes do clique, e o administrador o define na tela das entidades

- **A tela diz o motivo antes do clique (ADR-064 do back-end).** Com modelo de IA configurado e a entidade sem teto, o servidor respondia `402` só depois do clique, e o aviso era um toast que sumia. Agora o `CaminhosDaSecao` consulta o teto da entidade da sessão: sem teto, escreve "A IA não está liberada para esta entidade"; com o teto do mês consumido, "O teto de IA do mês acabou". Nos dois casos manda falar com o administrador da plataforma, desabilita o botão e liga o motivo por `aria-describedby`. Como o componente é um só e serve os dez painéis, nenhum painel precisou mudar.
- **Sem modelo, nada muda.** Se a instalação não tem IA, o motivo continua sendo a falta de modelo, e o teto nem é consultado.
- **Só o administrador define.** A coluna "Teto Mensal de IA" na tela de entidades (`/admin/entidades`) mostra o valor por mês e o gasto, e edita com o `MoneyInput` (desde o §163, na ficha da entidade, pelo Editar). Zero desliga a IA da entidade. O servidor recusa quem não é administrador, e a mensagem dele vai para o aviso.
- **Entidade sem teto não é traço.** O estado "Sem teto" diz que a IA fica indisponível até definir, porque a tela do administrador é o único lugar em que isso se resolve.
- **Os testes não leem mais o `.env`.** Em paralelo, o back fixou o provedor `none` no perfil de teste: quem tinha `AI_PROVIDER=gemini` no `.env` rodava a suíte com o provedor real ligado.

## 105. O rascunho da IA que ficou sem salvar volta ao reabrir a seção, e salvar ou descartar é o que o servidor registra

- **O rascunho já foi pago.** Recarregar a página perdia o texto que a IA acabara de escrever, e refazê-lo custava outra chamada. Agora o back (ADR-066) guarda cada rascunho como proposta pendente, e o editor, ao abrir uma seção, pergunta se há uma. Se há e o campo continua como foi gravado, o rascunho volta com o painel de fontes e um aviso: "O texto salvo só muda quando você salvar." Quem já digitou não tem o texto trocado por baixo.
- **Salvar é aceitar.** O `PUT` da seção leva o `aiProposalId` do rascunho de onde o texto veio, e o servidor registra se foi aceito como veio ou com edição. Não há botão de "Aceitar": o que a pessoa já faz, salvar, é a decisão. Se a proposta já não está pendente, o texto é salvo igual — a tela nunca trava por causa do registro.
- **Descartar é um botão.** O painel "Revise o Rascunho da IA" ganhou "Descartar rascunho": volta o texto salvo e registra a rejeição. Pede confirmação só quando há texto a perder.
- **Sair da seção não rejeita.** O aviso agora diz a verdade: o rascunho fica guardado e volta ao reabrir, mas as alterações feitas nele se perdem. Gerar de novo substitui a pendente sem perguntar ao servidor.
- **Após salvar, descartar ou gerar, o cache da pendência é limpo** (`useLimparPropostaPendente`), senão a resposta guardada restauraria por cima do texto que acabou de ser salvo.
- **A revisão de um texto que já está na seção** (§87) não muda: tem painel próprio e não vira proposta.

## 106. A IA do DFD melhora a redação da situação-problema, e a "verificação do DFD pela IA" saiu

- **O que saiu.** A etapa "Verificação do DFD pela IA" (a página `/processos/dfd`, o cartão no detalhe do processo e o interruptor no assistente de novo processo) mostrava, para qualquer arquivo, o mesmo parecer de protótipo: nota 74 e achados fixos. O resultado tinha a marca de dado sintético, mas a etapa inteira prometia uma análise que nenhum modelo fazia. Saíram com ela `analisarDFD`, `getParecerDFD`, `parecerDfd`, o `fases.verificacaoDFD` do processo e o mecanismo de dado sintético (`MarcaSintetica`, `DADOS_SINTETICOS` e o guarda-corpo nº 8): `parecerDfd` era o único campo que ele marcava, e um mecanismo sem campo é código sem uso.
- **O que entrou.** O botão **"Melhorar a redação"** abaixo da situação-problema, no cadastro do DFD e na edição dele (back, ADR-072). A IA reescreve o que a pessoa escreveu, sem acrescentar nem retirar fato; a tela mostra a sugestão e a pessoa escolhe "Usar sugestão" ou "Descartar". O campo só muda no clique dela, e o DFD só muda quando ela o salva. Se o servidor recusar a sugestão por não conseguir manter os fatos (`502`), a tela diz que o texto foi mantido.
- **O botão diz por que está desligado.** Sem modelo, sem teto, teto esgotado, campo vazio ou acima de 2000 caracteres: o motivo vem escrito e anunciado (`aria-describedby`), como no "Gerar com IA" da seção. O estado da IA que os dois usam virou `useEstadoDaIa`.
- **Só a situação-problema.** Descrição e especificação dos itens não têm o botão: são técnicas, e mexer nelas pode mudar o sentido.
- **Sugestão igual ao texto não é elogio.** Quando a IA devolve o mesmo texto, a tela diz que ela não sugeriu mudanças e que isso não quer dizer que o texto esteja bem escrito: o modelo pode só não ter conseguido melhorar (gírias e abreviações como "pq" e "ta" voltaram idênticas num teste). A mensagem antiga, "O texto já está bem escrito", afirmava uma qualidade que ninguém avaliou.

## 107. O texto da IA chega escrito, e não colado, com a marca trabalhando enquanto o pedido corre

Pedido de quem usa: a geração por IA precisa dar a sensação de algo acontecendo, e não só colar o texto de uma vez.

- **Exceção à regra de animação do DS, só na IA.** O DS pede animação funcional e sem entrada. Os três pontos de IA (Gerar com IA da seção e dos painéis, Revisão com IA e Melhorar a redação do DFD) ganham um gesto da marca; o resto da interface continua como estava. Com movimento reduzido no sistema, nada anima: a regra global de `prefers-reduced-motion` desliga as animações, e o texto entra de uma vez, como antes.
- **Enquanto a IA trabalha.** `IaTrabalhando` (`components/shared/ia-magica.tsx`) troca o antigo "aguarde": o símbolo `MarcaCarregando` se desenhando, a faixa tricolor e a etapa do pedido escrita nas cores da marca ("Lendo o processo e o DFD", "Redigindo a seção", "Conferindo fatos e normas"). O cartão "Gerar com IA" ganha a borda com as cores do símbolo correndo (`ia-aura`). O leitor de tela ouve um anúncio fixo, e não uma frase nova a cada dois segundos.
- **Quando a resposta chega.** `useRevelacaoDaIa` escreve o texto no campo palavra por palavra, entre 0,7 e 1,6 s conforme o tamanho, com um reflexo atravessando o campo (`data-ia-escrevendo`). A linha de tabela aparece inteira, para o editor de tabela não piscar (`trechoRevelado`, em `lib/dominio/revelacao.ts`). Na sugestão do DFD, `TextoRevelado` faz o mesmo só na exibição; "Usar sugestão" leva o texto inteiro. As sugestões da revisão surgem de um desfoque leve.
- **Ninguém grava texto pela metade.** O primeiro clique ou tecla em qualquer ponto do editor durante a escrita completa o texto antes da ação: salvar, trocar de seção ou inserir tabela pegam o texto inteiro, e a tecla não é digitada no meio dele. Outra entrada no campo (corretor, preenchimento automático) para a escrita e fica com o que entrou. Trocar de seção cancela a escrita. O "Gerar com IA" fica ocupado até a escrita terminar.
- **Nada muda no que é gravado.** O estado do editor, a proposta de IA (§105) e o aviso das tabelas (§101) são os mesmos; só o momento em que cada pedaço do texto aparece mudou.

## 108. A orientação à IA vai até 1000 caracteres

- **Eram 500.** Pedido de quem usa: não cabia o contexto real de uma seção. O contador da tela (`LIMITE_DA_ORIENTACAO`) e a curadoria do servidor (ADR-073 do back-end) passam a 1000, contados do mesmo jeito: sem as bordas e com os espaços juntados.
- **A trilha guarda a orientação inteira.** A justificativa de um evento da auditoria passou de 500 para 2000 caracteres (V069 do back-end), e o `AI_GUIDANCE_USED` registra os 1000 caracteres sem corte, com o documento e a seção na frente.

## 109. O limite de IA do plano esgotado abre um aviso, e não um toast

- **O que acontecia.** Com o teto do mês consumido no meio do uso, o servidor recusava com `402` (`AI_BUDGET_EXHAUSTED`) e a tela mostrava um toast que sumia em três segundos, a mensagem caía no campo da orientação, ou a revisão seguia pedindo seção por seção para ouvir a mesma recusa.
- **Um aviso só, para os três pontos de IA.** O `MutationCache` do cliente da aplicação (`Providers`) reconhece a recusa por limite (`ehLimiteDaIa`, em `lib/api/limite-da-ia.ts`) e abre `AvisoDeLimiteDaIa`: "Limite de IA Atingido", o limite do plano contratado, falar com a GovPro para contratar mais, com o botão "Falar com a GovPro" (e-mail com o assunto já escrito) e "Entendi". É modal de verdade: foco no contato, Tab preso, Esc fecha.
- **O botão não desliga.** Decisão de quem usa: com o teto esgotado, o "Gerar com IA" e o "Melhorar a redação" continuam clicáveis, cada clique volta com a recusa e reabre o aviso, e quando o limite é renovado ou ampliado o clique seguinte já gera, sem a tela precisar reler o teto. Por isso `useEstadoDaIa` deixou de ter o estado `teto-esgotado` (que desligava o botão desde a §104). "Sem teto definido" continua desligando com o motivo: ali quem resolve é o administrador da plataforma, e não um contrato novo.
- **Sem repetir.** O editor não mostra o toast nem marca a orientação; o "Melhorar a redação" não mostra a linha de erro; a revisão para na seção em que o limite acabou e diz isso no resumo. As outras recusas (geração em andamento, IA fora do ar, texto recusado) continuam com a mensagem própria.

## 110. A orientação à IA fica aberta, ao lado do botão "Gerar com IA"

- **O que mudou.** O campo era um `details` recolhido ("Orientar a IA (opcional)") acima do botão: quem não sabia que podia orientar a IA não abria. Agora ele aparece sempre que há IA, à direita do botão, com o rótulo "Orientação para a IA (opcional)".
- **Layout pela largura do cartão.** O cartão é um `@container`: a partir de 448 px, botão à esquerda (alinhado ao topo do campo) e campo à direita; abaixo disso, como no celular e nos painéis estreitos, o campo vem primeiro e o botão embaixo, na ordem de quem escreve a orientação e depois gera. O Tab segue a mesma ordem: campo, depois "Gerar com IA". O rascunho automático do painel fica embaixo do "Gerar com IA", na mesma coluna.
- **Compacto.** O aviso de dado pessoal e o contador dividem uma linha só embaixo do campo ("Vai só nesta seção. Não inclua dados pessoais." e "0/1000"). A recusa e os avisos da curadoria continuam embaixo do campo, na coluna dele.
- **Sem IA, sem campo.** Sem modelo ou sem teto definido, o campo não aparece, como antes; fora do editor (sem quem guarde a orientação), também não.

## 111. O cartão da IA fica só com o botão e o campo

Pedido de quem usa: os textos do cartão repetiam o que o botão já diz.

- **Sem título nem frase de fontes.** Saíram o título "Gerar com IA" e a frase "Rascunho com base no DFD e no processo. Revise antes de salvar.". As fontes ficam na dica do botão (`title`). O cartão só escreve algo quando a IA não pode responder (sem modelo, sem teto definido, verificando), e aí o motivo continua antes do clique, ligado ao botão por `aria-describedby` (guarda-corpo nº 7).
- **Sem o aviso de dado pessoal na tela.** A curadoria do servidor (ADR-057) recusa a orientação com dado pessoal e diz o motivo no próprio campo.
- **O campo começa na altura dos botões.** 32 px ao lado de um botão, 74 px ao lado de dois (com o rascunho automático), e cresce com o texto (`field-sizing: content`) até 240 px, quando passa a rolar.
- **Sem o aviso "Rascunho ainda não salvo".** A linha embaixo do campo da seção saiu: o painel "Revise o Rascunho da IA" e o toast da geração já dizem que o texto não foi salvo.

## 112. O que fica embaixo do texto da seção segue uma ordem só

Pedido de quem usa: tabelas, botões da IA, orientação e base do rascunho poluíam a tela, cada painel do seu jeito.

- **Duas faixas, sempre na mesma ordem.** Embaixo do campo: (1) as ferramentas do texto ("Editar tabela N", "Inserir tabela"), alinhadas à borda esquerda do campo; (2) o bloco da IA, um cartão só. O editor de tabela abre entre as duas, quando pedido. Entre o campo e o bloco, o espaço é o mesmo em todos os painéis.
- **O bloco da IA é simétrico.** Botões de mesma largura à esquerda, orientação à direita, com o contador na linha do rótulo: o campo começa e termina na altura dos botões. Embaixo, só aparece o que está acontecendo (a IA trabalhando) ou o que ficou para decidir (a base do rascunho).
- **"Preencher com dados do processo", o mesmo rótulo em toda seção.** Era "Refazer o rascunho", "Citar na seção", "Escrever a partir dos créditos"... e nada dizia que esse caminho não usa IA. A dica do botão diz "Sem IA:" e de onde vêm os dados. Com texto na seção, o clique pede confirmação antes de substituí-lo.
- **A base do rascunho virou rodapé.** O cartão "Revise o Rascunho da IA" saiu. No rodapé do bloco da IA fica uma linha neutra, "Base do rascunho: 3 dados de origem · 2 lacunas", com "Ver detalhes" (lacunas, fontes não integradas e dados de origem, com a nota de que é informativo) e "Descartar rascunho" na mesma linha. Some ao salvar, descartar ou gerar de novo.
- **O aviso do PCA cabe numa linha.** "1 item fora do PCA: justifique no texto (Art. 18, § 1º, II)." no lugar de título e parágrafo. Ele fica, porque o inciso II exige a justificativa da contratação não prevista. A linha "Sem item do plano a citar" só aparece quando não há esse aviso, para não dizer a mesma coisa duas vezes.

## 113. O bloco da IA é um compositor: o campo em cima e a barra de ações embaixo

A tentativa de pôr os botões numa coluna ao lado do campo (botão alinhado ao rótulo, segundo botão em duas linhas) não ficou proporcional: as alturas não batiam, e o desenho mudava com um ou dois botões.

- **O campo ocupa a largura toda**, com o rótulo e o contador na mesma linha, e começa com duas linhas (cresce com o texto até 240 px).
- **A barra de ações fica embaixo, alinhada às bordas do campo.** "Gerar com IA" à direita, como ação principal no fim da leitura; "Preencher com dados do processo" à esquerda, como caminho sem IA. Os dois têm a mesma altura, numa linha só, e o desenho é o mesmo com um botão ou com dois. No celular (abaixo de 480 px), os dois ocupam a largura toda, um embaixo do outro.
- **O Tab segue a ordem de uso**: campo, "Gerar com IA", e depois "Preencher com dados do processo". "Gerar com IA" vem primeiro no código e vai para a direita com `ml-auto`; o preenchimento vai para a esquerda com `order-first`.
- **Embaixo da barra**, só o que está acontecendo (a IA trabalhando) ou o que ficou para decidir (a base do rascunho, §112).

## 114. O que escreve na seção sem IA fica num lugar só, e o editor não usa mais popup do navegador

- **Um lugar só para escrever sem IA.** À esquerda da barra do bloco: um botão quando a seção tem uma origem, ou "Preencher com" e um menu quando tem mais de uma. As origens são os dados do processo (os painéis), o texto da minuta e o texto do modelo anterior (o editor, para qualquer seção, painéis inclusive). Saíram o botão "Usar o Texto da Minuta" acima do campo e o "Inserir nesta Seção" do cartão "Textos de Outro Modelo". A etapa final continua listando, só para leitura, o que não tem seção correspondente. O texto do modelo anterior é acrescentado ao fim, e o menu diz isso.
- **Ficou fora** o "Incluir/Atualizar a Memória": é correção ligada ao aviso de divergência da memória de cálculo, e só faz sentido ao lado dele.
- **Nenhuma escrita automática pergunta antes; todas podem ser desfeitas.** "Gerar com IA" e "Preencher" escrevem na hora, e o rodapé do bloco oferece "Desfazer" enquanto o texto continua como a escrita deixou. Desfazer devolve o texto de antes, salvo ou não. Desfazer um rascunho da IA é também rejeitá-lo (ADR-066). O rascunho restaurado ao reabrir a seção também começa com "Desfazer", que volta ao texto salvo.
- **Descartar confirma na própria linha.** Depois de editar o rascunho da IA, o rodapé troca "Desfazer" por "Descartar rascunho", que pergunta "Voltar ao texto salvo?" ali mesmo, com "Descartar" e "Manter".
- **Trocar de seção salva sozinho**, como já acontecia com o texto escrito à mão, agora também com o rascunho da IA, que é aceito ao salvar (ADR-066). Substitui o aviso da §105 de que as alterações no rascunho se perdiam ao sair.
- **Notas da AGU recolhidas na linha das ferramentas do texto**, à direita de "Inserir tabela", como "ⓘ Notas da AGU (N)". Abrem numa lista compacta, com rolagem a partir de 192 px, e valem também nas seções com painel.
- **A seção concluída mostra o bloco** como as demais: era o único lugar em que o texto da minuta ficava fora de alcance.
- **O `Button` do DS ganhou `ariaExpanded` e `ariaControls`**, para o botão que abre e fecha um trecho da tela.

## 115. O que a seção pede além do texto cabe numa linha de atenção

- **O que eram.** Cada pedido da seção tinha um cartão do seu jeito: as cláusulas da minuta fora do texto (aviso, lista aberta, campo grande e botão, acima do campo), a seção dispensada (título, parágrafo e dois botões), a memória de cálculo que diverge da estimativa e o item fora do PCA. Juntos, empurravam o texto da seção para baixo.
- **`LinhaDeAtencao`** (`components/shared`): o que falta, com o fundamento, numa linha só; as ações à direita; o detalhe abre e fecha na própria linha, com `aria-expanded`. Três tons nos tokens do DS: atenção (a ardósia dos avisos, §95), resolvido (verde) e neutro (registro).
- **Cláusulas da minuta fora do texto (Art. 19, § 2º):** "1 cláusula obrigatória da minuta fora do texto (Art. 19, § 2º, Lei 14.133/21)." com "Justificar", que abre a lista (com "1 de N obrigatórias") e o campo. Justificada, a linha fica verde: "Alteração da minuta justificada: 1 cláusula fora do texto." com "Ver".
- **Seção dispensada (Art. 18, § 2º):** "Seção dispensada: {justificativa}", numa linha (a justificativa inteira fica na dica), com "Editar" e "Desfazer dispensa". O convite "Dispensar esta seção" e o formulário continuam como estavam.
- **Memória de cálculo divergente e item fora do PCA:** a mesma linha, com a correção ("Incluir na Memória") à direita.
- **Falso positivo corrigido no back-end (ADR-075).** A cláusula "(Se for o caso)" numerada ("3.2.1. (Se for o caso) ...") não era reconhecida como opcional, e 89 das 157 seções com texto de minuta podiam pedir justificativa por engano. Com a correção, a linha só aparece quando falta cláusula obrigatória.
- **Ficaram como estavam:** os subtópicos removidos do contexto, que já eram uma linha com "Escolher" e "Restaurar", e o resumo "Minuta da AGU" da etapa final.

## 116. O PCA pode ser importado para os exercícios de 2025 a 2050

- **O que era.** A lista de exercícios da importação era o ano vigente e os três anteriores (em 2026: 2023 a 2026). O plano do ano seguinte, que o órgão prepara durante o exercício corrente, não tinha como entrar.
- **Agora** a faixa é fixa, de 2025 a 2050, em ordem crescente (`anosDoPca`, em `lib/dominio/anos-do-pca.ts`). O exercício vigente continua escolhido ao abrir a tela.
- **O servidor já aceitava** de 2021 a 2100 (`pca_plans_year_ck`, V019), então a mudança é só da tela. Os planos de anos anteriores a 2025 que já foram importados continuam na lista e podem ser baixados.

## 117. As cláusulas "(Se for o caso)" aparecem no editor, a IA sugere quais tirar, e quem tira é o servidor

- **O problema.** O TR, o Edital e o Contrato gerados saem com a minuta da AGU quase inteira: 118 cláusulas "(Se for o caso)" no TR, 20 no Edital e 27 no Contrato. Tirar a que não é o caso é o uso esperado da minuta e não pede justificativa (back, ADR-055 e ADR-075), mas a pessoa tinha de achá-las uma a uma, e a que sobra sem ser o caso vira cláusula errada em documento público.
- **O painel "Cláusulas Condicionais da Minuta".** Aparece na seção cujo texto tem a marcação e some nas outras (sem chamar o servidor). Lista cada cláusula com a numeração e o começo do texto, marca as alternativas separadas por "OU" ("escolha uma") e mostra que os subitens saem junto com a cláusula-mãe. A análise é sobre o **texto da tela**, e não sobre o gravado: a pessoa pode ter editado sem salvar. Ela espera uma pausa de digitação antes de pedir a análise, e as ações ficam desabilitadas, com o motivo escrito, até a lista voltar a ser do texto que está na tela.
- **A IA só sugere.** O botão "Sugerir com IA" devolve, por cláusula, "Provavelmente Não Se Aplica", "Provavelmente Se Aplica" ou "Sem Sugestão", e o motivo das que sugere tirar. Na dúvida a IA diz "Sem Sugestão", e isso não é "se aplica". "Marcar as Sugeridas" só **marca** as caixas: nada sai sem o clique em "Tirar". Sem modelo, sem teto ou com o teto esgotado, o botão vem desabilitado com o motivo antes do clique (`useEstadoDaIa`, como o "Gerar com IA"), e tirar à mão continua possível: a IA é facilitadora, nunca bloqueadora.
- **Tirar não grava.** O texto sem as cláusulas escolhidas volta para o editor (sem linhas em branco, §102) e só é gravado quando a pessoa salva a seção. Aparece "Desfazer" enquanto o texto na tela for o que saiu da remoção. O servidor recusa a remoção se o texto mudou depois da análise, e a tela analisa de novo.
- **Sem bloqueio e sem justificativa.** Nada trava: a pessoa pode salvar com ou sem as cláusulas, e tirar a condicional não pede a justificativa do Art. 19, § 2º, Lei 14.133/21 (essa continua para a cláusula **obrigatória** que sumiu, ADR 88).
- **Camadas.** As regras puras (reconhecer a marcação, contar o que sai com os subitens, rótulos dos vereditos) ficam em `lib/documentos/clausulas-condicionais.ts`; os três endpoints (`analysis`, `suggestions`, `removal`), tipados pelo contrato gerado e com o veredito traduzido à mão, em `lib/api/authoring-client.ts`; o componente só usa os hooks. O estado da seleção guarda o texto a que pertence, em vez de zerar num efeito: os identificadores valem só para o texto analisado.

## 118. A revisão da ATA pela IA não é simulada: enquanto o servidor não a faz, a tela diz isso

- **O que era.** No painel de adesão a ATA, "Enviar para revisão pela IA" esperava 2,2 s e mostrava um parecer fixo: "ATA Válida", com órgão gerenciador e vigência inventados e "nenhuma irregularidade identificada". Nada era enviado ao servidor, que também não tem endpoint de revisão de ATA.
- **Por que sai.** É um parecer jurídico que ninguém emitiu, sobre um documento que ninguém leu, e pode levar à adesão a uma ata sem conferência. A regra de produto é orientar e alertar, não afirmar o que não foi verificado.
- **Agora.** O botão e o parecer saem. Com a ATA anexada, a tela avisa que a revisão pela IA ainda não está disponível e manda conferir vigência, órgão gerenciador e compatibilidade no documento (Art. 86 da Lei 14.133/21). O aviso de "Confirmar configuração" também deixa de dizer que a ATA foi registrada no processo, porque não é gravada.
- **Depois.** A revisão real (o servidor lê a ATA, a IA confere objeto e limites legais com validador contra invenção) será ligada a esta tela quando o endpoint existir, em decisão própria.

## 119. A revisão da ATA pela IA lê o documento de verdade e mostra o trecho que sustenta cada ponto

- **O que muda.** Com a ATA anexada na adesão, o botão **"Revisar a ATA com IA"** manda o arquivo (PDF ou DOCX) ao servidor (`POST /procurement-processes/{id}/ata-review`, ADR-080 do back-end). A tela mostra o que a IA leu: a compatibilidade do objeto com o do processo (compatível, parcial, incompatível ou indeterminada), o órgão gerenciador e o objeto, como a ATA os escreve, e os pontos a conferir, **cada um com o trecho da própria ATA**.
- **A IA não emite parecer.** A tela nunca diz que a ATA é válida ou regular, e avisa que é leitura de apoio: a validade e os limites da adesão (Art. 86 da Lei 14.133/21) são de quem decide aderir. Isto substitui o parecer fixo que a ADR 118 retirou.
- **A vigência vem da data.** O servidor lê a data que a ATA declara e compara com hoje: vigente, vencida ou, sem data legível, "confira no documento". A vencida aparece em destaque (aviso de perigo).
- **Nada é gravado.** A leitura vale para o arquivo que está na tela: remover ou trocar o arquivo a descarta (estado que guarda o arquivo a que pertence, sem efeito para limpar). O servidor também não guarda a ATA.
- **Estados.** O botão diz por que está desligado (sem modelo, sem teto), mostra "Lendo a ATA..." enquanto espera, e o erro do servidor (ATA sem texto, formato recusado) aparece junto do botão. O limite do plano abre o aviso próprio (ADR 109) e não repete a linha de erro. ATA muito longa avisa que só o começo foi lido.
- **Ordem de deploy.** O endpoint só existe no back-end novo (V076): mesclar depois do back estar no ar.

## 120. Tiram-se as promessas da ATA que a plataforma não cumpre: buscar ATAs e configurar a adesão no assistente

- **O que era.** Três coisas prometiam o que não existia. (1) "Delegar ao modelo a busca de ATAs válidas" e "Anexar ATA e buscar outras opções", nos dois lugares em que a ATA aparece: não havia busca nenhuma, e a escolha era descartada. (2) No assistente de novo processo, o interruptor "Adesão de ATA" pedia motivo, modo e arquivo, dizia que "a plataforma analisará a ATA enviada" e, ao criar, **não enviava nada disso** ao servidor. (3) No painel da ATA, "Confirmar configuração da ATA" só mostrava um aviso de que nada era gravado.
- **Por que a busca não entra.** Um modelo de linguagem não consulta o PNCP: ele escreveria ATAs plausíveis, com órgão, número e vigência inventados, e a pessoa poderia aderir a uma ata que não existe. É o mesmo risco do parecer falso (ADR 118), em outra forma. A busca real exigiria uma fonte oficial consultada pelo servidor, o que é decisão própria do back-end.
- **Agora.** O painel da ATA (Levantamento de Mercado, Art. 18, § 1º, V) fica só com o que funciona: **Anexar ATA** e **Revisar a ATA com IA** (ADR 119), e diz que a ATA vem do PNCP ou do órgão gerenciador e que a escolha é de quem decide. Sem os três modos e sem o botão de confirmar. No assistente, o bloco de adesão sai: o processo se abre como os demais, e a ATA é anexada e lida no painel, onde existe processo para a leitura se apoiar. Os tipos `ModoATA` e `ConfigATA` saem junto.

## 121. A landing tem entrada animada, e só ela

O design system diz "sem animações de entrada", e continua valendo para o aplicativo. A landing é uma página de apresentação, lida uma vez por quem ainda não usa o produto, e ali uma entrada discreta ajuda a ler. A exceção é estreita:

- **Só na rota `/landing-page`.** As telas do aplicativo não ganham nenhum efeito novo.
- **Só estes efeitos:** entrada escalonada no hero (opacidade, blur de 4px e deslocamento de 12px, 300ms, `cubic-bezier(0.2, 0, 0, 1)`, 100ms entre elementos) e a mesma revelação, uma vez, ao rolar. O menu móvel abre em 250ms e fecha em 150ms.
- **Só `transform`, `opacity` e `filter`.** Nunca `transition: all`, nunca loop, nunca parallax.
- **Sem JavaScript o conteúdo aparece.** O estado escondido só é aplicado depois que o componente monta no navegador, e só em elementos abaixo da dobra.
- **Movimento reduzido:** nenhum elemento é escondido, e a regra global de `globals.css` já zera as durações.
- Keyframes e curva vivem no `@theme` (`--animate-landing-*`, `--ease-landing`), como `--animate-marca-varredura`.

## 122. A landing tem escala tipográfica e contêiner próprios

A escala do aplicativo tem corpo de 13px e tamanhos fixos em px: serve a uma interface densa e é pequena demais para uma página de leitura. A landing ganha tokens próprios no `@theme`, em vez de valores soltos nas classes:

- `--text-landing-h1` e `--text-landing-h2` fluidos com `clamp()`, `--text-landing-lead` (18px) e `--text-landing-body` (16px), cada um com `line-height` e, nos títulos, `letter-spacing` negativo.
- `--container-landing` (70rem), porque o aplicativo não tem teto de largura e uma página de leitura precisa dele.
- Os tokens do aplicativo não mudam, e o aplicativo não usa os da landing.

## 123. A landing vive em `app/landing-page/`, sem sessão e sem fetch

A rota `/landing-page` fica fora de `(app)` e de `(auth)`, portanto não herda a barra lateral nem a guarda de sessão. É um componente de servidor que exporta `metadata` próprio; é estática, sem chamada à API, sem hook de dados. Os componentes ficam em `components/landing/`, e a copy em `lib/landing/conteudo.ts`. A ordem dos documentos é lida de `lib/documentos/catalogo.ts`, a fonte única. A ação principal é um `mailto:` para `contato@govpro.com.br`; não há formulário nem backend novo. A rota `/` não muda.

## 124. A landing abre com a sede da GovPro em paralaxe

A primeira coisa que a landing mostra passa a ser a instituição: a sede da GovPro, com a marca na fachada e um jardim à frente, em camadas que se movem em profundidades diferentes. O slogan "Inteligência para Gestão Pública" vira o `h1` da página, e o título do GeraDocs desce para `h2` no hero logo abaixo. Esta decisão abre duas exceções no §121, que proibia parallax e loop, e só dentro da abertura (`components/landing/abertura.tsx`):

- **Paralaxe de rolagem.** A seção tem 270svh e um palco preso no topo. Rolar aproxima a câmera da sede: cada camada cresce conforme a profundidade, o título sobe e some, a cena escurece e entra o manifesto, que fica até a seção terminar. É `transform` e `opacity`, nada mais, aplicado direto no elemento a cada quadro (`requestAnimationFrame`), sem estado do React.
- **Paralaxe de ponteiro.** Com mouse (`pointer: fine`), as camadas se deslocam até 38px, a mais próxima mais. No toque não há nada.
- **Dois loops lentos:** as nuvens derivam 2,5% para cada lado em 38s, e a seta de rolar pinga. Nada mais repete.
- **Sem biblioteca nova.** O protótipo usou GSAP; aqui o mesmo comportamento sai de uma função pura (`lib/landing/paralaxe.ts`, coberta por teste) e de um efeito de 60 linhas. Uma dependência para mover cinco camadas não se paga.

**Movimento reduzido:** nenhuma camada se move e o ponteiro é ignorado. A rolagem ainda escurece a cena e mostra o manifesto, porque isso é opacidade, não deslocamento. A regra global de `globals.css` zera a entrada e os dois loops.

**Sem JavaScript:** a cena, o título e a frase aparecem parados, a seção tem a altura da tela e o manifesto vem no fluxo, logo abaixo. O palco de 270svh só existe depois que o componente monta (`data-movimento="ativo"`).

**As imagens** são cinco camadas transparentes em WebP (`public/landing/abertura/`), em dois enquadramentos: largo (2400x1350) e alto (1080x1920, para tela com proporção até 4:5, escolhido por `<picture>`). São importadas, não referenciadas por caminho, para que o `basePath` do GitHub Pages entre na URL. Foram renderizadas de uma cena 3D procedural; trocar por imagens fotográficas é só substituir os arquivos, desde que as cinco camadas saiam da mesma câmera.

O cabeçalho fica transparente enquanto a página está no topo, sobre o céu da abertura, e volta ao navy assim que a página rola.

## 125. A landing passa a ser a página da GovPro, com o GeraDocs em foco

A landing deixa de ser a página de um produto com a empresa no rodapé e passa a ser a página da empresa: a GovPro se apresenta (manifesto, quem somos, propósito, valores, método, compromissos) e o GeraDocs ocupa o centro, como a primeira solução do portfólio. A rota continua `/landing-page`, estática e sem sessão (§123), e a abertura em paralaxe (§124) continua sendo a primeira tela.

- **Portfólio por dados.** As soluções vivem em `PRODUTOS`, em `lib/landing/conteudo.ts`. A seção Soluções, o menu e o rodapé leem dessa lista: uma solução nova é uma entrada nova, sem componente novo. Com uma solução só, ela ocupa o cartão largo e o espaço ao lado diz que o portfólio cresce com o mesmo método, sem anunciar produto que não existe.
- **Nada inventado.** Sem número de clientes, logos, depoimentos ou ano de fundação. Os números da página são do produto (documentos, modalidades, minutas, seções, tópicos) e a produtividade aparece como estimativa da GovPro. Missão, visão e valores vêm da apresentação institucional.
- **Os documentos são desenhados, não fotografados.** A vitrine mostra os sete documentos como folhas em HTML, cada uma com o miolo do seu tipo (série de preços, incisos do Art. 18, matriz de riscos, alíneas, anexos, cláusulas, aviso) e com a identificação do documento gerado: marca d'água, tarja na margem e carimbo com QR Code. Título, fundamento e cor vêm de `lib/documentos/catalogo.ts`.
- **Poucos cliques, mostrado.** Uma janela do aplicativo desenhada em HTML percorre cinco etapas (abrir o processo, trazer a demanda, gerar com IA, revisar e gerar o arquivo). O seletor de modalidade lê `regraDe` e mostra o que é obrigatório, recomendado e opcional, sem regra copiada para a página.

**Movimento.** Esta decisão estende as exceções do §124 a três seções, sempre em `transform` e `opacity`, aplicadas por `requestAnimationFrame` a partir de funções puras em `lib/landing/rolagem.ts`:

- **Palco preso na demonstração e na vitrine**, só em tela larga (`lg`) e sem movimento reduzido. A rolagem avança as etapas da demonstração e desliza as folhas da vitrine na horizontal. Abaixo de `lg`, a demonstração é um seletor de etapas por clique e a vitrine é uma faixa com rolagem horizontal própria, com encaixe.
- **Manifesto palavra por palavra** em Quem Somos: cada palavra acende conforme a rolagem. Com movimento reduzido, o texto aparece inteiro.
- **Contadores** dos números do GeraDocs sobem uma vez ao entrar na tela.

Sem JavaScript, ou com movimento reduzido, nada fica escondido: a demonstração mostra a última etapa e a lista das cinco, a vitrine é a faixa com rolagem, e os contadores mostram o valor final. Continua sem biblioteca de animação.

## 126. A página da GovPro é a raiz do site; o painel vai para `/painel`

Quem acessa govpro.com.br chega à página da GovPro (§125), e não ao login. A página sai de `app/landing-page/` para `app/page.tsx`, fora de `(app)` e de `(auth)`, ainda sem sessão e sem fetch (§123). O painel do aplicativo, que ocupava a raiz, passa a `/painel` (`app/(app)/painel/`). A rota vive numa constante só, `ROTA_PAINEL` em `lib/auth/acesso.ts`: o login, a guarda de sessão (RBAC), o menu lateral, o título do cabeçalho e a página não encontrada leem dela. A rota `/landing-page` deixa de existir. Esta decisão substitui o "a rota `/` não muda" do §123.

Todas as seções têm o mesmo respiro vertical (`py-16`, `lg:py-28`), inclusive as que prendem o palco: nelas o respiro fica fora de um trilho interno, e o palco preso começa logo abaixo do cabeçalho (`top-16`, altura da janela menos o cabeçalho). A ordem da página passa a ser Quem Somos, O Desafio e então Soluções.

As âncoras do cabeçalho param a seção logo abaixo dele: só o `scroll-padding-top` de 4rem (a altura do cabeçalho) conta, e as seções não têm margem de rolagem própria. Quem abre a página já com uma âncora é levado à seção de novo depois que os palcos de rolagem crescem (`AncoraAoAbrir`).

**As imagens são telas reais do aplicativo.** A seção do GeraDocs, a demonstração em poucos cliques e a seção da IA mostram capturas da tela inteira do aplicativo (menu, cabeçalho e conteúdo), com dados ilustrativos, em `public/landing/telas/`. Quem as gera é `e2e/capturas-landing.spec.ts` (`CAPTURAS_LANDING=1`), seguido de `node scripts/capturas-para-webp.mjs`. O mesmo gerador mede, em cada tela da demonstração, onde fica o botão que a etapa clica e grava em `lib/landing/alvos-das-telas.json`: o cursor anda até ali, aperta e marca o clique. Quando o aplicativo mudar, basta gerar de novo.

O pedido de demonstração continua sendo um `mailto:` (§123), agora com o corpo pronto: nome, setor, cargo, instituição pública, telefone e o que a entidade quer ver, para quem escreve só preencher.

## 127. Os mascotes GovPri e GovBô entram na página da GovPro

A GovPro passa a ter dois personagens de identidade: a **GovPri**, Assistente de Relações, a cara humana nos pontos de contato com o cliente, e o **GovBô**, Agente Técnico, um robô de estimação que representa a automação e a IA. As folhas de personagem foram aprovadas em 24/11/2026; o sistema usa as versões 2D.

- **Desenhados e animados em código.** Os dois são SVG gerados em `components/mascotes/`, sem imagem nem biblioteca de animação: cada um é uma classe imperativa (`GovPri`, `GovBo`) com um laço de `requestAnimationFrame` que escreve `transform` e `opacity` direto nos elementos, e um componente React do mesmo nome só cria, repassa as ordens e destrói. O laço pausa quando o mascote sai da tela (`IntersectionObserver`), e o movimento encolhe com `prefers-reduced-motion`.
- **Uma API para os dois.** `expressar(id)` e `agir(id, { repetir, manter })`, com os ids em `components/mascotes/catalogo.ts`; cada personagem ignora o que não sabe fazer. A GovPri tem 12 expressões, 8 ações e fala por fonemas (`falando`); o GovBô tem 15 expressões e 9 ações, inclusive `clicar`. O olhar dos dois segue o cursor.
- **Cores por token.** A paleta das folhas vive em `--color-mascote-*`, num bloco `@theme static` de `app/globals.css`: os tokens só aparecem dentro dos SVG, como `var(--color-...)`, e sem `static` o Tailwind não emitiria as variáveis. O que já existe na marca (azuis, verde, amarelo) é reaproveitado, e o símbolo completo no peito ganhou as duas faces de sombra da seta (`marca-amarelo-sombra`, `marca-verde-sombra`).
- **Onde aparecem.** Na abertura, os dois estão no gramado, dentro da camada da frente, e andam com a paralaxe: a GovPri de corpo inteiro acenando, o GovBô pulando do outro lado. Em Poucos Cliques, o GovBô substitui o cursor e voa com a rolagem: no começo do trecho de cada etapa ele faz um arco do botão anterior até o da tela atual, a posição sai do progresso a cada quadro (`vooDoCursor`, em `lib/landing/rolagem.ts`), e ao chegar ele mergulha para clicar; no documento gerado, comemora. Rolar para trás desfaz o voo sem clicar. Sem o palco preso, ele anda por transição a cada etapa, como o cursor fazia. Na IA Responsável, o GovBô pensa junto do título; nas Perguntas Frequentes, ele aparece em dúvida; em Compromissos, a GovPri fica de pé atrás da última coluna de cartões, que escondem a cintura; no Contato, a GovPri acena e o GovBô pula nos cantos. Fora da abertura e da demonstração, os mascotes só aparecem em tela larga.

A escala da abertura é de primeiro plano. Com a câmera da cena (vista aérea a 13,5 m de altura), uma pessoa de 1,65 m no gramado visível ocuparia uns 4% da altura da tela e ficaria ilegível. A GovPri ocupa 26% (16% no celular), com a cabeça na linha do térreo da sede, menor que as árvores e as palmeiras; o GovBô tem uns 40% da altura dela.

Os mascotes são decorativos (`aria-hidden`): o texto de cada seção continua dizendo tudo. Sem JavaScript, eles não aparecem e nada da página se perde.

> Revisto pelo §134: os mascotes saíram da página da GovPro. Continuam nas ações com IA (§129) e no onboarding (§130).

## 128. O QR do carimbo abre a página da GovPro em govpro.com.br, e o prefixo da publicação vem do Pages

O carimbo de todo documento gerado traz um QR para `https://govpro.com.br/?documento={código}` (ADR-058 do back-end). O domínio ainda não aponta para lugar nenhum, então o QR dos documentos já gerados não abre nada. A decisão é fazer o domínio abrir a página da GovPro (§125, §126), e não trocar o endereço no back-end: assim os documentos já impressos passam a funcionar, o arquivo gerado não muda e a reprodutibilidade (ADR-020 do back-end) fica intacta.

- **O prefixo vem do Pages.** O build lê `steps.pages.outputs.base_path` do `configure-pages`: `/geradocs-frontend` enquanto o site é servido em `alexandre-cardozo.github.io`, e vazio quando o domínio próprio está configurado. Ativar o domínio não pede mudança de código, só publicar de novo. Uma trava para o deploy se o host for `github.io` e o prefixo vier vazio.
- **O código no endereço é inofensivo.** A página abre normalmente com `?documento=`. A consulta pública do código, quando o back-end a oferecer, entra aqui sem reimprimir nada.
- **Saídas para o site.** A página não encontrada oferece o início (a página da GovPro) e o painel, e o endosso "GeraDocs é uma solução GovPro" do login leva ao site.
- **Ativação:** o passo a passo (DNS, domínio no Pages, HTTPS, nova publicação e as variáveis do back-end) está em `docs/dominio-proprio.md`.


## 129. O GovBô acompanha cada ação com IA

Toda ação que chama o modelo de IA traz o GovBô (§127): **Gerar com IA** na seção, **Revisar com IA** o documento (o lote inteiro é uma ação só), **Sugerir com IA** as cláusulas condicionais, **Revisar a ATA com IA** e **Melhorar a redação** da situação-problema. As demais ações, inclusive tirar cláusulas, continuam só com o carregamento padrão.

- **A sequência.** Começou o pedido, o Bô entra voando em arco de uma borda sorteada e para ao lado do botão apertado (do lado com espaço; sem botão, no canto de baixo à direita), flutuando com o balão de pensamento. A resposta chegou, ele faz uma ação e uma expressão sorteadas (pular, girar, acenar, comemorar ou inclinar; alegre, animado, rindo, piscando, confiante, apaixonado ou sorridente) e, no pico, solta confetes nas cores da marca. Só então a resposta é entregue e escrita no campo, e o Bô vai embora por outra borda. Com erro, a mensagem aparece na hora, sem esperar a animação, e o Bô sai triste, sem confetes.
- **O tempo.** Com resposta imediata, a sequência dura uns 4 segundos: entrada (0,7 s), pensando (1 s), comemoração (1,6 s) e saída (0,65 s). Com resposta demorada, o Bô fica pensando o tempo que for, e a comemoração começa assim que a resposta chega. Com movimento reduzido, ele aparece e some no lugar, sem voo nem confetes, e o atraso total cai para pouco mais de 1 segundo.
- **Quem sincroniza.** `acompanharIa`, em `lib/api/acompanhar-ia.ts`, envolve a chamada ao modelo nos hooks de `lib/api/hooks.ts` e avisa o palco de cada momento; os tempos vêm do palco. Sem palco registrado (testes, telas fora do aplicativo), a chamada passa direto, sem atraso. Uma ação dentro de outra não chama o Bô de novo.
- **Leve.** O palco (`components/mascotes/palco-da-ia.tsx`, montado no layout do aplicativo) não desenha nada fora de uma ação: a camada, o Bô e o laço de quadros nascem quando a ação começa e somem no fim do voo de saída. Os confetes são um `<canvas>` que só existe durante a explosão (cerca de 2 s), com menos partículas em máquina de poucos núcleos ou tela estreita.

O carregamento de cada tela continua (o texto do botão e o indicador da IA trabalhando, §107): é ele que o leitor de tela anuncia. O Bô e os confetes são decorativos (`aria-hidden`) e não recebem clique.

## 130. O onboarding da GovPri substitui o e-mail de demonstração

Quem quer conhecer o GeraDocs responde a perguntas rápidas com a GovPri (§127), em `/onboarding`, no formato de assistente conversacional: a Pri no alto, com um balão escrito aos poucos, e as perguntas num cartão branco com voltar e o progresso em quatro fases (Seu órgão, Seu papel, Sua rotina, Contato). Os botões de demonstração e de contato da página da GovPro levam para lá, cada um com a sua origem (`?origem=cabecalho`, `geradocs`, `contato`, `contato-demonstracao`); a mesma rota serve ao Instagram (`?origem=instagram`). O `mailto:` de demonstração pronto (§126) sai; o e-mail de contato continua visível no Contato e no rodapé.

- **As perguntas** são as que a equipe comercial precisa para identificar e priorizar o lead: tipo de órgão (prefeitura, câmara, autarquia, consórcio, governo do estado, outro, ou fora do setor público), UF e município (da lista do IBGE, que leva o código do município; sem ela, o nome digitado), papel nas contratações (quem decide), tamanho da equipe, contratações por ano, unidades que pedem compras (a abrangência se virar cliente), como os documentos são feitos hoje, o que mais pesa e quando quer começar. Por último, nome, e-mail, telefone, nome do órgão, setor e o consentimento. Os campos chegam em branco: os exemplos ficam só no placeholder (o do órgão tem exemplo para todo tipo e segue a cidade ou o estado, como "Ex.: Prefeitura Municipal de Colatina", "Ex.: SAAE de Colatina" ou "Ex.: Casa Civil do Espírito Santo", curto o bastante para caber no campo do celular).
- **Formato.** Escolha única avança sozinha; como os documentos são feitos hoje (Word e modelos próprios, processos anteriores, modelos da AGU ou do Tribunal de Contas, outro sistema, consultoria, IA genérica, sem padrão) e as dores aceitam várias e avançam pelo botão, que na rotina só libera com uma marcada. Depois do papel, uma tela mostra o que o GeraDocs entrega a quem tem aquele papel, com os textos da seção Perfis e os números do GeraDocs (§125): nada inventado. No fim, "Entendi que você" resume as respostas em até seis linhas, que acendem uma a cada 0,9 s; a tela fica mais 2,5 s depois da última, para dar tempo de ler (cerca de 8 s com o resumo completo), mesmo com o servidor respondendo na hora. A tela final diz os próximos passos.
- **A faixa da Pri tem altura fixa** (184px no celular, 208px a partir de `sm`), para não pular de uma pergunta para outra conforme o número de linhas da fala. Em telas abaixo de 360px a Pri fica menor, para o balão caber.
- **Envio.** O lead vai para `POST /api/v1/public/leads` (ADR-082 do back-end), que guarda, classifica (potencial Alto, Médio, Baixo ou Parceiro) e avisa a GovPro por e-mail. Se o envio falhar, as respostas ficam na tela, com Tentar de Novo e um e-mail já escrito com tudo, para `EMAIL_DOS_LEADS`. Um campo-armadilha escondido barra robôs. No fim, o botão Falar no WhatsApp abre a conversa com a mensagem pronta (nome e órgão), para `WHATSAPP_GOVPRO`; vazio, o botão não aparece. Por enquanto, os dois são provisórios, para os testes: a caixa `govpro.admin@gmail.com` e um número pessoal, até a GovPro ter os próprios.
- **Voz e acessibilidade.** A Pri pode falar em voz alta pela voz do próprio navegador (o botão de alto-falante só aparece quando ela existe), com a boca acompanhando. O leitor de tela ouve a frase inteira, não letra por letra; a cada etapa o foco vai à pergunta, e com erro no contato, ao primeiro campo a corrigir. A pílula LGPD explica o uso dos dados. Com movimento reduzido, o balão aparece de uma vez.

## 131. Quem sai por um botão da página da GovPro e volta pelo navegador cai na mesma seção

Quem clicava num botão da página (o onboarding, §130, ou "Acessar") e voltava pelo navegador caía em outra seção. O navegador devolve a rolagem antes de os palcos de rolagem crescerem (a abertura passa a 270svh só depois de montar, §126), e quando a página monta do zero na volta (o onboarding recarregado, ou a cópia da página já descartada da memória do Next) a mesma rolagem aponta para outro lugar.

- **A marca é a seção, não a rolagem.** Ao sair por um link para outra rota do site, `RetornoASecao` guarda o bloco de `main` que estava no alto da janela e quanto dele já tinha passado. Na volta, com a altura final, o mesmo bloco vai ao mesmo lugar, cresça o que crescer acima dele. A lógica fica em `lib/landing/retorno.ts`.
- **Guardada no `history.state` da entrada da página**, ao lado do que o Next guarda. Só o voltar (ou o avançar) reencontra essa entrada; quem entra de novo pelo logotipo ou por um link cria outra entrada e começa do alto. Âncoras e `mailto:` não marcam nada. Na volta, a seção de origem prevalece sobre a âncora do endereço (`AncoraAoAbrir`).
- **Reaplicada por timers**, nos primeiros 1,6 s, enquanto a página acomoda, e não por quadro de pintura: logo depois do voltar o navegador pode segurar a pintura, e o `requestAnimationFrame` não chega. Se a pessoa mexe na rolagem (roda, toque, tecla), a volta para de insistir.

## 132. O "Gerar com IA" avisa antes quando a seção passa do que a IA lê

- **O que era.** O back-end recebe da tela até 20.000 caracteres de texto da seção (`GenerateSectionRequest.draft`). No TR e no Edital de serviços, o "Preencher com o texto da minuta" põe a minuta da AGU inteira na seção, e algumas passam muito disso: "Critérios de Medição e Pagamento" tem 36 mil caracteres. O clique em "Gerar com IA" voltava `400 Existem campos inválidos`, em um segundo, sem dizer o que estava errado (homologação, 23/11/2026, TR seções 6, 7 e 9).
- **Agora.** Com o texto acima de 20.000 caracteres (`LIMITE_DO_TEXTO_PARA_A_IA`), o botão fica desabilitado e o motivo vem escrito antes do clique, ligado ao botão por `aria-describedby`: "A IA lê seções de até 20.000 caracteres, e esta tem 36.298. Edite o texto à mão ou tire as alternativas da minuta que não se aplicam." A escrita à mão e o "Preencher" seguem livres, e o botão volta assim que o texto cabe.
- **Por que não subir o limite do back-end.** O modelo devolve no máximo 8.192 tokens (uns 30 mil caracteres) em até 25 segundos: uma seção de 36 mil voltaria cortada (`MAX_TOKENS`) ou estouraria o tempo. Dividir a seção em partes para a IA é decisão maior, que fica para quando houver uso real que peça.

## 133. O cartão do documento não afirma "0%" enquanto as seções carregam

- **O que era.** O cartão de cada documento no painel do processo calculava o progresso das seções e, enquanto elas não chegavam, mostrava "0%" e "Elaborar …". Na homologação, com o Render frio, documentos já completos ficaram até 15 segundos assim (24/11/2026): a pessoa via o trabalho como perdido ou clicava em "Elaborar" achando que precisava começar.
- **Agora.** Enquanto as seções do documento carregam, o cartão mostra "Carregando..." (`role="status"`) no lugar da porcentagem, e o botão diz "Abrir …", que leva ao mesmo editor sem afirmar o estado. Documento finalizado não depende das seções e continua "Finalizado" desde o início.

## 134. A página da GovPro fica sem os mascotes

Os sócios decidiram dar à página da GovPro um tom mais formal e sério, e a GovPri e o GovBô saem dela. A decisão vale só para a página: o GovBô continua nas ações com IA (§129) e a GovPri no onboarding (§130), para onde os botões de demonstração e contato ainda levam.

- **Abertura, IA Responsável, Perguntas Frequentes, Compromissos e Contato** voltam ao desenho de antes do §127, sem personagem.
- **Em Poucos Cliques, o cursor volta no lugar do GovBô.** A seta anda até o botão de cada tela, aperta e o clique fica marcado com o anel. O voo com a rolagem do §127 fica: com o palco preso, a seta faz o arco do botão anterior até o da etapa (`vooDoCursor`) e clica ao chegar; sem o palco, anda por transição a cada etapa. Não há mais comemoração no documento gerado.

## 135. A abertura passa a ser uma foto realista da sede, ainda em paralaxe

> As camadas e o movimento mudaram no §136; os enquadramentos e o céu extra do largo continuam valendo.

A equipe achou a cena desenhada da abertura (§124) informal demais para o tom que a GovPro quer passar, o mesmo motivo do §134. A abertura passa a usar fotos realistas da sede, geradas pela equipe, e a paralaxe continua.

- **Uma foto vira três camadas.** Para cada enquadramento há duas fotos da mesma cena: uma com galhos de árvore em primeiro plano e outra sem eles. `scripts/abertura-realista.mjs` acha o horizonte da foto limpa (coluna por coluna, onde o azul do céu acaba) e separa o **céu** (com o lugar da sede preenchido de céu, para ela poder se mover sobre ele) da **sede** (prédio, árvores e jardim). Os **galhos** saem da diferença entre as duas fotos onde a limpa mostra céu: a foto limpa é o fundo conhecido, e a cor do galho é recuperada sem o halo azul. As originais ficam fora do repositório; o script diz como gerar de novo.
- **Três enquadramentos da mesma cena**: alto (9:16) para celular em pé, até a proporção 2:3; médio (3:4) para tablet em pé e telas quase quadradas, até 6:5; largo (16:9) para o resto. Na foto larga a sede começava a 36% da altura e cobria a frase do título; o script acrescenta 56 px de céu no alto e corta o mesmo tanto da calçada, e a copa que encosta na borda ganha o próprio alto espelhado.
- **Ordem das camadas**: céu, galhos, título, sede. Os galhos só ocupam o céu, então ficar atrás do título não aparece na cena e o título é lido inteiro.
- **Movimento mais contido.** A foto perde nitidez se ampliada, então a sede cresce 12% ao rolar (a cena desenhada crescia 16%); os galhos crescem 60% e sobem até sair do quadro, que é o que dá a sensação de passar sob a árvore. A entrada também é mais curta: o céu acende, a sede assenta 3% e os galhos descem do alto. As nuvens desenhadas e a deriva delas saem.

As fotos têm de 941 a 1.670 px de largura, e em telas grandes o navegador as amplia. Fotos maiores (2.400 px ou mais no largo) entram sem mudar código: basta trocar as originais e rodar o script.

## 136. A foto da abertura é fatiada por profundidade, sem os galhos do alto

Na revisão da abertura realista (§135), a equipe pediu duas coisas: tirar a árvore do canto superior direito e levar a paralaxe a outros elementos da cena, fatiando a foto como na abertura da Wish Labs, em que fundo, castelo, nuvens e morros são recortes da mesma imagem, cada um numa velocidade.

- **Só a foto sem galhos.** Os galhos do alto saem, e com eles a foto com galhos deixa de ser usada.
- **Cinco fatias, do fundo para a frente**: **céu**; **sede** (prédio, palmeiras, bandeiras); **jardim** (da linha da praça para baixo: gramado, canteiros e caminho); a **árvore da esquerda** e a **da direita**. O título fica entre o céu e a sede, como antes: ao rolar, o prédio sobe por cima dele. No médio e no alto só há árvore à esquerda; a camada da direita vem vazia.
- **Recorte feito por medidas escritas à mão.** `scripts/abertura-realista.mjs` guarda, para cada enquadramento:
  - a linha da praça, abaixo do pé das palmeiras e dos mastros, para nada ser cortado ao meio;
  - o eixo da fachada e a largura de um módulo das alas;
  - dois pontos do telhado de cada ala;
  - os retângulos das copas, da área a refazer e do que não serve de modelo.

  Acima do telhado, tudo o que não é céu nem nuvem é árvore. Na frente da fachada, só o que tem cor de folha. O poste de luz e as cercas vivas do chão ficam fora.
- **O que fica atrás das árvores.** Atrás das copas, o telhado segue a reta medida, em vez de ser adivinhado entre as folhas. A ala é refeita inteira, do telhado ao pé das colunas, a partir de uma única fonte por lado, para não deixar emenda entre andares:
  - onde os vizinhos estão livres, ela repete o módulo vizinho;
  - onde bandeiras e palmeiras tapam os vizinhos, ela vem do lado oposto, espelhado;
  - a linha copiada acompanha a perspectiva entre o telhado e o chão;
  - 16 px de transição a unem à ala real.

  O céu atrás das copas é preenchido só com azul puro. Assim a borda clara das folhas e a do telhado não viram halo quando as camadas andam.
- **Movimento como numa maquete**:
  - o céu cresce 3% e fica;
  - a sede cresce 6% e sobe 3%;
  - o jardim cresce 14% e sobe 8%;
  - as árvores crescem 20% a partir do próprio pé, na borda da tela e na linha do chão de cada enquadramento (85%, 70% e 67% da altura). O tronco fica preso ao chão e a copa avança sobre a cena, cobrindo mais do que revela.

  O jardim sobe mais do que cresce para a borda dele nunca descer abaixo do pé da sede, e um teste confere isso em toda a rolagem. O mouse desloca o céu em 3 px, a sede em 8 px, e o jardim e as árvores juntos em 14 px, porque as árvores estão plantadas nele. Na entrada, a cena se monta de trás para a frente.

O recorte depende das medidas de cada foto: se as fotos forem trocadas, as medidas do script precisam ser revistas.

## 137. A aba mostra a GovPro nas páginas públicas e o GeraDocs do login para dentro

A página da GovPro aparecia com o ícone do GeraDocs na aba do navegador. O ícone passa a dizer em que lugar a pessoa está:
- **GovPro:** no site da empresa, no onboarding e nas demais páginas públicas, como a de página não encontrada.
- **GeraDocs:** do login para dentro (login, redefinição de senha e todo o sistema).

- **Onde mora cada ícone.** Os arquivos saem de `app/` (`icon.png`, `apple-icon.png`, `favicon.ico`). Ali o Next os aplica ao site inteiro e eles vencem a configuração. Agora ficam em `public/icones/govpro/` e `public/icones/geradocs/`, e quem escolhe é a metadata:
  - o layout raiz declara a GovPro;
  - os layouts do login, `app/(auth)`, e do sistema, `app/(app)`, trocam pelo GeraDocs. O Next substitui o campo `icons` inteiro no segmento mais interno.

  `iconesDaAba` (`lib/marca/icones-da-aba.ts`) monta os endereços com o prefixo da publicação, que o Next não aplica à metadata. O `public/favicon.ico` é o da GovPro, para quem pede o endereço padrão.
- **Os ícones da GovPro** saem do símbolo oficial do design system (`design_system/assets/govpro-mark.svg`) por `scripts/icones-govpro.mjs`, nas mesmas medidas dos do GeraDocs:
  - 512 px em fundo transparente;
  - `.ico` de 16, 32 e 48 px;
  - 180 px no selo azul-marinho para o iPhone, que não aceita transparência.
- **A troca acontece sem recarregar.** Do "Entrar" da página da GovPro para o login, a navegação é interna, e o ícone da aba muda junto. Ele segue no GeraDocs dentro do sistema e no login, ao sair. O e2e da marca confere o caminho inteiro, também sob o prefixo do GitHub Pages.
- **Uma marca só na aba, mesmo com clique antes da hidratação.** O CI pegou o caso: numa máquina lenta, o clique em "Entrar" chega antes de a página hidratar, o React o repete como navegação interna, e os ícones da GovPro que vieram do servidor (ainda não eram do React) ficavam na aba ao lado dos do GeraDocs. `IconeDaAba` (`components/shared/icone-da-aba.tsx`), no layout raiz, observa o `<head>` e tira os ícones de outra marca que não a do último inserido (`iconesDeOutraMarca`). O e2e reproduz o caso com a CPU seis vezes mais lenta.

## 138. Sem forma de cálculo declarada, o "Preencher" não declara a média

- **O que era.** O painel da Cotação (Metodologia e Preço de Referência) e o do ETP (Estimativa do Valor) usavam a média quando o processo não tinha forma de cálculo (`estimativa?.metodo ?? "media"`). O "Preencher" da Cotação escrevia "Adotou-se como método de apuração a média dos preços obtidos", e o do ETP, "média dos preços obtidos de N preço(s)". A estimativa do processo relê essas frases (`metodoCitado`) como a escolha antiga e as gravava como forma de cálculo — o servidor nunca tinha escolhido. Na homologação (26/11/2026), a Cotação 4 dizia "a forma de cálculo ainda não foi declarada" e a 5 e o ETP diziam "média".
- **Agora.** Sem forma declarada, o texto da Cotação traz o preço de cada item pelas três formas do Art. 6º da IN SEGES/ME nº 65/2021 (média, mediana, menor preço) e a lacuna "[Declarar a forma de cálculo da estimativa…]"; o do ETP chama o preço de "referência provisória: média simples…, forma de cálculo não declarada", com a mesma lacuna. Nenhum dos dois tem a frase que a estimativa relê. A tela continua mostrando a conta pela média, só como referência.

> Revisto pelo §166: sem forma declarada, a tela não mostra mais a conta pela média, e o ETP fica na estimativa preliminar do DFD, sem a "referência provisória".

## 139. Informar o item do PCA espera a verificação recarregar

- **O que era.** Depois de "Registrar item informado", o formulário fechava antes de a verificação do PCA voltar do servidor. Nesse intervalo o item seguinte ainda aparecia como "Não encontrado no plano", e o mesmo item podia ser informado de novo: três registros com 200, dois efetivos (homologação, 26/11/2026).
- **Agora.** A mutação só termina quando a verificação recarregou (`onSuccess` devolve a invalidação). Até lá o botão fica em "Registrando...".

## 140. O aviso de encerramento chama de "ainda não gerados" os opcionais

- **O que era.** "Opcionais sem elaborar" listava também documento 100% preenchido que só faltava gerar.
- **Agora.** "Opcionais ainda não gerados", que é o que a lista confere.

## 141. A revisão com IA pula a seção maior que o limite e diz por quê

- **O que era.** A revisão da etapa final mandava ao servidor toda seção escrita. A que passava de 20.000 caracteres, o limite do campo `draft` (§132), voltava `400 Existem campos inválidos.`, e a tela listava a seção em "Não foi possível revisar" com essa mensagem. No exploratório em produção (02/12/2026), a seção 9 do TR de serviços da AGU, escrita pela própria IA com 20.259 caracteres, caiu nesse caso.
- **Agora.** A seção acima do limite fica de fora antes do pedido, como no "Gerar com IA" da seção (§132). As outras seguem, e a tela diz quais não foram revisadas, com o tamanho de cada uma e a saída: revisar à mão ou tirar as alternativas da minuta que não se aplicam.

## 142. Os dados da GovPro saem do provisório

- **O que era.** O WhatsApp do onboarding era um número de testes, o rodapé trazia o endereço de Colatina e a página não identificava a empresa.
- **Agora.** Número, razão social, CNPJ e endereço da sede em Vitória ficam em `lib/landing/conteudo.ts`. O rodapé mostra o telefone (abre o WhatsApp), o endereço e, ao lado do copyright, razão social e CNPJ. A seção Contato traz o telefone ao lado do e-mail. O aviso da LGPD do onboarding nomeia a controladora dos dados. Login e sistema não exibiam dado da empresa e seguem como estão.

## 143. Os leads vão para o contato da GovPro

- **O que era.** O plano B do onboarding (o e-mail pronto quando o envio automático falha) ia para a caixa de testes `govpro.admin@gmail.com`.
- **Agora.** Vai para `contato@govpro.com.br`, o mesmo do site e o novo padrão do aviso automático no back-end (ADR-082).

## 144. A IA recebe seções de até 30.000 caracteres

- **O que era.** O limite do texto enviado à IA era 20.000 caracteres (§132), o mesmo do campo `draft` no back-end. A seção 9 do TR de serviços, gerada pela própria IA a partir da minuta da AGU de 20.645 caracteres, saiu com 20.324 no reteste em produção (03/12/2026) e ficava de fora da revisão (§141).
- **Agora.** O limite sobe para 30.000, junto com o do back-end (ADR-088), que passou a pedir até 12.288 tokens de saída ao Gemini para a revisão do maior texto aceito não sair cortada. A regra da §141 continua para o que passar de 30.000, como a minuta inteira da seção 7 do TR de serviços (36.298).

## 145. A IA recebe seções de até 40.000 caracteres

- **O que era.** O limite era 30.000 (§144). No exploratório em produção de 05/12/2026, a seção obrigatória "Critérios de Medição e Pagamento" do TR de serviços tinha 36.298 caracteres só de minuta. O "Gerar com IA" ficava desabilitado e a revisão a deixava de fora.
- **Agora.** O limite sobe para 40.000, junto com o do back-end (ADR-090). Lá a saída do Gemini sobe para 16.384 tokens e o tempo da chamada para 50 s. A regra da §141 continua para o que passar de 40.000.
- **Ordem de deploy.** Primeiro o back-end. Com o front novo e o back antigo, uma seção entre 30 e 40 mil voltaria `400`.

## 146. O texto da Cotação cita a Lei 14.133, e não a IN SEGES 65/2021

- **O que era.** Os textos que os painéis da Cotação inserem no documento citavam a IN SEGES/ME nº 65/2021: "detalhados pela IN" nas fontes, o "Art. 3º da IN" na série, o "Art. 6º da IN" na abertura da análise crítica e na frase do método, e o "Art. 5º, § 1º" e o "Art. 6º, §§ 3º e 5º" nos colchetes. O fundamento da seção 4 no catálogo era "Art. 6º, IN SEGES 65/2021". A IN é norma da Administração federal, e o município só a aplica se a tiver adotado (art. 187 da Lei 14.133/21). O processo não diz se adotou, e o servidor municipal assinava um fundamento que pode não valer para o ente. No exploratório em produção de 05/12/2026, a IA ainda repetia a IN como fundamento do ETP (ADR-091 do back-end).
- **Agora.** O que vai para o documento cita o Art. 23 da Lei 14.133/21, que vale para todos os entes. A abertura da análise crítica é a mesma frase do servidor: "Procedeu-se à análise crítica dos preços obtidos, na forma do Art. 23 da Lei nº 14.133/2021:". Os colchetes remetem ao regulamento de pesquisa de preços do órgão. O fundamento da seção 4 passa a "Art. 23, Lei 14.133/21", e a dica da seção 2 pede o parâmetro do Art. 23, § 1º, de cada fonte, como no catálogo do back-end. As dicas dos painéis, que orientam quem redige e não vão para o documento, continuam citando a IN como referência.
- **Ordem de deploy.** Indiferente. O painel e o back-end montam cada um a sua abertura (o back-end só com o editor vazio). Enquanto só um dos dois tiver subido, a frase antiga ainda pode aparecer numa Cotação nova.

## 147. Sessão que expira leva ao login, com aviso

- **O que era.** A sessão durava 14 dias e se renovava a cada uso, então quem entrasse de vez em quando nunca mais digitava a senha. Quando a sessão caía com a tela aberta, nada levava a pessoa ao login: a sessão em cache ficava (`staleTime: Infinity`), e cada ação falhava com erro solto.
- **Agora.** O back-end limita a sessão a 10h desde o login e 2h sem uso (ADR-092). No `auth-client`, a renovação recusada numa aba que tinha sessão chama os ouvintes de `aoExpirarSessao`. A primeira carga sem sessão e o "Sair" não contam como expiração, e servidor fora do ar também não. A `GuardaSessao` apaga da memória os dados da pessoa, marca a sessão como vazia e leva ao login, que mostra "Sua sessão expirou. Entre novamente para continuar." (`sessaoTerminouPorPrazo`). Um novo login apaga o aviso.
- **Depois de atualizar a página (17/12/2026, achado 23 da auditoria).** A marca de que a aba tinha sessão ficava só em memória e sumia ao atualizar: a sessão revogada antes disso levava ao login sem o aviso. A marca agora fica também no `sessionStorage` da aba (`geradocs:sessao-na-aba`): o login e a renovação a põem, o "Sair" e a expiração a tiram. A renovação recusada numa aba com a marca é expiração, mesmo depois de atualizar. Quem só abriu o sistema nunca a tem, e a aba fechada a perde. Com o armazenamento bloqueado, vale só a marca em memória, como antes.
- **Ordem de deploy.** Indiferente. Sem o back-end novo, a sessão só cai pelos 14 dias, e o aviso aparece do mesmo jeito.

## 148. Achados de tela do teste da IA em produção (10/12/2026)

- **O que era.** Três falhas de tela no teste da IA em produção:
  - O aviso de referência federal do rascunho (ADR-079 e ADR-091 do back-end) entrava na lista recolhida "fontes não integradas", com o rótulo errado, e ninguém o via.
  - Ao salvar uma seção, o `useAtualizarSecao` não esperava a releitura das seções. Por isso, a "Revisão com IA" começada logo depois do salvamento partia da lista antiga e pulava a última seção.
  - A seção que ficou vazia, porque a geração dela falhou, sumia da conta da revisão, que dizia "2 com sugestão · 16 sem alteração" sem mencioná-la.
- **Agora.** As três falhas foram corrigidas assim:
  - O aviso de referência federal aparece aberto, num `InfoBanner` de alerta logo abaixo da seção. A separação fica em `lib/documentos/avisos-do-rascunho.ts`, pelo começo fixo do texto do aviso do servidor.
  - O salvamento só termina com as seções já relidas.
  - A contagem da revisão diz quantas seções não foram revisadas e quantas estão sem texto, e um alerta lista as seções sem texto.
- **Ordem de deploy.** Indiferente: nada depende do back-end novo. Se o servidor mudar o começo do aviso federal, o aviso volta para a lista das fontes, sem quebrar a tela.

## 149. A tela diz quando a IA devolveu o texto sem mudança, e por que recusou (15/12/2026)

No reteste de tela em produção de 15/12/2026, sete em cada dez "Gerar com IA" sobre texto já escrito voltaram iguais, e a tela dizia "Rascunho gerado" (achado C-67). Agora, quando o texto volta igual, sem contar linhas em branco, o aviso é "A IA não encontrou o que mudar: o texto da seção ficou como estava." (`avisoDaGeracao`, em `lib/documentos/avisos-do-rascunho.ts`). A recusa do rascunho pela plataforma (502 `AI_GENERATED_DRAFT_REJECTED`) já chegava à tela pela mensagem do servidor; com o ADR-108 do back-end, essa mensagem diz o tipo do problema e que o texto da seção não mudou (C-66), sem mudança no front.

## 150. O que foi digitado e não salvo sobrevive à atualização da página (17/12/2026)

- **O que era.** Atualizar a página no meio de um formulário ou do editor de seção apagava o que a pessoa tinha digitado e ainda não tinha salvo, sem aviso. Valia para o app inteiro (achado 10 da auditoria do plano de processos externos).
- **Agora.**
  - Cada formulário com texto livre guarda, a cada mudança, o que foi digitado e não salvo no `sessionStorage` da aba (`useRascunhoLocal`, em `lib/navegador/rascunho-local.ts`). Ao voltar à página, ou ao reabrir o formulário, o texto volta, com o aviso "Recuperamos o que você digitou aqui e não salvou" e o botão para descartá-lo.
  - O rascunho guarda também o valor salvo de que partiu. Se o salvo mudou depois (outra aba, outra pessoa), o texto volta do mesmo jeito, e o aviso pede para conferir antes de salvar.
  - Salvar, cancelar ou voltar o campo ao valor salvo apaga o rascunho.
  - Enquanto houver texto por salvar num formulário aberto, fechar ou atualizar a aba pede confirmação do navegador (`beforeunload`).
  - Sair da conta apaga os rascunhos da aba. Entrar com outra pessoa na mesma aba também; entrar de novo com a mesma pessoa, depois de a sessão expirar, os mantém.
- **Por que `sessionStorage`, e não `localStorage`.** O texto de um documento público não fica no computador depois de fechada a aba, o que importa no computador compartilhado de uma prefeitura. O `sessionStorage` sobrevive à atualização, à volta do login e à reabertura da aba fechada pelo navegador. Fechar a aba de propósito é o caso que o aviso de saída cobre.
- **O que não muda.** Arquivo escolhido para envio não é guardado: o navegador não deixa recolocá-lo no campo. A IA continua com a proposta guardada no servidor (ADR-066 do back-end), que a tela recupera como antes.
- **Regras de cada formulário.**
  - O CPF nunca vai para a aba: no retificado fora, na etapa final, na ficha do secretário e no cadastro de servidor ele volta vazio, e o resto volta.
  - O formulário que abre por um botão e tinha rascunho reabre sozinho ao carregar a página: documentos, manifestações, itens, dotações, DFDs, normas, modelos e os cadastros da configuração e da administração.
  - Recusado pelo servidor, o rascunho fica na aba; só o sucesso o apaga.
  - O assistente de abertura volta no primeiro passo, com o que foi digitado.
  - A chave da etapa final leva a versão do documento: o rascunho de uma versão não aparece na seguinte.
  - A hora sugerida da coleta de preços não conta como digitada.
  - A grade de tabela aberta é guardada por seção; trocar de seção a fecha.
  - O documento de fora guarda autor, data e peça; o arquivo, não, e a tela diz que ele precisa ser escolhido de novo.
  - A unidade fora da lista recuperada volta com o campo livre à mostra, como a fonte de preço já fazia.
- **O que fica de fora, e por quê.**
  - Senhas (login, redefinição e troca): nunca são guardadas.
  - Buscas e filtros de listagem: refazê-los é um clique e não é trabalho perdido.
  - A fonte de preço digitada da estimativa: grava sozinha 0,8 s depois de a pessoa parar de digitar, ao sair do campo e ao sair da seção; fechar a aba antes disso pede confirmação (§153).
  - O recorte de páginas do PDF: a faixa só vale sobre o arquivo, que não é guardado.
  - O questionário público da GovPri (onboarding): página sem conta, em que sair e trocar de pessoa não apagariam nada; as respostas são o contato de um visitante, e o aviso de dados promete que ficam só com a GovPro. São cliques que se refazem em um minuto.
  - Os campos dos painéis do editor de seção (orientação da IA, dotação, nova versão) já entram no rascunho do editor.

## 151. A coleta de preço é conferida antes de gravar, e o painel da Cotação não cita norma federal (18/12/2026)

- **O que era.** No teste em produção de 18/12/2026 (Cotação do processo de teste PROC-2026-000011, na organização de demonstração), a tela aceitou:
  - preço de R$ 987.654.321,00;
  - coleta datada de 01/06/2027;
  - CNPJ com dígito errado.
  O painel ainda citava a IN SEGES/ME nº 65/2021, que é federal, para o município ("Art. 6º, § 5º", "Art. 5º, § 1º"). O Banco de Preços em Saúde aparecia como se fosse do PNCP, e o campo do item ficava desabilitado e vazio enquanto os itens carregavam.
- **Agora.**
  - **Conferência antes de gravar** (`lib/dominio/coleta-de-preco.ts`), com o motivo ao lado do botão "Registrar Preço":
    - preço até R$ 999.999.999,99;
    - coleta que não está no futuro, com 10 minutos de folga;
    - CNPJ ou CPF com dígitos certos, inclusive o CNPJ alfanumérico;
    - validade da proposta que não é anterior à coleta.
    São as mesmas regras do servidor (ADR-137 do back-end).
  - **Aviso de coleta antiga:** a coleta com mais de um ano ganha a etiqueta "Coletado há mais de um ano". É aviso, não bloqueio.
  - **Avisos do painel:** citam o Art. 23 da Lei 14.133/21 ou só pedem a justificativa, sem a IN.
  - **Rótulo do BPS:** passa a ser "Banco de Preços em Saúde (BPS), do Ministério da Saúde". O rótulo antigo, já gravado em coletas, continua reconhecido como a mesma fonte (`canonica`).
  - **Carregamento:** o campo do item diz "Carregando os itens do processo..." enquanto carrega.
- **O que fica para depois.** A busca de preços no Compras.gov e no PNCP e a data da compra de origem são da ADR-138 do back-end.

## 152. Data, lista, caixa de marcar e arquivo com os controles da plataforma (19/12/2026)

- **O que era.** Dez campos de data usavam o `<input type="date">` nativo, que o Chrome, o Safari e o Windows desenham cada um do seu jeito, em inglês em alguns sistemas. Duas listas usavam o `<select>` nativo, dezenove caixas de marcar eram as do sistema, e seis telas montavam à mão o campo de arquivo escondido atrás de um botão.
- **Agora.**
  - **`DateInput` / `DateTimeInput`** (`components/ui/calendario.tsx`): campo dd/mm/aaaa com máscara e o calendário da plataforma (dias, meses e anos, todo pelo teclado, Hoje e Limpar). O valor continua o ISO que o servidor grava. Texto pela metade não vira `""`: fica o texto, e a tela diz "Data incompleta" ou "Esta data não existe" (`lib/calendario.ts`), em vez de gravar sem data.
  - **`Dropdown`** no lugar do `<select>`, com o teclado da lista do sistema (setas, Home, End, busca pelas primeiras letras, Esc, Tab). O `Select` saiu do kit.
  - **`Checkbox`**: a caixa nativa fica por baixo, invisível, e a desenhada é a da plataforma.
  - **`FileButton`** para o botão que abre a janela de arquivos, e **`FileUpload`** aceitando arquivo solto. O kit entrega todo arquivo: a recusa de formato é da tela, com a mensagem dela, e do servidor. O brasão, que passou a aceitar arquivo solto, recusa o que não é PNG nem JPEG antes da subida.
  - **Lint** (`eslint.config.mjs`): fora de `components/ui`, `<select>` e `<input>` de data, hora, caixa de marcar, opção e arquivo dão erro.
- **Limites.** `min` e `max` do campo de data só travam o calendário; o intervalo do que foi digitado segue com os validadores das telas e com o servidor. Cada tela confere o texto antes de enviar: o registro do DFD não conferia e gravava sem a data prevista; a homologação achou, e ele passou a travar com o motivo, com teste.
- **Município do onboarding (21/12/2026).** O campo de busca do município é uma caixa de sugestões (`combobox`) e por isso continua com o `<input>` próprio, mas tinha ficado com a altura e o recuo do `<select>` antigo, diferente do Estado ao lado. Passou a usar a mesma classe dos controles do kit (`controleBase`, exportada pelo barril).

## 153. A fonte de preço digitada não se perde, e todo campo de texto tem nome (20/12/2026)

- **O que era.**
  - A fonte de preço digitada à mão (Estimativa do Processo, no ETP, no TR e na Cotação) só gravava 0,8 s depois de a pessoa parar de digitar. Trocar de seção, recarregar ou fechar a aba nesse intervalo perdia o texto, sem aviso.
  - Se a resposta de uma gravação chegasse enquanto a pessoa ainda digitava, ela trocava o texto mais novo pelo gravado.
  - Trocar a forma de cálculo logo depois de digitar a fonte podia mandar ao servidor a fonte antiga, e a última resposta vencia.
  - Com uma fonte digitada já gravada, apagar o texto todo para escrever outra fechava o campo: a lista voltava a "Selecione a fonte..." e era preciso escolher "Outra (informar)" de novo. A homologação achou.
  - O campo do texto da seção no editor e nos painéis de dotação e de cotação, o cabeçalho e o rodapé do timbre, os motivos de revogar e de excluir norma e a busca de servidores não tinham nome para o leitor de tela: só o exemplo de dentro, que some ao digitar. A busca passava `aria-label`, que o `Input` do kit não lê.
- **Agora.**
  - A fonte digitada grava também ao sair do campo e quando o painel sai da tela. Enquanto não chega ao processo, fechar ou atualizar a aba pede confirmação (`useSegurarSaida`, no mesmo aviso dos rascunhos da §150). Recusada, a tela avisa, o texto fica e a saída continua segura.
  - O campo só acompanha o processo se a pessoa não mexeu nele desde a última vez: a resposta de uma gravação anterior não apaga o que veio depois, nem o espaço do fim antes da palavra seguinte. A primeira versão comparava o texto aparado e perdia esse espaço; a homologação achou.
  - Aberto, o campo da fonte digitada fica aberto até a pessoa escolher uma fonte da lista (aqui e na coleta de preços). Vazio não grava: a fonte anterior fica no processo até chegar a nova.
  - As gravações da estimativa vão uma de cada vez, na ordem (`scope` da mutação), e cada uma parte do que a anterior gravou. A mudança diz só o que muda: campo ausente fica como está, e a forma de cálculo `null` volta à média (padrão).
  - Os campos ganharam o nome da seção ou do que pedem (`ariaLabel`), com testes que procuram cada um pelo nome.

> Revisto pelo §166: nenhuma forma de cálculo é assumida, e "Média (padrão)" saiu da lista.


## 154. A incorporação aceita todos os documentos, com todas as versões (20/12/2026)

- **O que era.**
  - O primeiro passo pedia "a modalidade", sem dizer qual: o processo que mudou de modalidade no caminho não tinha onde dizer isso.
  - Só os documentos da modalidade escolhida podiam ser anexados, um arquivo por tipo. As retificações do TR, os documentos da modalidade anterior e os vários DFDs ficavam de fora.
  - Os dados do processo vinham antes dos documentos, e o DFD era um arquivo só.
  - Um arquivo recusado levava ao processo com um aviso que sumia, e a pessoa precisava lembrar o que faltou.
- **Agora.**
  - **Passos:** Modalidade Vigente, Documentos do Processo, Dados do Processo e Revisão. O primeiro pergunta a modalidade de hoje e diz que os documentos da anterior entram em Outros Documentos.
  - **Documentos do Processo** (`components/processos/documentos-da-incorporacao.tsx`):
    - DFD: cada arquivo vira um DFD do processo, na secretaria do processo e com o nome do arquivo. O DFD não ocupa o espaço dos documentos de fora (ADR-106 do back-end).
    - Da Modalidade Vigente: obrigatórios vêm travados e recomendados, marcados; o opcional (como o ETP na dispensa direta) entra desmarcado e recebe arquivos quando marcado. Cada tipo recebe quantos arquivos a pessoa tiver, da mais antiga à mais nova; a última é a vigente. Setas sobem e descem; se as datas contradizem a ordem, o aviso oferece "Ordenar pela Data", sem travar. Opcional com arquivo não sai sem remover os arquivos.
    - Outros Documentos: os tipos fora da modalidade vigente, só com arquivo, com a etiqueta "Fora da modalidade vigente". Entram no processo e não contam na barra (ADR-139 do back-end).
    - Arquivo repetido no mesmo tipo não entra de novo; o mesmo arquivo em outro tipo ganha aviso para conferir.
  - **Dados do Processo:** o Objeto da Demanda só é exigido sem DFD.
  - **Revisão:** o que sobe de cada tipo, quantas versões, qual é a vigente e o que fica para elaborar na plataforma.
  - **Envio** (`enviarDocumentosDoIncorporado`): o processo nasce, depois sobem os DFDs e as versões, na ordem do fluxo e de cada lista. A falha de um arquivo para só a lista dele. A tela fica no assistente com o que não subiu e o motivo; "Tentar de Novo" retoma de onde parou, sem criar outro processo nem reenviar o que já subiu. Ao retomar, o DFD já gravado com o mesmo nome e tamanho conta como enviado.
  - **Pendências** (`lib/navegador/pendencias-da-incorporacao.ts`): quem sai com arquivo faltando vê, no cartão do documento e nos DFDs, "Não subiu na incorporação" com o motivo. O aviso some quando o arquivo aparece no processo ou quando a pessoa dispensa. Fica na aba, como os rascunhos da §150.
  - **Versão anterior no cartão** (ADR-140 do back-end): "Anexar Versão Anterior" põe no histórico a versão que ficou de fora, também depois da v1. A vigente, a versão do processo e a divisão conferida não mudam, e o histórico diz "anexada depois, como anterior". O rascunho dela tem chave própria.
  - **Histórico:** cada revisão anterior mostra a data do documento quando foi informada ("datado de"), como a vigente.
  - **Cartão:** o documento fora da modalidade vigente leva a mesma etiqueta da incorporação.
- **Limites.** A conferência da divisão continua só para os tipos da modalidade vigente com versão enviada. A retificação de um DFD entra pelo "Substituir arquivo" do cartão dele.

## 155. Encerrar não chama de opcional o documento fora da modalidade vigente (20/12/2026)

- **O que era.** A frase "Opcionais ainda não gerados", no quadro Encerrar Processo, listava todo documento do processo que não era gerado nem cobrado. O de fora da modalidade vigente entrava também: o Edital de um pregão que virou dispensa, ou o Aviso de uma dispensa anterior incorporado num pregão (§154). A frase dizia que faltava gerar o que o processo não precisa.
- **Agora.** `documentosPorFazerSemCobranca` (`lib/dominio/processo.ts`) só lista os tipos da modalidade vigente. O de fora continua no processo, com o arquivo, o histórico e a etiqueta "Fora da modalidade vigente" no cartão; só não aparece como opcional por gerar. A regra da cobrança não muda: continua a dos obrigatórios da modalidade vigente (ADR-047 do back-end).
- **Decisão do usuário** em 20/12/2026, com o caso do Aviso num pregão incorporado.

## 156. A capa salva sem Objeto da Demanda, e os textos do processo seguem os limites do servidor (20/12/2026)

- **O que era.** Ao salvar a capa, o Objeto da Demanda em branco ia como `""`. O servidor aceita o campo ausente, mas recusa o texto vazio (de 3 a 2.000 caracteres) com 400. Todo processo sem objeto (aberto só com o DFD, ou incorporado com DFD) não salvava nada na capa: nem o valor, nem a modalidade, nem a secretaria. O defeito vinha de 05/11 e apareceu na homologação do §155.
- **Agora.** O objeto em branco vai nulo, como na abertura (`atualizarProcessoReal`). A descrição do processo (de 3 a 1.000) e o Objeto da Demanda preenchido (de 3 a 2.000) são conferidos na tela, na capa e no assistente (abertura, incorporação e processo novo), por `problemaNaDescricao` e `problemaNoObjetoDaDemanda` (`lib/dominio/processo.ts`). Fora dos limites, a mensagem aparece sob o campo e o Salvar ou o Continuar ficam desabilitados, com o motivo.
- Na capa, a descrição apagada não é mais ignorada em silêncio (antes reenviava a antiga): a tela pede a descrição.
- **Aval do usuário** em 20/12/2026.

## 157. Outras peças dos autos: parecer, despacho, certidão, publicação e o que mais fundamentar o processo (20/12/2026)

- **O que era.** Só os tipos do catálogo (DFD, ETP, TR, Edital e os demais) entravam no processo. O parecer jurídico, o despacho, a certidão ou a publicação feitos fora não tinham onde ficar, e a incorporação deixava de fora parte dos autos.
- **Agora** (ADR-141 do back-end):
  - **Seção "Outras Peças dos Autos"** na capa do processo (`components/processos/outras-pecas-do-processo.tsx`), em qualquer processo não encerrado, incorporado ou nativo. "Anexar Peças" recebe vários arquivos; cada um vira uma peça independente, sem versões.
  - **Dados da peça:** espécie (Parecer, Despacho, Certidão, Publicação ou Outra) e nome livre, obrigatórios; data e número da peça, opcionais. O nome vem do arquivo sem a extensão, e a espécie é sugerida pelo nome (`especieSugerida`, `lib/dominio/outras-pecas.ts`). Tudo se corrige depois, com a versão lida: quem corrige por cima de outra mudança recebe a recusa e a lista é relida.
  - **Mesmas regras dos documentos de fora:** PDF ou DOCX até 20 MB, conta no espaço do órgão (ADR-106), o mesmo arquivo com os mesmos dados devolve a peça já gravada; com outros dados, é recusado com o nome da peça que já o tem.
  - **Retirar** pede o motivo (até 1.000 caracteres). O arquivo sai e o espaço volta; a peça continua listada, riscada, com quem retirou, quando e por quê.
  - **Encerrado:** só lista e baixa.
  - **Trilha:** "Peça dos Autos Anexada", "Peça dos Autos Corrigida" e "Peça dos Autos Retirada", com a espécie, o nome, o arquivo e, na retirada, o motivo.
  - **Na incorporação:** o passo Documentos do Processo ganha a seção "Outras Peças dos Autos", a Revisão conta as peças, e o envio sobe as peças depois das versões. A falha entra no painel de "Tentar de Novo" e vira pendência na capa, como as dos documentos (§154).
- **Limites.** A geração com IA passa a consultar as peças na etapa 6 do plano da incorporação completa. A versão anterior (ADR-140) não mexe nas peças.
- **Decisões do usuário** em 20/12/2026: anexar no assistente e no processo; só o nome obrigatório; retirar com motivo; nome e espécie.

## 158. A leitura dos documentos na incorporação: os Dados do Processo vêm lidos, para conferir (20/12/2026)

- **O que era.** Na incorporação, a pessoa anexava os documentos e depois digitava de novo, nos Dados do Processo, o que eles já diziam: descrição, número, secretaria, objeto, natureza, valor e fundamento.
- **Agora** (ADR-142 do back-end):
  - **Cada arquivo é lido ao chegar**, em qualquer lista do passo Documentos do Processo (tipos, DFDs, Outros Documentos e Outras Peças dos Autos), por `POST /external-readings`. A leitura é por regras, sem IA, e não grava nada: o processo só existe depois do Incorporar Processo. Enquanto lê, a linha diz "Lendo o documento..."; a falha não trava o passo, diz o motivo e oferece "Ler de Novo".
  - **Avisos na linha, sem travar:** o PDF sem texto (os dados ficam com a pessoa); o arquivo que parece de outro tipo ("Parece um TR.", com "Mover para TR"); a peça dos autos posta numa lista de tipo ("Mover para Outras Peças"); e a modalidade citada no texto diferente da vigente, que está certa quando o processo mudou de modalidade.
  - **Data e espécie:** a data do fecho vai para a linha sem data; na peça, a espécie lida no texto entra no lugar da sugerida pelo nome, a menos que a pessoa já a tenha escolhido.
  - **Dados do Processo:** vale a versão vigente do TR, depois as anteriores, o ETP, os DFDs, os outros tipos e as outras peças (`fontesLidas` e `sugestoesDosDados`, `lib/dominio/leitura-dos-documentos.ts`). Cada campo preenchido leva "Confira", a origem ("Lido do TR vigente, p. 2") e o trecho; os outros valores achados ficam embaixo com "Usar Este". A Data de Abertura no Órgão fica sempre com a pessoa.
  - **Nunca por cima:** a leitura só escreve no campo vazio ou no que ela mesma escreveu (`aplicarSugestoes`). No campo digitado pela pessoa, o valor lido aparece como "Lido: X", com "Usar". Se o arquivo de onde veio um valor sai, o campo escrito pela leitura é limpo ou passa para a próxima fonte.
- **Limites.** O que as regras não acham fica em branco; a IA no pré-preenchimento é a etapa 7 do plano da incorporação completa. O arquivo sobe duas vezes (na leitura e no envio), porque nada é guardado antes de o processo existir.
- **Decisões do usuário** em 20/12/2026: todos os campos, com a taxa medida; a versão vigente do TR vale primeiro, com os outros valores e "Usar Este"; nunca sobrescrever; listas por tipo com o aviso e o "Mover".

## 159. A IA consulta os documentos incorporados ao redigir, com ciência e com a origem à vista (20/12/2026)

- **O que era.** A versão 0 de cada tipo, as revisões, as outras peças e os DFDs do processo incorporado ficavam guardados, mas a IA redigia só com os dados do processo: o que veio de fora não fundamentava o que a plataforma gerava.
- **Agora** (ADR-143 do back-end):
  - **O que a IA consulta:** o texto das versões 0 de todos os tipos, inclusive os de fora da modalidade, das revisões, das outras peças dos autos e dos arquivos do DFD do processo incorporado. A vigente vem primeiro; as revisões anteriores entram como histórico. Até 6 trechos e 6.000 caracteres por seção, escolhidos pelo título e pela orientação da seção, com CPF, e-mail, telefone e OAB mascarados. Os 6.000 contam o texto já mascarado, que é o que vai à IA.
  - **Onde:** Gerar com IA, Revisar a seção (e Revisar Todas) e Atender com IA. Os três passam por `comCienciaDaBase` (`lib/api/ciencia-da-base.ts`).
  - **Ciência uma vez por processo:** a primeira redação que levaria documentos volta 409 `DOCUMENTARY_BASE_ACKNOWLEDGEMENT_REQUIRED`. O diálogo "Ciência dos Documentos Incorporados" (montado no layout, junto do palco do GovBô) lista os documentos com texto e avisa que o texto vai ao provedor de IA. "Dar Ciência e Redigir" grava a ciência pelo código da lista vista e refaz o pedido uma vez; "Cancelar" para a redação com o motivo. Se a lista mudou no meio (409 `DOCUMENTARY_BASE_CHANGED`), o diálogo avisa, recarrega e pede a confirmação de novo. A ciência vale até entrar documento novo. Pedidos ao mesmo tempo esperam a mesma pergunta; o diálogo que sai da tela com a pergunta aberta responde "sem ciência", para nada ficar esperando.
  - **O GovBô** sai sem ficar triste no pedido de ciência: não é falha.
  - **Painel "Documentos Incorporados"** no cabeçalho do editor, só quando há documento: a lista com a origem, "Histórico" e "Sem Texto" (o que a IA não consulta), a situação da ciência (por quem e quando), a busca no texto (de 3 a 100 caracteres, sem diferença de acento) e o download pela rota de cada espécie.
  - **A seção diz o que consultou:** os itens com fonte "Documento incorporado" saem dos dados de origem e aparecem numa linha "Consultou: ..." na base do rascunho. Na Revisão com IA da etapa final, a resposta traz as origens em `consultedDocuments` e cada sugestão mostra a mesma linha.
  - **Trilha:** `AI_DOCUMENTARY_BASE_USED` entra como "Documentos Incorporados Consultados pela IA". A ciência (`AI_EXTERNAL_PROCESSING_ACKNOWLEDGED`) entra como "Ciência do Envio à IA", com o motivo gravado pelo servidor como comentário. A mesma ação registra também a ciência da leitura das manifestações, da divisão do documento de fora, da conferência, dos despachos e do Avaliar Caminho, que até aqui não apareciam na trilha da tela e passam a aparecer, cada uma com o seu motivo.
- **Regressão:** o processo nativo, sem nada de fora, não mostra o painel, não pede ciência e redige exatamente como antes.
- **Decisões do usuário** em 20/12/2026: ciência uma vez por processo, registrada na trilha e exigida pelo servidor; até 6 trechos e 6.000 caracteres; Redigir e Revisar; nenhuma opção de excluir documento da consulta.

## 160. A trilha do processo mostra tudo o que o servidor registrou (20/12/2026)

- **O que era.** `trilhaDoProcesso` descarta a ação que o mapa `EVENTOS_DA_TRILHA` não conhece. Na conferência da etapa 6, 24 ações que o servidor grava no processo não apareciam na tela, entre elas a retificação de fora, a escolha do caminho, o arquivamento, a decisão da autoridade, a cotação e a dotação.
- **Agora:** as 24 entram, cada uma com rótulo próprio e o motivo do servidor como comentário. Atos do documento: Modelo do Documento Trocado, Justificativa de Não Seguir a Minuta, Divisão do Documento Conferida, Número da Peça Alterado, Retificação de Fora Anexada, Retificação Aplicada como Nova Versão. Do processo: DFD Atualizado, Cotação de Preço Registrada e Alterada, Alternativa de Mercado Registrada, Dotação Orçamentária Declarada, Publicação do Edital, Caminho Sugerido pela IA, Caminho Escolhido, Despacho de Resposta Gerado, Arquivamento Sugerido, Decisão da Autoridade Registrada, Saneamento Determinado, Decisão da Autoridade Desfeita, Recomeço do Processo. Do uso da IA: Orientação Enviada à IA, Orientação à IA Recusada, Proposta da IA Aceita e Rejeitada.
- **Acréscimos da §166** (22/12/2026): Cotação de Preço Retirada (`PRICE_QUOTE_REMOVED`), DFD Removido, Dotação Orçamentária Alterada, Dotação Orçamentária Retirada, Alternativa de Mercado Alterada e Alternativa de Mercado Retirada. As seis tinham ficado fora das 24: o servidor gravava a ação no processo, e a tela a descartava. Conferido contra a lista de ações do back-end: as que seguem fora do mapa são de usuário, órgão, secretaria, norma, modelo e PCA, que não são gravadas no processo.
- **Nenhum rótulo se repete** (teste em `lib/processos/fluxo.test.ts`). Os eventos só da trilha não mudam o status.
- **Decisão do usuário** em 20/12/2026: a trilha mostra todas, e não só os atos do processo. Ela já mostra só o último evento até abrir o histórico, então o volume não pesa.

## 161. "Completar com IA" nos Dados do Processo da incorporação (20/12/2026)

- **O que era.** Na incorporação, a leitura por regras (§158) preenche os Dados do Processo com o que acha no texto. O que ela não acha fica para a pessoa digitar, mesmo quando está escrito nos documentos anexados.
- **Agora:** a seção Dados do Processo da incorporação tem o botão "Completar com IA" (ADR-144 do back-end).
  - **Prévia sem IA.** Antes de enviar, a tela mostra os campos a completar, cada arquivo na ordem em que vai (TR vigente, ETP vigente, DFD, demais tipos vigentes, outras peças) e o que acontece com ele: vai inteiro, vai até onde cabe, não cabe, é revisão anterior ou não tem texto. Mostra também quantos CPF, e-mail, telefone e OAB a máscara troca.
  - **Ciência obrigatória.** O envio só sai com a caixa de ciência marcada, e o servidor recusa sem ela. A ciência vai na hora para a trilha do órgão, só com os nomes dos arquivos e as contagens, nunca o texto. Fica registrada mesmo se a pessoa desistir da incorporação.
  - **Só os campos vazios.** A IA nunca escreve por cima do que a pessoa digitou ou do que a leitura achou. Cada sugestão traz a origem ("Sugerido pela IA · TR, revisão 2 (vigente)") e o trecho que o servidor conferiu no documento. Passa pelos mesmos validadores do campo; o que o campo recusaria não é sugerido.
  - **Registro no processo.** Criado o processo, a tela informa os campos que ainda estão com o valor da IA. A trilha do processo mostra a "Ciência do Envio à IA" com esses campos, e as chamadas passam para a conta dele. Se o registro falhar, o processo segue criado e um aviso diz o que faltou.
- **Limites:** uma chamada de até 60.000 caracteres mascarados; revisões anteriores não vão; o limite do plano de IA abre o aviso próprio (ADR 109).
- **Regressão:** sem usar a IA, a incorporação, a leitura por regras e o aviso "Os campos marcados com Confira vieram da leitura dos documentos" seguem como antes, e nada é registrado.
- **Decisões do usuário** em 20/12/2026: ciência na trilha do órgão na hora e no processo ao criar; só os campos vazios; até 60 mil caracteres, vigentes primeiro; sem opção de tirar arquivo do envio, só a lista e a ciência.

## 162. Processos Recentes do painel: cinco colunas pela largura do cartão (21/12/2026)

- **O que era.** Seis colunas (Processo, Secretaria, Valor Est., Documentos, Status, Última Movimentação) com largura mínima de 928px. Abaixo de uns 1.225px de janela com o menu lateral, a tabela rolava na horizontal; a 1280px o objeto ficava com 158px e uma linha chegava a 609px de altura. A barra de documentos tinha 96px fixos, mais curta que o texto.
- **Agora:** o painel serve para retomar o trabalho, e a API devolve os processos da entidade toda.
  - **Colunas:** Processo, Status, Documentos, Responsável e Movimentação. O status vem antes dos documentos: ele diz a fase, os documentos dizem quanto falta dela.
  - **Processo:** objeto em até duas linhas, com o texto inteiro na dica; embaixo, número e secretaria (`PROC-2026-000011 · Secretaria de Saúde`).
  - **Documentos:** texto e barra na largura da célula, iguais em todas as linhas (também na lista de processos).
  - **Status:** o selo do status e, embaixo, em texto pequeno e sem selo, o que pede atenção: apontamentos abertos (violeta quando algum condiciona), arquivamento sugerido em vermelho, retorno para saneamento, e a decisão que encerrou em cinza. No processo concluído, os apontamentos ficam de fora, porque só se respondem depois de reaberto. Antes eram até três selos empilhados com o mesmo peso. A regra está em `avisosDaSituacao` (`lib/dominio/situacao.ts`); a lista de processos e a capa seguem com os selos.
  - **Movimentação:** a data, com a hora na dica.
  - **Sem rolagem:** cada coluna entra pela largura do cartão (container query), quando o objeto ainda fica com uns 330px: Status a partir de 512px, Documentos de 672px, Responsável de 896px e Movimentação de 960px. Enquanto não têm coluna, status e documentos vêm na célula do processo.
  - **Sem processo:** "Nenhum processo movimentado ainda", em vez do cabeçalho sozinho.
- **Saíram do painel:** Valor Est. e a coluna Secretaria. O valor segue na lista de processos e na capa.
- **Decisão do usuário** em 21/12/2026: aplicar as cinco colunas, analisar a UX/UI de cada uma e enxugar a coluna Status como na simulação aprovada. Os opcionais em cinza seguem como antes: aparecem quando o processo escolheu algum (ADR-139 do back-end).

## 163. Menu enxuto: sem barra superior, Processos como primeira tela, Padrões do Órgão e Equipe (21/12/2026)

- **O que era.** Uma barra superior em todas as telas, com o título da rota, a busca por objeto e o botão "Novo Processo". No menu lateral, duas seções ("Principal" e "Configurações") e onze entradas para o coordenador: Dashboard, Processos, Documentos, Normas do Órgão, Modelos do Órgão, Timbre, Secretarias, PCA, Usuários, Dados do Órgão e Prontidão do Órgão. O dashboard mostrava os cinco processos mais recentes e a lista inteira ficava em outro menu.
- **Agora:**
  - **Sem barra superior.** Cada página traz o próprio título (`TituloDaPagina`, o `h1`), com a ação principal ao lado. A busca de processos fica na lista e "Novo Processo" na tela de processos. Abaixo de 1024px resta uma faixa fina com o hambúrguer, porque sem ela o celular não abre o menu.
  - **Processos é a primeira tela** do servidor e do coordenador (`rotaInicial`). Junta o dashboard e a lista: a saudação com "Incorporar Processo" e "Novo Processo", os quatro números do órgão e a lista inteira no lugar de "Processos Recentes", com busca, filtro por status e páginas. A tabela é a do §162 com a coluna Modalidade e Valor, que entra a partir de 1.216px de cartão; antes disso a modalidade e o valor vêm na célula do processo.
  - **Sempre os mais recentes primeiro.** A ordem é a do servidor, pela última movimentação, com qualquer busca ou filtro (`ProcurementProcessUseCases.list` no back-end). A tela não reordena e diz isso no rodapé da lista. Enquanto a busca ou o filtro novo não responde, a lista anterior fica esmaecida.
  - **Sem "Filtros" e "Exportar"** na lista: os dois só avisavam que ainda não faziam nada.
  - **Paginador enxuto** (`Paginacao`, `paginasVisiveis`): anterior, próxima, a primeira, a última e as vizinhas da atual, no máximo sete posições. Antes era um botão por página, e um órgão com 1.543 processos tinha 193 botões.
  - **`/painel` é só do administrador geral.** O servidor e o coordenador que chegam a esse endereço vão para `/processos`.
  - **Padrões do Órgão** (`/configuracoes/orgao`): Timbre, Dados do Órgão, Normas e Modelos numa tela, nessa ordem, com uma navegação fixa no alto (`NavegacaoDaPagina`) que leva a cada seção e marca a atual. O botão "Cadastrar Norma" virou "Nova Norma".
  - **Equipe** (`/configuracoes/equipe`): Secretarias e Usuários numa tela.
  - **PCA** segue com menu próprio: vai ganhar um painel.
  - **Menu sem subdivisão.** Com seis entradas para o coordenador (Processos, Documentos, PCA, Padrões do Órgão, Equipe, Prontidão do Órgão) e três para o servidor, os títulos "Principal" e "Configurações" deixaram de ajudar. A ordem é a do uso: o trabalho de todo dia, o que o coordenador mantém e a conferência.
  - **Endereços antigos seguem valendo.** `/normas`, `/modelos`, `/configuracoes/timbre`, `/configuracoes/secretarias` e `/configuracoes/usuarios` levam à seção correspondente (`Redirecionar`). Os atalhos do painel de prontidão apontam para a seção.
  - **Linhas alinhadas com o menu lateral** (`CabecalhoComSecoes`), em Padrões do Órgão e Equipe. Parada, a página tem título e navegação em 144px, onde o menu termina a entidade; rolada, sobra a navegação, com os 60px do logo. Antes cada lado tinha a sua altura.
  - **Um cartão por seção, na mesma grade** (`CartaoComLateral`): os campos à esquerda e o resultado à direita, com 320px. No Timbre, a direita é a prévia da folha; nos Dados do Órgão, os processos abertos no mês. O salvar fica junto dos campos e só acende quando algo mudou. As variáveis do timbre ficam numa dica.
  - **Normas e modelos em linhas**, e não em cartões: o que é, o arquivo e, à direita, baixar e os três pontos com as demais ações (`MenuDeAcoes`). As revogadas ficam atrás de "Mostrar N revogadas". Com o mesmo acervo de validação, a página foi de 4.573px para cerca de 2.000px.
  - **Normas gerais numa dica** (`Dica`): "Lei 14.133 já incluída", ao lado da contagem. Que a lei está no sistema é o esperado e não ocupa a tela. Aberta, ela lista a lei e o decreto, com o texto para baixar.
  - **A mudança futura da lei sem número de versão:** "Muda em 01/05/2027: art. 75, III, pela Lei nº ... O GeraDocs troca o texto nessa data." O texto antigo ("A versão 7 entra em vigor em... Até lá vale a versão 1") usava a contagem interna das redações guardadas e fazia o sistema parecer desatualizado.
  - **Avisos da lista que se explicam** (muda o §162): "14 apontamentos a responder" no lugar de "14 apontamentos abertos", e "1 é condição para seguir" no lugar de "1 condiciona". A dica diz de onde vêm e que o GeraDocs avisa, mas não trava. O aviso é um link que abre a manifestação com o que responder e rola até ela (`rotaDosApontamentos`), porque o alto daquela página é o Quadro do Caminho, que só conta apontamentos de terceiros e agora diz isso. Ele aparece igual no alto da tela do processo, ao lado do status: antes, quem abria o processo só achava a contagem no cartão Manifestações, abaixo dos documentos. Os contadores desse cartão e da página de Manifestações usam as mesmas palavras.
  - **Revogado, anulado e arquivado no próprio selo, em cinza** (`desfechoQueEncerrou`, `StatusBadge` com `desfecho`), no lugar de "Concluído". O verde fica para a contratação que deu certo. O status gravado não muda: o filtro "Concluído" segue trazendo os dois.
  - **Toda lista num cartão só** (`Lista`, em `components/shared/lista.tsx`): itens do mesmo tipo em linhas separadas por um fio, com o respiro dado pela lista. Vale para a Prontidão do Órgão, PCA, Documentos por processo, Secretarias, Apontamentos, DFDs, dotações, peças dos autos, preços coletados, versões, errata e os painéis da IA, que tinham cada item no seu cartão, com seis medidas diferentes. Cartões separados ficam para opções de escolher (a modalidade, os pontos a herdar, a manifestação aberta) e assuntos diferentes (os documentos do processo). O teste da `Lista` reprova a tela que voltar a pôr moldura em item de lista.
  - **Prontidão do Órgão e PCA no molde das outras telas:** título e ação fora do cartão, o selo ao lado do nome e o atalho à direita da linha.
  - **Entidades em linhas com ficha, sem rolagem lateral** (`CartaoDaEntidade`), no molde das secretarias. A tabela tinha sete colunas e pedia 1.180px: numa tela comum o "Desativar" ficava cortado, e cada linha tinha três lápis. Agora cada entidade mostra os usuários do plano, o teto mensal de IA, o aproveitamento e o espaço dos documentos de fora, e um "Editar" só muda o nome, o limite, o teto e o espaço (`FormularioDaEntidade`). O servidor guarda isso em três endereços: vai só o que mudou, e a recusa de um deixa a ficha aberta. O tipo não se edita, porque muda limite de dispensa.
  - **Desativar entidade pede confirmação** e fica nos três pontos. Com servidor vinculado, a linha diz quantos são e leva a Servidores; antes o motivo só existia na dica de um botão apagado.
  - **Tabelas de pessoas e de arquivos sem rolagem lateral** (`COLUNA_DE_PESSOAS`): Servidores, Usuários e "Todos os arquivos" mostram as colunas que cabem no cartão, e o resto vem embaixo do nome, como na lista de processos. Cargo e matrícula dividem uma coluna. A consolidação da demanda segue com rolagem: tem uma coluna por secretaria, e o número delas é do processo. `e2e/sem-rolagem-lateral.spec.ts` confere as telas da administração de 390 a 1.440px.
  - **Prontidão do Órgão responde a duas perguntas separadas** (muda a apresentação da ADR-101 do back-end). O grupo diz se o item é obrigatório ou opcional; o selo, se está "Pronto" ou "Pendente". Antes "Opcional" ocupava o lugar da situação e escondia se o item estava feito. "Atenção" e "Falta" viraram "Pendente", porque pedem o mesmo do órgão, e a frase diz o motivo. O opcional que o órgão não usa é "Sem cadastro", e não pendência. O pendente vem primeiro. Cada grupo tem a sua barra: azul nos obrigatórios e cinza nos opcionais, que aparecem mas não contam como pendência.
  - **O que o GeraDocs mantém saiu da Prontidão:** a Lei 14.133, o decreto de valores e os valores de dispensa do exercício. O órgão não tem o que fazer neles, e contá-los inflava o resultado. Quando não estão em dia (em janeiro, antes do decreto do ano), um aviso diz o que muda na conferência e que o órgão não precisa agir. "Servidores e Processos por Mês" passou a opcional: a falta dele não tira nada. Ficam seis obrigatórios e três opcionais.
  - **Uma medida por papel:** cartão com 20px de respiro, título de página em `text-2xl` e botões da tela de Processos na altura dos demais.
  - **Documentos:** o cartão "Armazenamento Usado" deu lugar a "Gerados em 7 Dias" (`lastSevenDays`, que a API já devolvia). Espaço em disco interessa à GovPro; ao órgão interessa o ritmo da produção.
  - **Editor de documento:** saíram "Orientações" e "Salvar Rascunho". A orientação da seção já está escrita no bloco dela. O texto é salvo ao avançar, ao trocar de seção (§114) e, agora, ao sair do editor; Ctrl+S (Cmd+S no Mac) salva sem avançar e, no meio da escrita da IA, completa o texto antes de gravar. No lugar dos botões fica só o estado: "Salvando...", "Salvo" ou "Alterações por salvar". O que não chega a ser gravado continua guardado na aba (§150).
  - **Sair e voltar mostra o texto novo.** A seção salva entra na hora no cache do documento, e o campo acompanha o servidor enquanto a pessoa não digitou nada. Sem isso, quem voltava logo ao editor via o texto antigo, dado como "por salvar", e sair de novo o gravava por cima do novo. "Sair da conta" grava o texto pendente antes de encerrar a sessão, com espera de no máximo cinco segundos (`lib/navegador/salvar-antes-de-sair.ts`).
- **Nomes escolhidos.** "Padrões do Órgão" porque os quatro assuntos são o que cada órgão padroniza para todos os documentos; as alternativas eram "Identidade do Órgão", que não cobre normas e modelos, e "Órgão", vago ao lado de "Prontidão do Órgão". "Equipe" porque secretarias e usuários são as pessoas do órgão e onde elas estão lotadas; a alternativa "Secretarias e Usuários" quebrava em duas linhas no menu.
- **Seções empilhadas, e não abas.** A tela de abas já existiu e escondia o que havia dentro. Com as seções na mesma página, a busca do navegador alcança tudo, o atalho de outra tela cai no lugar certo e a navegação fixa dá o salto de um clique.
- **Pedido do usuário** em 21/12/2026, com a análise de UX/UI e os nomes dos menus novos deixados a critério. Em 22/12/2026, depois de validar a tela, pediu Padrões do Órgão mais enxuta, padronizada e simétrica, avisos da lista de processos que se expliquem e o mesmo padrão de cartões em todas as telas, e a tabela de Entidades sem rolagem lateral, como as secretarias, e a Prontidão sem o que é automático e com obrigatório e pendente separados.

## 164. CI mais curto: uma execução por PR, jornada só no site publicado e lógica sem jsdom (22/12/2026)

- **O que era.** O repositório ficou privado em 19/12/2026 e o runner caiu de 4 para 2 vCPU. O Vitest reserva uma CPU e o Playwright usa metade delas: os dois passaram a rodar com 1 worker, e o CI foi de 6 para 15 minutos. Além disso, `push` na `dev` e na `main` repetia o teste do PR: uma mudança lançada sozinha rodava o CI cinco vezes, 120 minutos faturados dos 3.000 do mês.
- **Agora:**
  - **Gatilho:** só `pull_request`, que testa o resultado do merge na base, e `workflow_dispatch` para rodar à mão. Commit novo no PR cancela a execução anterior. O `deploy.yml` não muda: ele nunca esperou pelo CI e segue disparando no push da `main`.
  - **Jornada:** só contra o export estático, que é o que vai para produção. As mesmas jornadas rodavam antes também contra o `next dev`, e nenhum spec é exclusivo dele. Para desenvolver, `npm run e2e` segue contra o `next dev`.
  - **Testes sem jsdom onde não há DOM:** `*.test.ts` é lógica e roda em Node; `*.test.tsx` roda em jsdom. Montar o jsdom custava mais CPU que os próprios testes de lógica. Quatro arquivos que usavam DOM passaram a `.test.tsx`. Os 2.944 testes e o gate de 100% são os mesmos.
  - **Três jobs parelhos:** segredos, lint, tipos e build; testes; jornada. O scan de segredos pagava 1 minuto sozinho por 15 s de trabalho.
  - **Playwright com 2 workers no CI.** O teste da marca com a CPU 6 vezes mais lenta ganhou limite de 15 s para chegar ao login: ele chega sempre, só demora.
- **O que o `next dev` pegava e o publicado não.** O React publicado troca o texto do erro de hidratação por um código (`Minified React error #418`). O teste de `e2e/marca.spec.ts` procurava a palavra "hydrat" e passaria em silêncio; agora reconhece também os códigos.
- **O que não mudou:** gate de 100% de cobertura, auditoria de dependências, scan de segredos no histórico inteiro, tipos em dia com o contrato e build.
- **Ficou de fora:** cache do Chromium (o passo leva 26 s, 15 deles de `apt`, que não se guarda) e shards (cada job a mais repete a instalação e arredonda os minutos para cima). Dois workers no Vitest também: num contêiner de 2 CPUs ganhavam 27%, mas no runner do GitHub nada (418 s contra 391 s).

## 165. CI em partes paralelas (22/12/2026)

- **Pedido do usuário:** o CI segura o desenvolvimento; reduzir a espera ao mínimo, sem perder nenhuma conferência.
- **Testes em quatro partes** (`vitest --shard`), cada uma no seu runner. A parte guarda resultado e cobertura num blob, e o job "Cobertura" junta as quatro e cobra os 100%. Conferido antes de adotar: a soma dá os mesmos 245 arquivos, 2.944 testes e 4.416 instruções; reprova se faltar uma parte e se houver arquivo da `lib` sem teste.
- **Jornada em quatro partes** (`playwright --shard`).
- **Chromium sem `apt`:** o runner já traz as bibliotecas. O passo passou de 26 s a 346 s num mesmo dia por causa do espelho do Ubuntu.
- **Custo:** cada job arredonda os minutos para cima e repete a instalação. Em troca, o PR espera menos da metade. Substitui a escolha da decisão 164 de não dividir.

## 166. A cotação de preços lê um só cálculo, e o servidor desconsidera preço com motivo (22/12/2026)

- **O que era.** O estudo da cotação (19/12/2026) achou nove lacunas:
  1. **Fonte prioritária pelo texto.** A tela marcava "Parâmetro prioritário" na fonte cujo fundamento continha "§ 1º, I". O trecho casa também com os incisos II, III e IV: quase toda a lista saía prioritária, e o aviso de pesquisa sem fonte prioritária quase nunca aparecia.
  2. **Preço destoante sem saída.** Tirar um preço da conta era apagá-lo ("Retirar"), e com ele sumiam a prova da coleta e o motivo.
  3. **Três totais.** A seção Metodologia e Preço de Referência da Cotação, o painel de valor do ETP, do TR e do aviso e a capa do processo faziam cada um a sua conta (`apurar`), com arredondamento e pareamento de item próprios.
  4. **Fundamento da seção 3.** "Preços Coletados" citava o Art. 23, § 2º, que trata de obras e serviços de engenharia.
  5. **Processo encerrado.** Registrar, corrigir, anexar e retirar preço seguiam disponíveis com o processo encerrado.
  6. **Fonte com complemento.** A etiqueta comparava o rótulo inteiro: a fonte gravada com complemento no texto (o CATMAT, o número da ata) virava "Outra fonte".
  7. **Formulário sem item.** Sem item na demanda, "Item Pesquisado" era um campo desabilitado e vazio, e nada dizia onde cadastrar.
  8. **Média assumida.** Sem forma de cálculo declarada, as telas faziam a conta pela média, e a lista trazia "Média (padrão)".
  9. **Textos.** O formulário citava o Art. 3º da IN SEGES/ME nº 65/2021, que é federal, como exigência da fonte. O aviso dos preços destoantes mandava justificar na seção, sem ter como tirar o preço da conta.
- **Agora** (ADR-145 do back-end, com os acertos da revisão de 22/12/2026):
  1. **Tipo da fonte.** Cada preço chega com o tipo da fonte classificado pelo servidor (`tipoDaFonte`), e a tela não deduz mais o inciso do texto. A etiqueta diz o inciso ("Parâmetro prioritário · Art. 23, § 1º, I", "Art. 23, § 1º, III") ou "Outra fonte". Só os incisos I e II são prioritários (`ehPrioritaria`, `lib/dominio/pesquisa-de-precos.ts`), e sem nenhum deles a seção das fontes avisa.
  2. **Desconsiderar com motivo.** Cada preço tem "Corrigir", "Desconsiderar" e "Retirar". Desconsiderar pede o motivo, obrigatório, até 1.000 caracteres: sem ele, "Desconsiderar Preço" fica desabilitado e a tela diz o que falta. O preço fica na lista, riscado, com a etiqueta "Desconsiderado no cálculo" e o motivo, e sai da conta: das estatísticas da análise crítica, da contagem da série curta, do exame de preço destoante e do preço de referência. "Reconsiderar" o devolve ao cálculo. Pelo teclado, o foco vai ao campo do motivo ao abrir e volta ao botão da linha ao gravar ou cancelar. "Retirar" continua, com confirmação, para o preço registrado por engano. No "Preencher", a série lista todos os preços e ganha a coluna Situação quando há preço desconsiderado, e a série e a análise crítica escrevem o preço, a fonte e o motivo. A recusa do servidor aparece em aviso, e o motivo digitado fica.
  3. **Um total só.** `usePrecoDeReferencia` lê `GET /procurement-processes/{id}/price-reference`, e a função `apurar` saiu. A consulta é refeita a cada tela que a abre e quando mudam os preços, a demanda ou a forma de cálculo. Leem dela:
     - **Cotação, Preços Coletados e Análise Crítica:** menor, maior, média, mediana, variação, série curta e preço destoante são os da série que o servidor manda por item, inclusive do item que saiu da demanda. A tela agrupa as coletas, separa as desconsideradas e não calcula: a conta em ponto flutuante dava R$ 10,00 de média para R$ 10,00 e R$ 10,01, onde o servidor dá R$ 10,01, e marcava destoante em 25% exatos da mediana. A tabela da análise crítica e o texto do "Preencher" escrevem os números do servidor. Enquanto o cálculo carrega, Preços Coletados mostra a lista sem as etiquetas e a Análise Crítica mostra "Calculando o preço de referência...".
     - **Releitura em voo:** com o cálculo em cache e a nova consulta ainda sem resposta, o número na tela pode ser o de antes da última alteração. Até a resposta, o "Preencher com dados do processo" da Análise Crítica, da Metodologia e do painel de valor não é oferecido, e o botão de adotar da capa fica desabilitado com "Conferindo o valor...".
     - **Cotação, Metodologia e Preço de Referência:** o preço apurado, a quantidade e o total de cada item, com o que falta no item sem total, e o total do servidor. A etiqueta do total diz "É este valor que embasa a estimativa do ETP e do TR" com o cálculo completo, e "Parcial: há item da demanda sem preço de referência" sem ele. Sem item na demanda, a seção mostra só "Nenhum item nos DFDs. Cadastre na Demanda Consolidada.": sem total, sem "Parcial", sem o aviso de declarar a forma de cálculo e sem o "Preencher".
     - **Painel de valor do ETP, do TR e do aviso:** o item com preço apurado entra pelo total do servidor, e o item sem preço apurado continua pela estimativa preliminar do DFD. A contagem é por item consolidado: o mesmo item pedido por duas secretarias conta uma vez. O rótulo da forma de cálculo é o da própria resposta do cálculo. As frases dizem "sem preço apurado na Cotação" ("Total com o preço preliminar dos DFDs, sem preço apurado na Cotação." e "N item(ns) com o preço preliminar do DFD, sem preço apurado na Cotação."). O item com preço coletado e sem preço apurado entra na lista "Com preço coletado na Cotação e sem preço apurado:", com o que falta em cada um; a forma de cálculo não declarada e o item fora da demanda ficam fora dela. Na memória do "Preencher", o item apurado é uma linha só, com a quantidade, o preço e o valor total do servidor.
     - **Capa do processo, "Apurado na pesquisa":** o total do servidor, com "N de M itens · Art. 23" contado só entre os itens da demanda. O valor que a capa oferece adotar é o apurado com o cálculo completo, e a estimativa preliminar sem ele.
  4. **Fundamento.** "Preços Coletados" cita "Art. 23, § 1º, Lei 14.133/21" (`lib/documentos/secoes.ts`), o mesmo fundamento que o servidor passou a devolver.
  5. **Processo encerrado.** Saem "Registrar Preço", "Corrigir", "Desconsiderar", "Reconsiderar", "Retirar", "Anexar comprovante" e "Substituir", e o preço digitado e não gravado não reabre o formulário. O comprovante continua disponível para baixar. O aviso da seção vem de `avisoDoEncerrado` (`lib/dominio/despacho.ts`), o mesmo das manifestações: "O processo está encerrado. Reabra-o para alterar a pesquisa de preços.", com o link "Abrir o Processo", que leva ao cartão "Reabrir Processo" da página do processo (`/processos/detalhe?id=...#reabrir-processo`). O cartão fica perto do fim da página: quando o processo carrega, a capa rola até ele, sem animação para quem pede menos movimento ao sistema, e rola de novo se o cartão mudar de lugar enquanto o resto da capa chega, por até 4 segundos, parando quando a pessoa rola, toca, clica ou usa o teclado. Sem preço coletado, a seção diz "Nenhum preço coletado." mesmo com rascunho de preço na aba. Na Metodologia, com o processo encerrado e sem forma de cálculo declarada, o aviso do encerrado fica no lugar do pedido de declarar: "O processo está encerrado. Reabra-o para declarar a forma de cálculo.", com o mesmo link. O processo arquivado, revogado ou anulado por decisão da autoridade não reabre: o aviso diz isso e aponta a Decisão da Autoridade ou o processo novo, sem o link. O servidor recusa a alteração com 400 (`BUSINESS_RULE_VIOLATION`), como as demais recusas de processo encerrado, e a frase dele aparece em aviso na tela.
  6. **Fonte com complemento.** A etiqueta lê o tipo classificado pelo servidor, que olha o começo do rótulo: o complemento não muda o inciso.
  7. **Formulário sem item.** O formulário avisa "O processo ainda não tem itens. Cadastre-os na Demanda Consolidada e volte para registrar os preços.", com o atalho "Abrir a Demanda Consolidada", que leva à capa do processo. O campo "Item Pesquisado" sai. O aviso só aparece com a resposta do servidor: a consulta dos itens em erro não afirma que o processo está sem itens, e o botão travado diz a causa: "Não foi possível carregar os itens do processo. Recarregue a página.". Enquanto os itens carregam, diz "Carregando os itens do processo...".
  8. **Nenhuma forma assumida.** "Média (padrão)" saiu: sem declaração, a lista mostra "Selecione a forma de cálculo...", e com a forma declarada ela só troca entre média, mediana e menor preço. Até a declaração não há preço de referência nem total da pesquisa. Com preços coletados e sem forma declarada, a Cotação mostra o preço de cada item pelas três formas e pede a declaração só quando algum item da demanda tem preço considerado, a regra do painel de valor e da capa (só com preço de item que saiu da demanda, ou com todos os preços do item desconsiderados, declarar não apura nada). Sem o processo lido, o pedido não aponta o campo: "A forma de cálculo não foi declarada. Sem ela não há preço de referência.". O painel de valor fica na estimativa preliminar do DFD e diz "Há preços coletados na Cotação. Declare a forma de cálculo abaixo para usá-los na estimativa.", e a capa diz "Forma de cálculo não declarada".
  9. **Textos.** O impedimento da fonte diz só "Escolha a fonte consultada.". O aviso dos destoantes aponta onde agir: "Mantenha-os, justificando nesta seção, ou desconsidere-os com o motivo em Preços Coletados.". A memória de cálculo do painel de valor não escreve mais "referência provisória: média simples", conta "preço(s) considerado(s)" e termina pedindo o registro dos preços desconsiderados, com o motivo. O exemplo do campo Memória de Cálculo, no mesmo painel, diz "desconsiderado 1 preço, com o motivo...", no lugar de "descartado 1 preço excessivamente elevado...". A dica de Data e Hora da Coleta diz "A hora importa para mídia e sítio eletrônico.", no lugar de "Hora exigida para mídia e sítio eletrônico.". "Nenhum item nos DFDs. Cadastre na Demanda Consolidada." passa a ser uma constante só (`SEM_ITENS_NOS_DFDS`), lida pelos painéis de quantidades, de valor e da Cotação.
- **"Completo".** O servidor marca o cálculo como completo (`completo`) quando há forma de cálculo declarada, a demanda tem item e todo item da demanda tem subtotal. A divergência da demanda que não impede a soma (especificação, preço preliminar, prazo, código de catálogo) não tira o completo. A de unidade tira, porque é a pendência "quantidade não somável na demanda consolidada" do item. A tela não refaz a regra: a etiqueta "Parcial" da Cotação e o valor que a capa oferece adotar leem o campo.
- **O que falta no item.** O item sem preço de referência traz a pendência do servidor, com rótulo na tela (`PENDENCIA_DO_ITEM`): "sem preço considerado", "forma de cálculo não declarada", "quantidade não somável na demanda consolidada", "preço sem unidade ou em unidade diferente da do item" e "item fora da demanda consolidada". A de unidade cobre também o preço coletado sem unidade registrada, caso das coletas antigas. Na memória do "Preencher", cada pendência vira uma orientação entre colchetes. A de unidade aponta o caminho: "[Corrigir cada preço sem unidade ou em outra unidade em Preços Coletados: ao salvar, ele passa a valer pela unidade do item.]". A de quantidade não somável diz "[Igualar a unidade deste item entre os DFDs das secretarias.]".
- **Corrigir o preço sem unidade ou em outra unidade** (`ajusteDaUnidade`, `lib/dominio/pesquisa-de-precos.ts`). Em "Corrigir", o formulário compara a unidade do preço com a do item na demanda consolidada, como o servidor compara: em maiúsculas e sem os espaços.
  - **Aviso:** sem unidade, "Este preço não tem unidade registrada. Ao salvar, passa a valer por {unidade do item}: confira o valor.". Em outra unidade, "Este preço foi registrado por {unidade do preço}. O item está em {unidade do item}. Ao salvar, o preço passa a valer por {unidade do item}: confira o valor.".
  - **Ao salvar:** "Salvar Correção" envia a unidade em branco, e o servidor grava a do item. Nada é convertido: quem corrige confere o valor.
  - **Sem troca:** o preço na unidade do item, o de item fora da demanda, o de item sem unidade na demanda e o de item que as secretarias pediram em unidades diferentes (não somável) reenviam a unidade que têm, sem aviso. No não somável o item do processo fica sem unidade, e a correção em branco apagaria a do preço.
  - **Preço antigo:** o que chega do servidor sem unidade é lido com a unidade em branco. Antes vinha nula, e a correção dele lançava erro no cliente antes de ser enviada.
  - **Limite:** enquanto a demanda consolidada carrega, ou quando a consulta dela falha, o formulário não sabe a unidade do item: não avisa e reenvia a unidade do preço.
- **Consulta em erro não é resposta vazia.** A Cotação, o painel de valor e a capa escrevem o erro pela mesma função (`fraseDoErro`, `lib/dominio/pesquisa-de-precos.ts`): a frase e, quando o erro traz mensagem, ela em seguida.
  - **Cotação, cálculo em erro:** "Não foi possível calcular o preço de referência." fica no lugar dos números, na Metodologia e na Análise Crítica. O texto da seção, as tabelas, a Estimativa do Processo e o "Gerar com IA" seguem; só o "Preencher" sai. Em Preços Coletados a lista segue alterável, sem as etiquetas, com "Não foi possível conferir a série curta e os preços destoantes.".
  - **Cotação, preços em erro:** Fontes Consultadas e Análise Crítica dizem "Não foi possível listar os preços coletados.", e não "Nenhum preço coletado".
  - **Painel de valor:** a mesma frase. O total fica na estimativa preliminar ("Total com o preço preliminar dos DFDs."), a tela não afirma nada sobre a pesquisa e não oferece o "Preencher" da memória ("A memória a partir dos itens depende do preço de referência. Recarregue a página."). Com os DFDs em erro, diz "Não foi possível carregar os itens dos DFDs.", e não que o processo está sem itens.
  - **Capa:** o "Apurado na pesquisa" fica sem valor, e não em R$ 0,00. A capa mostra a mesma frase, não aponta diferença e não oferece adotar valor. Com os DFDs em erro, mostra o erro em vez de sumir.
  - **Enquanto carrega:** o painel de valor mostra "Somando os itens precificados...", e a capa não mostra os três valores.
- **Trilha.** Depois de registrar, corrigir, anexar o comprovante, retirar, desconsiderar e reconsiderar preço, a trilha do processo é lida de novo, junto com a lista de preços e o preço de referência (`recarregarColetas`, `lib/api/hooks.ts`). Antes, quem ia da Cotação à capa em menos de 30 segundos via a trilha de antes. Desconsiderar e reconsiderar entram como "Cotação de Preço Alterada", com o motivo no comentário. Retirar entra como "Cotação de Preço Retirada", com a nota do servidor no comentário (§160): antes a tela descartava essa ação, e a retirada não aparecia na trilha.
- **Chave do item.** `chaveDoItem`, que liga o item do DFD ao da pesquisa no painel de valor, segue a chave do servidor caractere a caractere: o espaço rígido não é espaço, e o acento não é normalizado. Com a regra antiga a tela juntava dois itens que o servidor mantém separados.
- **Servidor mais novo que a tela** (`valorConhecido`, `lib/api/procurement-client.ts`). O tipo de fonte que a tela não conhece vira "Outra fonte", sem presumir inciso. A pendência que ela não conhece vira "Pendência na pesquisa de preços", com o item sem preço e sem subtotal. A forma de cálculo que ela não conhece não vira a não declarada: o cliente guarda os números do servidor e marca `formaDesconhecida`, no preço de referência e na estimativa do processo. As telas leem a marca como forma declarada, sem nome:
  - **Cotação:** mostra o preço apurado, a quantidade, o total de cada item e o total do servidor, sem o rótulo da forma e sem "Declare a forma de cálculo abaixo para apurar o preço de referência.". No "Preencher", a memória abre com "Os preços de referência foram apurados pela forma de cálculo declarada no processo, na forma do Art. 23 da Lei nº 14.133/2021:", sem a frase que a estimativa relê.
  - **Painel de valor:** usa o preço apurado, não pede a declaração e diz "N de M itens com preço apurado na pesquisa", sem o parêntese da forma. Na memória do "Preencher", a origem do item apurado é "preço apurado de N preço(s) considerado(s)".
  - **Capa:** o "Apurado na pesquisa" não diz "Forma de cálculo não declarada", e a linha "Estimativa de valor" diz "Forma de cálculo declarada", com a fonte quando há (`resumoDaEstimativa`, `lib/dominio/estimativa.ts`).
  - **Estimativa do Processo** (`components/documentos/estimativa-do-processo.tsx`): o campo Forma de Cálculo mostra "Forma declarada no processo", sem a opção "Selecione a forma de cálculo...", com a linha "Esta versão da tela não conhece a forma de cálculo declarada no processo. Recarregue a página para atualizar.". Média, mediana e menor preço seguem na lista: escolher uma delas grava a escolha, e a linha sai. A forma antiga, escrita no texto da seção, não é gravada por cima da do processo. Com o processo encerrado, o bloco diz "Forma de cálculo declarada", e não "não declarada".
  - **Gravar a fonte não apaga a forma:** o cliente guarda o código da forma como o servidor mandou (`estimativa.formaNoServidor`) e o reenvia quando só a fonte de pesquisa é gravada (`useDeclararEstimativa`, `lib/api/hooks.ts`). Vale para a fonte escolhida ou digitada no painel de valor e para a fonte antiga do texto da seção, que a tela grava sozinha quando o processo ainda não tem fonte. Escolher média, mediana ou menor preço, ou tirar a forma, grava a escolha.
- **"Reabrir Processo" na página do processo** (`components/processos/reabertura-do-processo.tsx`). A rota `POST /procurement-processes/{id}/reopening` e o `useReabrirProcesso` existiam sem tela: a Cotação e as manifestações mandavam reabrir, e a capa só dizia "Processo encerrado.".
  - **Onde aparece:** com o processo encerrado, o cartão "Reabrir Processo" fica no lugar do cartão "Encerrar Processo". Ele tem a âncora `reabrir-processo` (`ANCORA_DA_REABERTURA`), que o link "Abrir o Processo" da Cotação usa.
  - **Quando não aparece:** com o processo em andamento, e no processo arquivado, revogado ou anulado por decisão da autoridade, que não reabre (ADR-125 do back-end). O processo encerrado depois de um retorno para saneamento reabre.
  - **O que pede:** a janela "Reabrir Processo" pede o "Motivo da Reabertura", obrigatório, com até 500 caracteres, contados sem os espaços das pontas, que não são enviados. Sem motivo que sirva, "Confirmar Reabertura" fica desabilitado e a tela diz o que falta. O motivo digitado e não enviado volta depois de atualizar a página (§150).
  - **O que grava:** a reabertura, com o motivo. O processo volta a ser editado, a tela avisa "Processo reaberto." e a trilha mostra "Reabertura" com o motivo. A recusa do servidor fica na janela, com o motivo digitado, e manda reler o processo e a trilha: se outra pessoa já o reabriu, a capa passa a mostrá-lo aberto. `useReabrirProcesso` grava no cache o processo que o servidor devolveu: a capa, a Cotação e os documentos o mostram aberto sem a nova consulta.
- **Encerrar com pendências** (`components/processos/encerramento-com-pendencias.tsx`). A justificativa ganha o teto do servidor: 500 caracteres, contados sem os espaços das pontas, que não são enviados. A janela conferia só o campo em branco, e acima do teto o servidor recusava com 400.
  - **O que a janela diz:** em branco, "Obrigatória. Fica registrada na trilha do processo, com autor e data.". Preenchida, "N de 500 caracteres. Fica registrada na trilha do processo, com autor e data.". Acima do teto, "A justificativa tem até 500 caracteres, e esta tem N.", e "Encerrar mesmo assim" fica desabilitado.
  - **Cache:** `useEncerrarProcesso` grava no cache o processo que o servidor devolveu, como a reabertura, e a recusa do servidor também manda reler o processo e a trilha. Só invalidar deixava "Encerrar Processo" habilitado na capa entre a resposta e a nova consulta.
- **Revê** a §74 (a plataforma só apontava o preço destoante, e a seção 3 citava o § 2º), a §138 (a tela mostrava a conta pela média, como referência) e a §153 (a forma de cálculo `null` voltava à média).
- **Regressão:** com item na demanda e sem preço coletado, a Cotação segue com "Nenhum preço coletado. Registre-os em Preços Coletados.", o painel de valor com a estimativa preliminar dos DFDs e a capa com "Nenhum item pesquisado". No painel de valor, a frase "sem pesquisa na Cotação" passa a "sem preço apurado na Cotação", e a contagem dos itens passa a ser por item consolidado. O preço gravado antes, sem o tipo da fonte, é classificado pelo servidor na leitura. O texto já salvo nas seções não muda. O processo com preços e sem forma declarada deixa de mostrar o total pela média: fica na estimativa preliminar até a declaração. O processo em andamento não mostra "Reabrir Processo". Encerrar sem pendência segue como antes, sem janela. Com pendência, a justificativa de até 500 caracteres é aceita como antes.
- **Decisões do usuário** em 20/12/2026, sobre o estudo de 19/12/2026: corrigir as nove lacunas antes de qualquer busca em base pública (etapa 0 do plano da cotação); desconsiderar é decisão do servidor, com motivo, e não espera outra pessoa.
- **Decisão da etapa**, tomada por recomendação na revisão de 22/12/2026: a página do processo ganha "Reabrir Processo", com motivo obrigatório, porque o aviso da Cotação manda reabrir e nenhuma tela chamava a rota.

## 167. O QR e o código de verificação saem da página da GovPro e das telas (22/12/2026)

- **O que era.** O carimbo dos documentos gerados trazia um código de verificação e um QR para `https://govpro.com.br/?documento={código}` (§128), e nenhuma página confere o código. A página da GovPro anunciava os dois: a folha desenhada da vitrine tinha o QR e "Código de verificação" no carimbo, a identificação dizia "Carimbo com código e QR Code" e "O código é derivado do conteúdo da versão", e o código aparecia em "Tudo Documentado" e em "Transparência e Rastreabilidade". O despacho de resposta e a sugestão de arquivamento mostravam o código ao lado de cada versão gerada.
- **Agora** (ADR-146 do back-end):
  - **Folha da vitrine** (`components/landing/folha.tsx`): o carimbo é o que o arquivo imprime, com PROCESSO, DOCUMENTO, VERSÃO DE e a nota "Elaboração assistida", sem QR e sem código.
  - **Textos da página** (`lib/landing/conteudo.ts`): "Carimbo com processo, documento e versão"; "Qualquer alteração gera uma versão nova, com número e data impressos na tarja e no carimbo."; "Processo e versão identificados em cada documento"; "Trilha de auditoria e histórico de versões.".
  - **Telas:** a linha de cada versão do despacho de resposta e da sugestão de arquivamento mostra quem gerou, quando e os arquivos, sem o código.
  - **API e modelo de tela:** `verificationCode` continua no contrato, e o cliente não o lê mais. O campo `codigo` saiu de `ArquivoDoDespacho`, o modelo de tela (`lib/types.ts`), e dos dois clientes que o preenchiam (`lib/api/manifestacoes-client.ts` e `lib/api/sugestao-de-arquivamento-client.ts`).
- **Regressão:** o endereço `?documento=` continua abrindo a página da GovPro, para os documentos já baixados com QR (§128, `docs/dominio-proprio.md`). A marca d'água, a tarja e a assinatura de quem elaborou seguem na página como antes.
- **Decisão do usuário** em 20/12/2026: "Tirar QR e código".

## 168. O aviso de cadastro sem CPF não manda mais ao coordenador (22/12/2026)

- **O que era.** Em Responsável pela Elaboração, com "Eu Mesmo" e o cadastro sem CPF, a tela dizia "Seu cadastro não tem CPF. Peça ao coordenador para completá-lo, ou informe outra pessoa.". O aviso mandava o servidor esperar outra pessoa.
- **Agora** (ADR-151 do back-end): o aviso diz "Seu cadastro não tem CPF. Escolha Pessoa Externa e informe seu nome e CPF." (`components/documentos/elaboracao-do-documento.tsx`). A opção já existia no mesmo bloco, com os campos de nome e CPF. Nenhuma rota nova: a conferência no servidor mostrou que o CPF só falta na conta ainda não ativada, e é o próprio servidor que o informa ao ativar.
- **Regressão:** com CPF no cadastro, o bloco mostra o nome e o CPF mascarado, sem aviso, como antes. As três opções (Eu Mesmo, Servidor do Órgão e Pessoa Externa) não mudam.
- **Decisão do usuário** em 20/12/2026: nada manda o servidor esperar outra pessoa.

## 169. O preço importado de base pública mostra a origem e não é corrigido (22/12/2026)

- **O que muda.** O servidor da API passa a importar preço do Compras.gov.br para a pesquisa, com a cópia do registro e a conferência do resultado da compra (ADR-153 do back-end, etapa 1 do plano da cotação). A coleta importada chega com `origin`; a digitada, sem.
- **A linha do preço importado** (`components/documentos/paineis-da-cotacao.tsx`, em "Preços Coletados"):
  - **Origem:** a base, o órgão comprador com a UF, "resultado em" com a data e o link "Ver a compra", que abre a página pública em outra aba.
  - **Conferência**, como o servidor mandou: "Conferida", "Não conferida" (a fonte não respondeu ou não tem a compra) ou "Resultado cancelado na fonte". A tela não confere nada por conta própria.
  - **"Preço alterado depois da importação"** quando o preço gravado deixou de ser o do registro copiado.
  - **Sem "Corrigir".** O preço é o do registro: sai do cálculo em "Desconsiderar", com o motivo, ou da pesquisa em "Retirar". O servidor recusa a correção com 400.
- **Prazo de um ano.** No preço importado conta a data do resultado da compra, e a etiqueta diz "Resultado há mais de um ano". A data da coleta é a hora em que a plataforma consultou a base, e diria que todo preço importado é novo (`dataQueConta`, em `lib/dominio/coleta-de-preco.ts`). No preço digitado nada muda.
- **Cliente** (`lib/api/procurement-client.ts`): `ColetaDePreco` ganha `origem`, ausente no preço digitado. O estado de conferência e a base que a tela não conhece não quebram a linha: o estado é lido como não conferida, e a base aparece como "Base pública". O link que não é `https` não vira link.
- **Fora desta etapa:** o botão de buscar preços, a lista de candidatos, a importação pela tela e o botão de conferir de novo são da etapa 2. Hoje a importação só acontece pela API.
- **Regressão:** a linha do preço digitado segue igual, com "Corrigir", "Desconsiderar" e "Retirar"; com o processo encerrado nenhuma linha tem botão de alterar, e a origem continua à vista.
- **Decisão do plano** (20/12/2026): preço de base pública entra com a prova de origem; o que a tela mostra nesta etapa foi fixado no desenho da etapa 1, de 22/12/2026.

## 170. Busca assistida: o servidor monta a cesta sem digitar preço (22/12/2026)

- **O que muda.** "Preços Coletados" ganha o botão **Buscar Preços**, ao lado de "Registrar Preço" (ADR-154 do back-end, etapa 2 do plano da cotação). A busca abre dentro da seção (`components/documentos/busca-de-precos.tsx`), sem janela por cima.
- **Código do catálogo.** A busca é por código. Começa pelo que a demanda informou; sem ele, pelo do preço importado mais recente do item; sem os dois, a tela mostra as **sugestões** do servidor da API, com quantos preços cada código tem na base em 12 meses, e o que tem preço vem primeiro. Dá para procurar com outras palavras ou digitar o código. O código escolhido **não é gravado no item**: a cotação não altera a demanda.
- **Sugestão que se completa sozinha.** A base pública leva até 40 segundos para dizer o uso de uma família de material pela primeira vez. O servidor da API responde em segundos com o que já tem e avisa (`usagePending`); a tela mostra "A base pública ainda está respondendo" e relê a sugestão a cada 4 segundos, até 20 vezes, sem recarregar. As regras ficam em `intervaloDaSugestao`.
- **Filtros:** UF do órgão comprador, período (12, 6 ou 3 meses; a IN SEGES/ME nº 65/2021, Art. 5º, I, conta um ano) e esfera.
- **Candidatos.** A tela pede até 500 e mostra 50 por vez. Cada linha tem o preço, a unidade da fonte, o órgão, a data do resultado, a descrição e as marcas que o servidor da API deu (quantidade 1, maior desconto, unidade diferente e as demais). O que tem impedimento, ou já está na pesquisa, não pode ser marcado.
- **Marcas da IA** (ADR-150 do back-end). Depois de mostrar os candidatos, a tela pede as marcas dos que estão à vista, um lote por vez: compatível, duvidoso ou incompatível, com o motivo. **A marca não impede a importação.** IA desligada, sem resposta ou com o limite da entidade esgotado: a tela diz a frase do servidor, não pede de novo naquela busca, e a busca e a importação seguem.
- **Importação em lote.** O servidor marca os preços e importa. A tela manda 10 por pedido, um pedido por vez, e conta o resultado: quantos entraram, quantos o servidor recusou (com o motivo de cada um) e se a importação parou no meio. Nenhum preço é digitado.
- **Unidade diferente da do item.** Só entra com a declaração de equivalência, uma por importação, que diz as unidades. A plataforma não converte.
- **Reconferir.** A linha do preço importado "Não conferida" ganha o botão que refaz a conferência do resultado da compra. O conferido e o cancelado não têm.
- **Processo encerrado:** sem "Buscar Preços" e sem "Reconferir".
- **A triagem não depende do observador da tela.** A tela pede as marcas dentro de um efeito, e o modo estrito do React desmonta e monta a tela logo depois: o observador do TanStack que pediu deixava de ouvir a resposta e a frase "A IA está marcando os candidatos..." não saía mais (achado na homologação local). `useTriarPrecos` devolve a promessa do pedido e lê o "em curso" da fila de envios do processo (`useIsMutating`), o que também faz a busca seguinte esperar a triagem da anterior.
- **A tela não afirma zero sobre o que não leu.** Sem candidato e com a base sem responder, o resumo não diz "0 preços encontrados" (`contagemDaBusca`).
- **Estados cobertos:** fonte fora do ar ou lida pela metade (a frase do servidor, e o preço digitado segue), nenhum preço para o código, mais candidatos do que a tela traz, catálogo ainda não carregado, sugestão em erro e recusa da busca.
- **Onde fica:** cliente em `lib/api/busca-de-precos-client.ts`, regras da tela em `lib/dominio/busca-de-precos.ts`, hooks em `lib/api/hooks.ts`. `OrigemDaColeta` ganha o código e o tipo do catálogo.
- **Regressão:** o preço digitado, a correção, desconsiderar e retirar seguem iguais; "Registrar Preço" continua ao alcance com a busca aberta.
- **Fora desta etapa:** o relatório com as origens (etapa 6). A busca por texto nas compras, sem código, veio no §171.

## 171. Busca por texto nas compras do PNCP, na mesma tela (23/12/2026)

- **O que muda.** "Buscar Preços" ganha dois caminhos, escolhidos no alto da busca (ADR-156 do back-end, etapa 3 do plano da cotação): **Pelo Código do Catálogo**, que é o do §170 e segue igual, e **Pelo Texto, no PNCP**, que procura nas compras de qualquer ente publicadas no PNCP. O caminho do código continua sendo o que abre.
- **Por quê.** Pelo código só aparece o que passou pelo Compras.gov.br. A compra de município e de estado que publica no PNCP sem CATMAT nem CATSER ficava de fora.
- **Texto da busca.** Começa pela descrição do item e pode ser trocado. Sem texto, o servidor da API usa a descrição. Ele lê os primeiros 300 caracteres e até 8 palavras. Enter no campo busca.
- **Filtros:** tipo do item (material ou serviço), UF, período e esfera, os mesmos do §170.
- **Ordem.** Vêm primeiro os preços que têm todas as palavras; entre eles, os mais próximos da entidade; entre eles, os mais recentes. A ordem é do servidor da API: a tela não reordena.
- **Quando a busca afrouxa.** Com menos de 10 preços com todas as palavras, o servidor aceita os que têm parte delas. A tela avisa e marca cada candidato que tem menos ("2 de 3 palavras"): a descrição precisa ser conferida.
- **Município de referência.** A proximidade é medida do município da entidade. **Quem está buscando informa e troca**, na própria busca, sem esperar outra pessoa: procura pelo nome e escolhe na lista do IBGE. Vale para a entidade toda. Sem ele a busca funciona igual, só não ordena por distância, e a tela convida a informar. Ao trocar, a busca em tela é relida.
- **Candidatos.** A mesma lista do §170, com o que a busca por texto acrescenta: a etiqueta de proximidade (mesmo município, mesma UF, mesma região), o órgão com o município e o link **Ver a compra**, que abre a página da compra no PNCP em outra aba.
- **Importação.** Igual à do §170, 10 por pedido, sem consulta guardada: o recorte é o índice. O servidor da API confere cada preço no PNCP antes de gravar. O cancelado e o que mudou de preço voltam como recusa, com a frase dele. O PNCP fora do ar não impede: o preço entra como "Não conferida" e ganha o botão Reconferir.
- **Marcas da IA.** As mesmas, pedidas pelos registros do índice. IA desligada ou com o limite esgotado não trava.
- **Índice sem carga.** A tela mostra a frase do servidor e não afirma "nenhum preço". A busca pelo código e o preço digitado seguem.
- **Preço importado.** A linha em Preços Coletados mostra "PNCP" como base. O código de catálogo de um preço do índice não vira o código proposto do item: pode ser de outro catálogo.
- **Onde fica:** `buscarPrecosPorTexto`, `importarPrecosDoIndice`, `triarPrecosDoIndice` e o município de referência em `lib/api/busca-de-precos-client.ts`; as regras da tela em `lib/dominio/busca-de-precos.ts`; os hooks são os do §170, que escolhem o caminho pela presença do código nos filtros e da consulta na importação.
- **Regressão:** o caminho do código, as sugestões, a importação, a triagem e Reconferir seguem iguais. `OrigemDaColeta.compra` passa a poder ser nula.
- **Fora desta etapa:** filtro por município e referência diferente por busca.

## 172. Análise guiada da cotação: a norma do órgão, a conferência em três níveis e os oito elementos (23/12/2026)

- **O que muda.** A Cotação passa a conferir a pesquisa de preços pela norma que vale no processo, e a versão final só sai com a pesquisa conferida (ADR-157 do back-end, etapa 4 do plano da cotação, parte A). Quem confere é o servidor da API: a tela mostra o que ele achou e grava as justificativas.
- **Por quê.** A IN 65/2021 é federal. O município só a segue se a adotou, se tem regulamento próprio ou se o processo usa recurso da União. A tela cobrava "menos de três preços" de todo órgão, e a justificativa ficava num colchete do texto, sem registro.
- **Norma da entidade.** Em Normas do Órgão, o quadro **Pesquisa de Preços** fica no alto: IN 65/2021, norma do órgão (uma das cadastradas e em vigor, com mínimo de preços, prazos e aprovação) ou só a Lei nº 14.133/2021. Todo servidor lê; só a coordenação troca. Sem escolha vale a IN 65. A norma escolhida que foi revogada deixa de valer, e o quadro avisa.
- **Recurso da União.** A seção do preço de referência mostra a norma do processo e pergunta se há recurso da União por transferência voluntária. Com "sim", vale a IN 65. A resposta é gravada na hora e pode ser desfeita.
- **Três níveis, nada espera outra pessoa.** O que **trava** se corrige no dado (item sem preço, preço sem comprovante, forma de cálculo não declarada, teto da mediana com preço só de painel). O que **pede justificativa** ganha um campo na seção onde aparece, gravado na hora, com autor e data, e vai à trilha (abaixo do mínimo, destoante mantido, sem fonte prioritária, escolha dos fornecedores). O que só **avisa** não impede nada (dispersão alta, preço antigo).
- **Onde cada achado aparece.** Fontes: fonte prioritária, escolha dos fornecedores e prazos. Preços Coletados: item sem preço e comprovante. Análise Crítica: mínimo, destoante e dispersão. Preço de Referência: teto do painel e o achado de regra que a tela ainda não conhece.
- **Coeficiente de variação.** A Análise Crítica ganha a coluna, com o número do servidor. Acima de 25% a seção do preço de referência sugere a mediana; abaixo, a média. É sugestão: quem declara é o servidor do órgão.
- **Textos das seções.** "Preencher com dados do processo" escreve a justificativa gravada no lugar do colchete. Quando a norma pede aprovação da autoridade para o item abaixo do mínimo, a Análise Crítica termina com a linha "De acordo" para assinatura. A geração não espera por ela.
- **Etapa final.** A Cotação mostra a **Conferência da Pesquisa de Preços** com os oito elementos do art. 3º da IN 65 (conferido, pendente ou não se aplica) e a lista do que falta. Com pendência, "Finalizar e Gerar" trava e diz por quê, também para o leitor de tela. Vale para a v1 e para as versões novas. A Cotação com versão 0 feita fora não passa pela conferência.
- **Sem a conferência.** Se a consulta falha, as seções mostram os avisos de antes, a etapa final avisa e deixa gerar: o servidor da API recusa com a lista do que falta.
- **Processo encerrado.** As justificativas ficam só para leitura e a pergunta da União trava, com o motivo.
- **Onde fica:** `lib/api/conferencia-da-pesquisa-client.ts`; as frases e o formulário em `lib/dominio/conferencia-da-pesquisa.ts`; os hooks `useConferenciaDaPesquisa`, `useJustificarRegraDaPesquisa`, `useResponderRecursoDaUniao`, `useNormaDaPesquisa` e `useTrocarNormaDaPesquisa`; as telas em `components/documentos/conferencia-da-pesquisa.tsx` e `components/normas/norma-da-pesquisa.tsx`.
- **Regressão:** a coleta, a busca, a forma de cálculo e o preço de referência seguem iguais. A conferência é relida sempre que o preço de referência é relido. Muda um comportamento: a Cotação nascida na plataforma que concluía sem preço não conclui mais.
- **O que foi gravado vale na hora.** Duas falhas apareceram na homologação com dados reais e viraram teste. A leitura da conferência que saiu antes da gravação e voltava depois cobria a justificativa recém-gravada: a gravação agora cancela a leitura em voo antes de pôr a resposta na tela, e o mesmo vale para a troca da norma. E o painel só lia a conferência dentro do clique de preencher, então não era redesenhado quando ela mudava: agora lê ao desenhar. O texto pedido logo depois de salvar já sai com a justificativa.
- **Fora desta parte:** a correção pelo IPCA-E e o quadro dos comprovantes com SHA-256 (parte B, §173); os motivos prontos da escolha de fornecedores (etapa 5).

## 173. Atualização do preço importado pelo índice e anexo dos comprovantes (23/12/2026)

- **O que muda.** O preço importado de base pública de mês anterior ao da pesquisa passa a entrar no cálculo atualizado pelo índice do processo, com a memória da conta, e a Cotação ganha o anexo dos comprovantes (ADR-158 do back-end, etapa 4 do plano da cotação, parte B). A conta e o anexo são do servidor da API: a tela mostra e escreve o que ele mandou.
- **Por quê.** A Lei nº 14.133/2021, art. 23, § 1º, I e II, manda considerar a atualização dos preços de sistema oficial e de contratação similar. Sem ela, o preço de meses atrás puxa a referência para baixo. E a IN 65/2021, art. 3º, pede os documentos que dão suporte a cada preço.
- **Índice do processo.** A seção do preço de referência mostra **Índice de Atualização** quando há preço de base pública de mês anterior ao da pesquisa: IPCA-E (padrão), IPCA, INPC ou sem atualização. A troca vale na hora, refaz o preço de referência e vai à trilha. Sem preço que o índice alcance o campo não aparece, porque a escolha não mudaria número nenhum.
- **Só o preço importado.** O preço digitado não tem a data do preço na fonte, então não é atualizado. O mês final é o da coleta mais recente, limitado ao último mês que o IBGE publicou.
- **Dispensa com justificativa.** "Sem atualização" pede a justificativa na própria seção, gravada na hora, e a versão final sai com ela. Nada espera outra pessoa. Quando o índice do mês do preço ainda não saiu, a seção só avisa e o valor entra como veio da fonte.
- **Onde aparece.** Preços Coletados: a linha do preço diz o índice, os dois meses, o valor atualizado e o fator. Série de preços (seção 3): a tabela ganha a coluna "Valor atualizado" quando algum preço foi atualizado. Análise Crítica: o destoante é dito pelo valor que entrou na série. Memória de cálculo (seção 5): depois do total, a tabela da atualização com valor coletado, mês e número-índice de cada ponta, fator e valor atualizado, e a justificativa da dispensa quando houver.
- **Anexo dos comprovantes.** A prévia da etapa final e o texto de cada versão terminam com "Anexo: Comprovantes dos Preços": cada preço com a fonte, a data, o endereço do registro e o SHA-256 da cópia guardada ou do arquivo anexado. O anexo não tem número de seção e não é editável. Não traz CPF nem CNPJ do fornecedor.
- **Documento relido com a pesquisa.** Registrar, corrigir, retirar, desconsiderar um preço ou anexar comprovante manda reler a Cotação aberta: o anexo muda e, com versão já gerada, o aviso de que o documento mudou desde ela aparece.
- **Processo encerrado e servidor mais novo.** Com o processo encerrado, ou com índice que esta versão da tela não conhece, o índice só é lido, pelo nome que o servidor mandou.
- **Onde fica:** `declararIndiceDeAtualizacao`, `AtualizacaoDoPreco` e `AtualizacaoDaReferencia` em `lib/api/procurement-client.ts`; `useDeclararIndiceDeAtualizacao` em `lib/api/hooks.ts`; as frases em `lib/dominio/pesquisa-de-precos.ts` (`fraseDaAtualizacao`, `valorNaSerie`, a memória em `textoDoPrecoDeReferencia`); o campo em `components/documentos/paineis-da-cotacao.tsx`; o anexo em `lib/api/authoring-client.ts` (`ANEXO_DOS_COMPROVANTES`) e na prévia de `components/documentos/etapa-final.tsx`.
- **Regressão:** sem preço importado de mês anterior, a tela, os textos e os números são os de antes. O texto das versões passa a respeitar o número de título que o servidor manda, o que já valia na prévia do documento em elaboração.

## 174. Pesquisa direta com fornecedores: o pedido, o ofício e o desfecho na seção das fontes (23/12/2026)

- **Contexto.** A pesquisa direta (Art. 23, § 1º, IV) pede solicitação formal a pelo menos três fornecedores, a justificativa da escolha e a relação de quem não respondeu. A tela só tinha o preço digitado. Regra do produto: nada espera outra pessoa. Contrato do back-end: ADR-159.
- **Onde fica.** Quadro "Pesquisa Direta com Fornecedores" em Fornecedores e Fontes Consultadas (`components/documentos/pesquisa-direta.tsx`), no topo da seção e presente mesmo sem preço coletado: a pesquisa direta começa antes do primeiro preço, e com dezenas deles a lista das fontes empurraria o quadro para longe.
- **Pedido.** Um por fornecedor. O formulário nasce com todos os itens marcados e sete dias para responder; do segundo em diante repete itens, prazo e condições do anterior, para as propostas serem comparáveis. O motivo da escolha é de marcar, com campo livre.
- **Ofício.** Baixado em PDF ou DOCX. A tela diz que a plataforma não envia: o servidor envia e registra a data e o meio.
- **Sugerir Fornecedores.** Vencedores de compras parecidas no PNCP, por item. "Usar" preenche o nome, o CNPJ e o motivo "Já forneceu à Administração Pública", que o servidor pode trocar. Quem já tem pedido aparece marcado.
- **Ações pela situação.** Não enviado: registrar envio, corrigir, excluir. Aguardando: registrar resposta, não respondeu (ou declinou), desfazer envio. Sem resposta: registrar a resposta que chegou depois, ou desfazer. Respondido: os preços estão em Preços Coletados, e a tela diz que é preciso retirá-los de lá para refazer. Processo encerrado: só baixar.
- **Prazo.** "Não respondeu" vale com o prazo correndo. O vencido ganha a etiqueta "Prazo Vencido" e o aviso da conferência, sem travar.
- **Proposta.** Preço por item, com o item não cotado em branco, data, quem assina, CNPJ ou CPF e o arquivo. O botão diz o que falta. O digitado volta depois de atualizar a página (§150); só o arquivo é escolhido de novo.
- **Conferência e texto.** `DIRECT_FEWER_THAN_THREE` e `REQUEST_WITHOUT_OUTCOME` aparecem no próprio quadro. O texto da seção cita os pedidos enviados, o motivo de cada escolha e quem não mandou proposta. A revisão mostra o anexo da pesquisa direta antes do dos comprovantes (`ANEXOS_DA_COTACAO`).
- **Fora desta decisão:** enviar e-mail pela plataforma, portal do fornecedor, cadastro de fornecedores e leitura automática da proposta.

## 175. Valor da contratação único, orçamento sigiloso, exemplos no ETP e comparação com o PCA (23/12/2026)

- **Contexto.** A capa, a dotação e os documentos liam valores diferentes, e a tela não tinha onde declarar o orçamento sigiloso do Art. 24. Contrato do back-end: ADR-160 (etapa 6 do plano da cotação).
- **Um valor só.** `useValorDaContratacao` lê o valor que o servidor da API conta: o da pesquisa completa, senão o declarado. A capa marca qual dos três vale com a etiqueta "Vale nos Documentos". A cobertura da dotação, na capa e na seção, usa esse valor. "Adotar" continua, e concluir a Cotação adota sozinho.
- **Valor desatualizado.** O aviso de coerência que já existe mostra a seção que cita o valor antigo. Mudar preço, forma de cálculo, índice ou demanda manda reler os avisos.
- **Orçamento sigiloso.** Quadro na capa, abaixo dos valores (`components/processos/orcamento-sigiloso.tsx`): público por padrão; tornar sigiloso pede a justificativa, que fica nos autos. Dá para corrigir e desfazer. Ninguém aprova. Processo encerrado só lê. O texto lembra que no julgamento por maior desconto o valor precisa constar do edital.
- **TR, edital e aviso com sigilo.** Uma linha no alto do editor pede para não citar valores. "Preencher com dados do processo" escreve o art. 24 no lugar da memória de cálculo, e a dotação sai sem o montante. A prévia mostra o bloco que a versão leva (`BLOCOS_DEPOIS_DAS_SECOES`). Se o texto citar o valor, o servidor recusa e diz a seção.
- **A minuta do contrato** vai anexa ao edital: o editor lembra de não citar o valor estimado e a dotação sai sem o montante. Ela não ganha o bloco, porque o contrato assinado leva o valor da proposta vencedora.
- **O arquivo do edital** não sai com TR feito antes do sigilo nem com minuta que cita o valor. O servidor da API recusa e a tela mostra quais versões refazer.
- **ETP e Cotação** mantêm o valor: ficam nos autos.
- **Exemplos no ETP.** O estudo de mercado ganha "Inserir Contratações de Outros Órgãos" quando a pesquisa importou preço de base pública. Entra no fim do texto, com desfazer.
- **PCA.** O painel do inciso II mostra o previsto, o valor da contratação e a diferença em reais e em porcentagem. Só informa. Sem valor no plano, diz isso.
- **Onde fica:** `lib/api/valor-da-contratacao-client.ts`, `lib/dominio/orcamento-sigiloso.ts` e os hooks `useValorDaContratacao`, `useOrcamentoSigiloso`, `useDecidirOrcamentoSigiloso` e `useExemplosDeMercado`.
- **Regressão:** sem sigilo e sem pesquisa completa, os textos e os números são os de antes.

## 176. Fontes complementares: Banco de Preços em Saúde, fonte publicada guiada e teto da CMED (23/12/2026)

- **Contexto.** Saúde e obras têm fontes próprias, e o preço de tabela, de mídia ou de sítio entrava só com o rótulo do inciso, sem dizer de que tabela, mês ou página veio. Contrato do back-end: ADR-161 (etapa 7 do plano da cotação).
- **Banco de Preços em Saúde.** Terceiro caminho de "Buscar Preços em Base Pública". É a busca por código com outra base: usa o CATMAT, só tem material e mostra a data da compra. O tipo do código some, as sugestões trazem só material e sem a contagem de preços, que é do Compras.gov.br. A compra por ordem judicial vem marcada.
- **SINAPI, SICRO e outras tabelas** não têm consulta pública estável: o registro é manual e guiado (`components/documentos/fonte-publicada.tsx`). Cada tipo pede o seu: código, UF, mês e encargos na SINAPI; código, UF e mês na SICRO; nome e mês nas demais; nome da publicação na mídia; endereço completo no sítio. O botão diz o que falta.
- **Data e hora do acesso.** No sítio e na mídia, a linha e o texto da série mostram também a hora (Art. 5º, III, da IN 65/2021), e o sítio ganha o link da página.
- **Coleta antiga.** A que já existia sem a fonte identificada pode ser corrigida sem ela. A conferência avisa, sem travar.
- **Teto da CMED.** Quadro na seção do preço de referência (`components/documentos/teto-da-cmed.tsx`): o servidor copia da lista oficial o PMVG da embalagem, as unidades e a data da lista, e o servidor da API calcula o teto por unidade. Preço apurado acima dele pede justificativa. É opcional: a tela não sabe quais itens são medicamento. Com o processo encerrado, só mostra.
- **Preço por fração de centavo.** O preço de uma unidade abaixo de R$ 1,00 leva até quatro casas (`formatPrecoUnitario` e `MoneyInput unitario`); de R$ 1,00 em diante, duas. Subtotais e totais seguem em centavos. As casas são as do servidor da API: a tela mostra e envia o que ele grava.
- **Onde fica:** `lib/dominio/fonte-publicada.ts`, `lib/dominio/teto-da-cmed.ts`, `lib/api/conferencia-da-pesquisa-client.ts` e os hooks `useGravarTetoDaCmed` e `useRetirarTetoDaCmed`.
- **Fora desta decisão:** importar a planilha da CMED, ler as planilhas da SINAPI e da SICRO e capturar a página do sítio. O comprovante segue como anexo da coleta.
- **Regressão:** preço de R$ 1,00 em diante, busca por código e busca por texto ficam como antes.

## 177. Avisos de toda mudança de dado e o valor da pesquisa em toda conferência (23/12/2026)

- **Contexto.** O aviso de coerência só nascia de objeto, modalidade, valor, secretaria e item retirado. A dispensa era conferida com o valor do cadastro, mesmo com a pesquisa pronta. Contrato do back-end: ADR-162 (etapa 8A do plano da cotação).
- **"Ir para a Seção"** em cada aviso de coerência da etapa "Revisão e Geração". O editor abre a seção, e o aviso continua acima do texto até ele ser corrigido.
- **Os avisos são relidos** quando muda o DFD, a dotação ou a solução escolhida. A mudança do valor relê também o limite da dispensa e o painel de caminhos.
- **A conferência da dispensa diz de onde vem o valor**: "O valor da pesquisa de preços, R$ 300.000,00, ultrapassa o limite". Sem pesquisa completa, a frase fica como era.
- **A capa mostra o valor que vale nos documentos**: com a pesquisa completa, o "Valor Estimado" é o dela, com "Da pesquisa de preços" abaixo. Na edição, o campo segue sendo o declarado.
- **O painel de caminhos diz "Valor da contratação"**, no lugar de "Cadastro".
- **Os nomes dos dados novos vêm prontos da API**: a tela não os traduz.
- **Regressão:** nenhum botão trava, e quem não corrige marca "Ciente", como antes.

## 178. O que um documento já diz é reaproveitado nos outros (23/12/2026)

- **Contexto.** A solução escrita no ETP era digitada de novo no TR, no edital e no contrato, e nada avisava quando ela mudava. Contrato do back-end: ADR-163 (etapa 8A do plano da cotação).
- **"Preencher com" ganha as seções dos outros documentos**, com o documento e a versão: "ETP, versão 2: Descrição da Solução". O mapa de qual seção alimenta qual é do servidor da API. O texto entra ao fim, com "Desfazer". O que já está na seção não é oferecido de novo.
- **A gravação leva de onde o texto veio.** Até salvar, a origem fica no rascunho local junto com o texto; "Desfazer" devolve as origens de antes.
- **A origem mudou:** uma linha acima do texto e na etapa "Revisão e Geração", com o antes e o agora (`components/documentos/origens-da-secao.tsx`). "Trazer de Novo" troca só o trecho antigo, ou acrescenta ao fim se ele já foi mudado; "Manter o Texto" encerra o aviso e fica na trilha. Nada muda sozinho e nada trava.
- **A IA lê as mesmas seções.** As fontes do rascunho dizem quais. Aceito o texto, a mudança da origem também avisa ("A origem lida pela IA mudou"), sem "Trazer de Novo": o texto é da IA, e o caminho é redigir de novo ou manter.
- **Orçamento sigiloso:** o servidor da API não oferece a origem que diz o valor ao documento que vai aos fornecedores.
- **Onde fica:** `lib/dominio/reaproveitamento.ts`, `lib/api/reaproveitamento-client.ts` e os hooks `useOrigensDaSecao`, `useOrigensMudadas` e `useManterTextoDaOrigem`.
- **Regressão:** processo sem outro documento escrito mostra o editor como antes.

## 179. Conferência do Processo: onde os documentos não dizem a mesma coisa (23/12/2026)

- **Contexto.** O TR com 12 meses de vigência e o contrato com 24, desde o começo, não avisavam ninguém: o aviso de coerência só nasce de uma mudança. Contrato do back-end: ADR-164 (etapa 8A do plano da cotação).
- **Na capa, acima dos documentos,** uma linha por assunto: "Vigência do contrato: TR: 12 meses · Contrato: 24 meses". "Ver e Resolver" abre a frase de cada um e o atalho da seção. O que compara e o que diverge é do servidor da API; a tela não calcula.
- **Na etapa "Revisão e Geração",** as mesmas linhas, só as de que o documento participa. O atalho do próprio documento troca de seção sem sair do editor.
- **Corrigir ou justificar.** O texto corrigido tira a linha. A justificativa tem dois motivos prontos, que podem ser completados, e deixa a linha verde. Em branco, ela sai e a divergência reabre. Nada trava.
- **Sem divergência,** a capa com dois ou mais documentos gerados diz que está de acordo. Com menos, não diz nada.
- **Relida a cada abertura e a cada mudança de dado**: a chave fica dentro dos avisos do processo, que já são relidos em todas elas.
- **Onde fica:** `components/processos/conferencia-do-processo.tsx`, `lib/api/conferencia-client.ts` e os hooks `useConferenciaDoProcesso` e `useJustificarDivergencia`.
- **Regressão:** processo sem divergência mostra a capa e o editor como antes.

## 180. As outras ações leem os documentos do processo (23/12/2026)

- **Contexto.** O ofício ao fornecedor era digitado do zero, mesmo com o local, o prazo e o pagamento escritos no TR, e o processo recomeçado não oferecia o que o anterior dizia. Contrato do back-end: ADR-165 (etapa 8A do plano da cotação).
- **O primeiro pedido de cotação nasce com as condições dos documentos:** local, prazo, pagamento e garantia. Abaixo do campo, de onde veio: `Do TR, "Pagamento". Confira.` Mudado o texto, a origem sai. Os campos das condições ocupam a largura toda, em duas linhas: a frase do TR é lida inteira. Do segundo pedido em diante valem as condições do anterior (§174), para as propostas serem comparáveis.
- **As condições são relidas a cada abertura do formulário.** Se não carregarem, ele abre em branco: nada trava.
- **O processo recomeçado oferece, em "Preencher com", o texto do anterior**, sem os valores em reais: no lugar fica "R$ [atualizar o valor]", que o aviso de marcador aponta. A gravação não leva essa origem, porque o processo encerrado não muda mais.
- **As sugestões de cláusula, a leitura da Ata e a resposta ao parecer** passam a ler os documentos no servidor da API. A tela delas não muda; a citação da resposta diz de qual seção veio.
- **Onde fica:** `lib/api/condicoes-da-compra-client.ts`, `pedidoNovo` em `lib/dominio/pesquisa-direta.ts` e o hook `useCondicoesDaCompra`.
- **Regressão:** sem documento escrito e sem processo anterior, as telas são as de antes.

## 181. A solução escolhida define o que se cota (23/12/2026)

- **Contexto.** O DFD pede toner; o ETP pode escolher pagar por página impressa. A Cotação seguia pedindo preço do toner, e só dava para escolher a solução ao registrá-la. Contrato do back-end: ADR-166 (etapa 8A do plano da cotação).
- **"Escolher Esta Solução"** em cada alternativa do ETP. A escolhida mostra "O que se Cota": os itens dos DFDs ou os dela, com a quantidade, o que substituem e a conta. Nas outras aparece só o que já foi informado.
- **Os itens são digitados ou propostos pela IA.** A proposta preenche o formulário e não grava: a pessoa confere, completa o que falta e salva. "Desfazer" devolve o que estava. Enquanto a IA lê ou a lista é salva, os campos ficam desabilitados: o digitado se perderia na resposta. Sem IA, o botão não aparece.
- **A conta é conferida no servidor da API.** O número que não vem dos DFDs aparece em "Confirme"; a conta que não fecha e o DFD que mudou depois dela, em aviso. Nada trava.
- **Quem lê preço lê `itensCotados`:** a busca de preços, o registro de preço, o pedido ao fornecedor e o painel de valor do ETP e do TR. As quantidades do ETP e a demanda consolidada seguem em `itens`, e a memória das quantidades ganha a tabela de tudo o que se compra: os itens da solução, com a conta, e os dos DFDs que continuam. Sem conseguir ler a solução, a memória não é oferecida.
- **O item substituído que já tinha preço** aparece na Cotação como "substituído na solução escolhida", e sai da memória do preço de referência. Ele está na demanda: mandar incluí-lo nela seria falso.
- **O item com preço que não se cota mais** aparece como "fora do que se cota", e a memória pede para conferir se ele ainda se compra. O rótulo antigo, "fora da demanda consolidada", mandava incluir no DFD o item que era só de outra solução, e que nenhuma secretaria pediu.
- **O pedido novo ao fornecedor marca tudo o que se cota** quando algum item do anterior saiu. A correção segue com os itens do ofício dela.
- **Na capa,** a estimativa preliminar dos DFDs não é oferecida como valor do processo quando a solução compra outra coisa: outro item, ou o mesmo em outra quantidade. A comparação é por id e quantidade, em `compraDifereDaDemanda`.
- **Onde fica:** `components/documentos/itens-da-solucao.tsx`, `lib/dominio/itens-da-solucao.ts` e os hooks `useSalvarItensDaSolucao` e `useProporItensDaSolucao`.
- **Regressão:** sem itens na solução escolhida, tudo se cota e se mostra como antes.

## 182. Atas vigentes e compras do próprio órgão na busca de preços e no ETP (23/12/2026)

- **Contexto.** O ETP avalia aderir a uma Ata ou repetir a contratação anterior, e a plataforma mandava procurar fora dela. Agora o servidor da API lê as Atas do PNCP. Contrato do back-end: ADR-167 (etapa 8A do plano da cotação).
- **Revê o §120.** Ele tirou a promessa de buscar Atas porque não havia fonte oficial consultada pelo servidor. Agora há: a busca é no índice do PNCP, sem IA. O painel da ATA segue só com a leitura do arquivo anexado e aponta para a busca.
- **"Compras Pesquisadas"** na busca pelo texto: Todas, Com Ata Vigente ou Do Meu Órgão. Com Ata não há período: vale a vigência. Do Meu Órgão não há UF, esfera nem município. Sem CNPJ informado, ou sem conseguir lê-los, a tela não afirma que o órgão não comprou.
- **CNPJs do órgão** (`components/documentos/cnpjs-do-orgao.tsx`): qualquer servidor informa, sem aprovação. As sugestões do município vêm desmarcadas. O CNPJ digitado sem "Adicionar" também é salvo.
- **As etiquetas dizem o que o PNCP diz:** "Ata vigente até", "Aceita adesão", "Não aceita adesão" ou "Adesão não informada". Com várias Atas, a data é a da que vence primeiro: até ela, todas valem. A tela nunca diz que o órgão pode aderir.
- **"Usar como Alternativa"**, só em processo com ETP, põe a compra nas Alternativas Pesquisadas, sem escolhê-la. Com mais de uma Ata, pergunta "Qual Ata?", e "Ainda não sei" vale: dá para definir depois, na mesma busca. A lista traz até 10 Atas; a que não está nela é informada pelo número, e o servidor da API confere se é da compra.
- **No ETP, "Buscar Atas e Compras Anteriores"** abre a mesma busca dentro das Alternativas Pesquisadas, sem os outros caminhos (`fixo="ATAS_E_PROPRIAS"`).
- **A alternativa que saiu de uma compra** mostra o órgão, o preço, a Ata e o que conferir (`components/documentos/origem-da-alternativa.tsx`). Os avisos vêm prontos do servidor da API, calculados na leitura. Nenhum trava. O nome do item é cortado em 80 caracteres (a especificação está no link), e o limite da adesão aparece só na linha dele, com o artigo. O aviso diz o item, e não o lote: com dois lotes para o mesmo item ele sai sem nome, e o limite da adesão fica na linha de cada lote.
- **"Editar"** em toda alternativa.
- **O preço importado de compra com Ata em vigor** ganha a etiqueta "Ata em vigor na importação" e deixa de ser marcado como antigo, como na conferência da pesquisa. O aviso de que todo o preço vem da Ata a aderir fica em Preços Coletados.
- **"Inserir Contratações de Outros Órgãos"** passa a "Inserir Contratações Semelhantes": agora podem ser também do próprio órgão.
- **Onde fica:** `lib/dominio/atas.ts`, `lib/api/atas-client.ts` e os hooks `useCnpjsDoOrgao`, `useSalvarCnpjsDoOrgao`, `useOrigensDasAlternativas` e `useUsarComoAlternativa`.
- **Regressão:** sem escolher as compras pesquisadas, sem CNPJ e sem Ata, o pedido e a tela são os de antes.

## 183. Processo encerrado em leitura e teto da CMED que não se compara (23/12/2026)

- **Contexto.** O servidor da API passou a recusar toda escrita em processo encerrado, e a tela ainda oferecia editar. E o teto da CMED era comparado mesmo quando a unidade do item era outra (etapa 8B do plano da cotação).
- **Encerrado, a capa e o editor só mostram e baixam.** Um aviso no topo diz isso e leva a "Reabrir Processo". O encerrado por decisão da autoridade não reabre, e o aviso não oferece. Somem formulários, IA e botões que gravam. O digitado e não salvo sai da vista, mas volta se o processo reabrir, com a mesma tela aberta ou não.
- **Um mecanismo só:** `SomenteLeitura`, de `components/shared/somente-leitura.tsx`. A capa e o editor dizem uma vez, e cada componente lê com `useSomenteLeitura()`. Sem ele, tudo edita como antes. O texto da seção passa por `CampoDaSecao`: campo com tabelas, ou o texto pronto para ler.
- **No editor encerrado** a troca de seção não grava, e a última etapa mostra o documento, sem gerar, e segue com o que informa: anexos, conferência da pesquisa de preços, avisos do texto e divergências. As telas do retificado fora e da conferência da divisão mostram o aviso no lugar do formulário, e o que já foi enviado continua para baixar. A capa leva ao retificado fora só onde há arquivo. A página do documento diz "Ver Seções", sem convidar a elaborar nem a revisar.
- **Fica como estava:** no órgão recém-implantado, só o coordenador cadastra secretaria. Foi decisão do cliente no planejamento da cotação.
- **Teto da CMED:** quem diz se o teto se compara com o preço é o servidor da API (`compared` e o achado `CEILING_NOT_COMPARED`), que lê a apresentação e a unidade do item. A tela só mostra o aviso, junto do quadro, e a memória escreve que não comparou no lugar de dizer que o preço cabe no teto. Nada trava.
- **Situação da compra:** o preço importado de compra revogada, anulada ou suspensa, ou de item cancelado, deserto ou fracassado, diz qual foi o caso. Só a suspensa pode ser reconferida, porque pode voltar a valer. Quando o PNCP confirma o resultado e não diz a situação da compra, a linha pede para reconferir.
- **Avisos da busca:** resultado anterior à publicação, preço distante dos demais e preço distante do estimado na compra, este com o valor estimado ao lado.
- **Triagem da IA de 10 em 10:** o modelo que raciocina demora mais por candidato. O lote menor cabe no prazo, e as marcas chegam aos poucos. A lista segue de 50 em 50.
- **Proposta da solução:** os avisos da IA (`warnings`) aparecem junto da proposta, como "leu só os primeiros itens".
- **Dado do processo que a seção trouxe e deixou de valer** (proposta trocada, preço negociado): avisa sem oferecer "Trazer de Novo", porque não há texto novo. "Manter o Texto" encerra o aviso.
- **"Mudou desde a última versão: texto ou dados do processo."** A API passou a contar o objeto do processo, e no TR o ETP que entrou ou saiu.
- **Processo com muitos itens:** a tabela que a plataforma monta não vai à IA, e por isso as linhas de tabela não contam no limite de 40.000 caracteres (muda a §132). Antes, a seção com 200 itens não podia ser refeita nem revisada com IA. Se outra tabela não couber, a API diz em frase.
- **Alternativa de compra do PNCP:** dois avisos novos, prontos do servidor: a compra que deixou de valer e a que o PNCP não informou se ainda vale.
- **O que conferir no texto da IA** (o que ficou de fora, a frase que virou lacuna e a citação ao ETP que ela não leu, ADR-168 da API) aparece logo abaixo da seção, como a referência federal, e não na lista recolhida. A plataforma não mexe no texto: o servidor decide se inclui de novo.
- **Texto da tela:** "Progresso da Cotação", e o valor em reais não quebra entre o "R$" e o número.
- **Onde fica:** `components/processos/aviso-do-processo-encerrado.tsx`, `components/documentos/campo-da-secao.tsx`, `lib/dominio/teto-da-cmed.ts` e `lib/dominio/busca-de-precos.ts`.
- **Regressão:** com o processo aberto e a unidade que confere, as telas são as de antes.

## 184. CI que não repete trabalho (24/12/2026)

- **Contexto.** Em dezembro os dois repositórios gastaram a franquia do GitHub Actions e o CI parou. Dividir em partes (§165) baixou a espera e subiu a conta: cada job é cobrado por minuto inteiro. Todas as medidas abaixo são de execuções reais no GitHub.
- **Árvore já testada não roda de novo.** O PR `dev` → `main` tem a mesma árvore que o PR para a `dev` aprovou. O job "Cobertura" guarda um comprovante com o hash da árvore, por 7 dias, e o PR para a `main` o procura (`scripts/ci/arvore_testada.sh`). Só vale o de execução verde deste repositório, não o de um fork. Na dúvida, os testes rodam. Segredos e vulnerabilidades são conferidos sempre.
- **Testes de lógica sem isolamento por arquivo** (`isolate: false`): os mesmos 1.809 testes em 4,5 s, e não 18. A tela segue isolada: sem isso, 27 testes de 425 falham.
- **Tela em `threads`:** cerca de 10% mais rápida que em processos. `vmThreads` falha e ficou de fora.
- **Tipos conferidos uma vez.** O `next build` já reprova erro de tipo, até em arquivo de teste (conferido com erro plantado). Saem o `tsc` repetido e a conferência de tipos dentro do build da jornada, que passa de cerca de 30 s para 10 s.
- **Jornada em 3 partes**, com 3 workers: 262 testes, nenhum instável.
- **Partes conforme a visibilidade.** Público roda de graça, com 4 vCPU: 6 partes de teste. Privado paga por job, com 2 vCPU: 4 partes.
- **Segredos e auditoria no `ubuntu-slim`**, que custa um terço, com a soma do gitleaks conferida. O CI passa a declarar permissão só de leitura.
- **Descartado:** cobertura só com os testes de `lib` (daria 94%), build único para a jornada (põe um job em fila) e cache do navegador (não ganha tempo).

## 185. CI sem preparo repetido (24/12/2026)

- **Contexto.** Depois da decisão 184 o PR esperava de 101 a 119 s. Boa parte era preparo: cada job baixava 205 MB e instalava tudo de novo. Todas as medidas são de execuções reais no GitHub.
- **`node_modules` pronto em cache** (`.github/actions/preparar`), guardado logo depois do `npm ci`, antes que um teste escreva nele. A chave inclui o `package.json`: mudar uma versão sem atualizar o lock reprova no PR. A publicação faz sempre `npm ci`, com a conferência de integridade, e deixa o cache da `main` para os PRs.
- **Mais partes quando público:** 8 de testes e 6 de jornada, a mesma quantidade de testes. Privado continua com 4 de testes e passa a 4 de jornada.
- **Lint em job próprio**, e o navegador desce enquanto o site é construído.
- **Segredos sem instalar o Node**, que as máquinas do GitHub já trazem.
- **O Tailwind lê só `app`, `components` e `lib`.** Antes lia o projeto inteiro: 124 nomes que só existiam em documentação e skills iam para o CSS publicado. Nenhuma classe em uso saiu.
- **Texto que nada lê não conta no comprovante da árvore** (`docs/**/*.md`, skills), e some do checkout antes dos testes: se um teste passar a ler algum, ele reprova.
- **Descartado:** a "Cobertura" já ligada, esperando as partes. Pouparia uns 5 s em troca de lógica própria no gate dos 100%.

## 186. Cobertura já ligada e publicação num job só (24/12/2026)

- **Contexto.** Terceira análise do CI. Com a decisão 185 o PR fecha em 79 s em média (cinco execuções no GitHub), e nas cinco quem fechou foi a "Cobertura", de 22 a 28 s depois da última parte dos testes. Só uns 3 s disso eram a conta: o resto era esperar máquina, checkout, `node_modules` e envio.
- **A "Cobertura" liga junto com os testes** e espera por eles já pronta (`scripts/ci/esperar_partes.sh`). Só segue com todas as partes verdes. Lista incompleta ou erro da API: espera. Parte com falha, cancelada ou pulada: reprova. A contagem dos resultados e o limiar de 100% não mudaram. Substitui o descarte da decisão 185, que estimava 5 s de ganho; medido, são uns 9 s.
- **O relatório de cobertura só é enviado quando o job falha**, que é quando alguém o abre.
- **`overwrite` no resultado das partes:** repetir só a parte que falhou não esbarra no arquivo da tentativa anterior.
- **Publicação num job só.** O segundo job esperava uns 8 s por outra máquina para um passo de 6 s. O artefato leva o número da tentativa no nome, porque a publicação recusa dois iguais.
- **Medido:** o PR fechou em 70 s, com a Cobertura pronta aos 54 s. Quem fecha agora é a jornada, e o piso dela são duas jornadas de 18 e 10 s que conferem espera de verdade (a análise de 6 s na tela e a CPU lenta).
- **Descartado, com medida ou conferência:** 7 ou 8 partes de jornada no lugar de partes de teste (não encurtou), navegador em cache (o download já acaba antes do build), telas sem isolamento (27 testes falham, e os outros poderiam passar pelo estado alheio) e dividir os arquivos de teste maiores (1 s, e quem fecha o PR passa a ser a jornada).

## 187. CI e publicação em máquina ARM (24/12/2026)

- **Medido no GitHub, no mesmo horário:** com a máquina ARM (`ubuntu-24.04-arm`) o PR fecha em 53 a 55 s; com a x64, em 70 a 75 s. Os mesmos testes e jornadas, todos verdes. As partes da jornada ficam mais parelhas e a máquina chega antes (fila de 4 s, no lugar de 6, com picos de 21).
- **Custo:** zero enquanto o repositório for público. Privado, o minuto custa 17% menos.
- **A publicação também:** é ela que guarda na `main` o `node_modules` que os PRs encontram, e o cache é separado por tipo de máquina. Construído nas duas, o site sai igual byte a byte nos 278 arquivos, fora o identificador que o Next sorteia a cada build.
- **Segue na x64** só a varredura de segredos, pelo binário conferido do gitleaks.

## 188. Sugestões da IA para conferir e "Completar com IA" (28/12/2026)

- **Contexto:** a IA marca com "Sugestão:" o que propõe sem base no processo, como a quantidade com a conta ou a especificação mínima (ADR-173 do back-end). O rótulo ia para o arquivo exportado, e a tela não mostrava o que ainda era proposta.
- **O servidor da API tira o rótulo** e manda o trecho à parte (ADR-174 do back-end): `suggestions` no rascunho da IA e `aiSuggestions` na seção gravada.
- **Painel acima do texto** (`SugestoesDaIa`). O campo é simples e não colore um trecho, por isso o painel lista cada sugestão com dois botões:
  - "Localizar" seleciona o trecho no campo;
  - "Conferi" o tira da lista.
  - Editar o trecho também conta como conferido, pela mesma conta do servidor (`lib/documentos/sugestoes-da-ia.ts`).
  - Com o texto já gravado, "Conferi" grava na hora. Com texto por salvar, a conferência vai junto no próximo salvamento (`confirmedSuggestions`).
  - O marca-texto dentro do campo foi descartado: mexeria na rolagem e na quebra de linha do editor.
- **Na etapa final**, a sugestão não conferida aparece entre os avisos do texto (`sugestao_da_ia`). "Ciente" a dá por conferida. Nada trava.
- **"Completar com IA"** fica ao lado de "Gerar com IA" quando a seção tem texto. Ele pede o modo `COMPLETE`: o texto fica e a IA só acrescenta o que falta, com o acréscimo como sugestão a conferir. O resultado entra como o do "Gerar com IA", com "Desfazer"; salvar aceita.

## 189. Alternativas do ETP 5 propostas pela IA, num quadro próprio (28/12/2026)

- **Contexto:** sem alternativa cadastrada, o ETP 5 saía com uma lacuna. A IA passa a propor alternativas, mas proposta não é pesquisa e não pode se misturar ao que o servidor registrou (ADR-177 do back-end).
- **Quadro separado** (`AlternativasPropostas`), logo abaixo de "Alternativas Pesquisadas". É um componente à parte porque aquele painel também está mudando na branch da cotação.
- **Três ações por proposta:** "Aceitar", "Editar Antes de Aceitar" e "Descartar". Aceitar acrescenta ao levantamento. Nada do que já está lá muda.
- **A recomendação vem com o motivo e não escolhe.** A aceita entra sem ser a solução escolhida, mesmo a recomendada.
- **"Escolher Esta Solução"** entra no painel das alternativas: antes só dava para marcar a escolhida ao cadastrar. É o mesmo botão que a branch da cotação já tem.
- **Sem fonte, a tela diz.** Com contratação parecida no PNCP, a fonte vem preenchida com o endereço.
- **Processo encerrado** não mostra o quadro.

## 190. A incorporação lê os dados só da versão vigente (29/12/2026)

- **Contexto:** com duas versões do TR, o campo que a leitura não achava na vigente era preenchido com o texto da antiga. No teste de tela, a descrição veio de "Aquisição de cadeiras escolares", da versão 1, e a versão 2 já dizia "120 cadeiras giratórias".
- **De cada tipo de documento conta só a versão vigente**, a última da lista (`fontesLidas`). O campo que ela não traz pode vir de outro documento vigente (o ETP, o DFD) ou fica vazio, para a IA ou para a pessoa completar.
- **As versões antigas continuam incorporadas** e com a data lida, que serve para conferir a ordem.
- **Vigente ainda em leitura, ou que não deu para ler:** a antiga não entra no lugar dela.

## 199. Conferência final da cotação: código sugerido, atalhos e a dica da IA (24/12/2026)

> O desenho a chamava de 184, número que o CI já tinha ocupado. O contrato da API é o da ADR-187 e da ADR-188 do back-end.

- **Contexto.** A auditoria de 24/12 achou três pontos em que a tela deixava o servidor sozinho: o item da demanda pedia o CATMAT ou CATSER sem ajudar a achar, o aviso de menos de três preços não dizia por onde seguir, e a dica do "Gerar com IA" não dizia tudo o que a IA lê.
- **Código sugerido no item da demanda.** "Sugerir Código" procura a descrição no catálogo espelhado (`GET /catalog-items`), só quando o servidor pede e só no item aberto. Material e serviço vêm juntos, com etiqueta, e o tipo filtra. "Usar o Código" preenche o campo: gravar continua sendo salvar o item. Catálogo sem carga, busca vazia e falha são ditos, e o código digitado vale em todos os casos.
- **Atalhos de quem tem poucos preços.** No item com menos de três preços, "Buscar em Todo o País" abre a busca com o item escolhido e sem UF, e "Pedir a Fornecedores" leva ao quadro do pedido. Na busca vazia, o primeiro refaz a mesma busca sem a UF, e só aparece se havia UF. O que foi digitado é gravado na troca de seção. Processo encerrado e a busca aberta no ETP não mostram atalho sem destino.
- **A dica do "Gerar com IA" diz as fontes da seção:** DFD, PCA, alternativas de mercado, pesquisa de preços, os documentos de origem, a minuta, o processo e as normas. Segue o que a API monta, na Estrutura GeraDocs e nos modelos da AGU. Orçamento sigiloso tira a pesquisa da frase.
- **Fora da frase:** os documentos incorporados, que já aparecem na base usada pelo rascunho.
- **Buscas realizadas.** Em Preços Coletados, uma linha recolhida diz quantas buscas foram feitas em base pública. Aberta, mostra o que se procurou, onde, quando, por quem e o que voltou, inclusive a que não achou nada. Sem busca, a linha não existe.
- **O motivo é opcional.** Ao retirar um preço, e ao trocar a forma de cálculo já escolhida com preço na pesquisa, a tela oferece motivos prontos e um campo livre. Sem motivo, segue. Na primeira escolha da forma não se pergunta nada. O motivo pronto se junta ao que já foi digitado. Se a API recusa a troca, a escolha e o motivo ficam na tela.
- **Norma do órgão.** Ganhou a validade da pesquisa, de 1 a 12 meses ou em branco. Quando outra norma substituiu a escolhida, o quadro diz qual vale, e o formulário abre com a nova.
- **Cada aviso leva aonde se resolve.** Preço que não vale na origem, não conferido ou sem fornecedor: aos preços do item. Fornecedores da mesma empresa: ao pedido. Exclusividade com mais de um fornecedor: à modalidade do processo. O preço que deixou de valer na origem aceita justificativa.
- **Fornecedores sugeridos** levam "Já Consultado" e "Já Deu Preço". Vale a raiz do CNPJ.
- **Valor preliminar.** Onde o valor da pesquisa aparece e falta concluir a Cotação com ele, a tela diz "Valor preliminar: falta concluir a Cotação com estes preços.". Na capa a frase sai uma vez, no Valor Estimado; os outros quadros da capa levam a etiqueta "Valor Preliminar". O valor declarado nunca é marcado.
- **Reconferir sem resposta.** Se a data da conferência volta igual, a base não respondeu, e a tela diz que vale a última resposta. Se volta `UNAVAILABLE`, não há resposta que valha, e a tela diz para tentar mais tarde.
- **Cópia do registro.** O preço importado tem "Baixar Cópia do Registro". Com CPF no registro, avisa que ele saiu coberto e que o SHA-256 é o do original.
- **Texto das seções.** A seção 2 traz as fontes em tabela, com o fundamento que a API deu a cada uma. A seção 3 traz, numa segunda tabela, de que contratação veio cada preço importado: comprador, município e UF, número de controle, data do resultado e da consulta. Com preço do Banco de Preços em Saúde, a coluna é "Data do resultado ou da compra", porque essa base guarda a da compra. São duas tabelas porque numa só as colunas não cabem na folha. As frases das justificativas não mudam de palavras: por elas a API sabe que a justificativa já está no texto.
- **Releitura.** A gravação do DFD relê a demanda, os preços e a conferência, e a tela não guarda o id do item entre elas. O rascunho do preço e o do pedido de cotação descartam o item que saiu da demanda. O item que só mudou vai com a descrição e a unidade de agora, e a tela pede para conferir o valor. Mudança de preço, forma, índice ou conclusão, inclusive a Cotação feita fora, relê o valor em todas as telas, inclusive no PCA.
- **Onde fica:** `components/processos/sugestao-do-codigo.tsx`, `components/documentos/atalhos-da-pesquisa.tsx`, `buscas-realizadas.tsx`, `retirada-do-preco.tsx`, `copia-do-registro.tsx`, `components/shared/motivo-opcional.tsx`, `valor-preliminar.tsx` e `lib/documentos/fontes-da-ia.ts`.

### 199.1 Telas dos documentos, dos processos e do estudo de mercado

- **Pesquisa de preços na etapa final** do edital, do aviso e do TR: os avisos vêm junto dos que já existiam, com "Abrir a Cotação", e são relidos quando a publicação do edital é declarada ou desfeita. Não têm "Ciente": somem quando a pesquisa é refeita.
- **Seção escrita com preços antigos:** o aviso fica na seção da Cotação, e a conclusão lista as seções com atalho para cada uma. Concluir segue liberado.
- **Lista de processos:** o mesmo valor da capa, o da contratação e, sem ele, o estimado.
- **Contratações ligadas à alternativa do ETP:** faixa de preço por item e unidade, situação de cada compra e a busca que já existe para ligar outras, sem importar preço e sem IA. A compra de origem não se desliga. A que não vale mais continua na lista, fora da faixa. Com orçamento sigiloso não há preço nem faixa, e o preço também sai da busca de ligar e do quadro da compra de origem.
- **A busca para ligar é própria.** Ela vai pela rota da alternativa, aceita qualquer item da demanda, do que se cota ou da alternativa, e não entra nas buscas registradas da pesquisa: o anexo da Cotação só mostra o que se procurou para formar o preço.
- **Cópia que mudou:** só o aviso a traz de novo ou a mantém. A oferta não a repete.
- **Revisão com IA:** passa a pedir a rota com fontes (`ai-draft-with-sources`, modo REVIEW), porque a `generate` não devolve o que faltou nem os avisos. A revisão não registra proposta na API. Só "Atender Apontamentos" registra: ali ela é aceita com o texto e recusada ao descartar ou quando nada muda, e os avisos dos apontamentos (`guidanceWarnings`) vêm em destaque na sugestão.
- **Apontamento aberto na revisão:** é dito na sugestão e na seção que ficou "sem alteração", com "Atender Apontamentos" só para ela. As outras sugestões continuam na tela.
- **Sugestão desatualizada:** a tela guarda, no pedido, o texto das seções que a API diz que a IA leu (`sectionsRead`). Se uma muda, a sugestão diz qual, e "Refazer" pede só ela. Pode ser aceita assim mesmo.
- **Minuta da Ata:** com o contexto de registro de preços confirmado, a etapa final do edital e do aviso lembra de anexá-la à parte, porque a plataforma ainda não a gera.
- **Onde fica:** `components/documentos/contratacoes-da-alternativa.tsx`, `precos-antigos.tsx`, `avisos-do-texto.tsx`, `revisao-com-ia.tsx`, `sugestao-da-revisao.tsx` e `lib/dominio/apoio-da-revisao.ts`.

### 199.2 O que a IA leu, deixou de fora e precisa de escolha (29/12/2026)

> O contrato da API é o da ADR-190 do back-end.

- **Contexto.** A API passou a conferir cada resposta da IA e a devolver o que ela não resolveu. Sem tela, isso se perdia, e a pessoa lia um resultado parcial como completo.
- **Regra comum.** O que a IA não leu, não achou ou não pôde colocar é dito onde a pessoa trabalha, com a causa. Nada é escolhido por ela e nada trava à espera de outra pessoa.
- **Conferência, leituras e despachos.** O pedido sem proposta, a página não lida e a leitura interrompida aparecem. O despacho que cita valor com orçamento sigiloso pede confirmação, e a pessoa pode seguir.
- **Incorporação.** Onde os documentos divergem, os valores ficam embaixo do campo, e nenhum o preenche sozinho. O documento que diz ter orçamento sigiloso é avisado, com o trecho.
- **Divisão em seções.** O trecho sem lugar fica sem destino, cortado do vizinho, com a causa. A confirmação espera a escolha.
- **Triagem de preços.** A etiqueta diz se quem marcou foi a IA ou uma regra, e separa "falta dado para decidir" de "duvidoso", com o dado que falta.
- **Cláusulas condicionais.** A sugestão traz o dado do processo que a sustenta. "Marcar as Sugeridas" nunca marca todas as alternativas do mesmo assunto; marcar todas à mão só avisa.
- **Itens da solução.** Cada número da conta que não é da demanda mostra o trecho de onde veio.
- **PCA.** "Procurar no Plano com IA" sugere o item de cada demanda sem previsão, com o motivo. O item parecido que a busca já viu aparece sem IA. Só a confirmação registra, e o registro diz que a IA sugeriu.
- **Leitura da Ata.** Cada item do processo diante da Ata, com o que o PNCP registra dela. "Guardar na Alternativa" leva aos documentos só o que a pessoa conferiu. O item não comparado e sem marca não é guardado: guardá-lo diria que a Ata não o registra.
- **Escolhas do edital e da ata.** Na capa do processo: hipótese do credenciamento, disputa, plataforma, orçamento publicado, registro de preços e regras da ata. Tudo opcional. "Não publicar" não é opção aqui: é o sigilo, que tem quadro próprio com justificativa.
- **Seções lidas.** O rascunho e a revisão listam as seções em que a IA se apoiou, deste documento e dos outros.
- **Onde fica:** `components/documentos/leitura-da-ata-na-alternativa.tsx`, `components/processos/escolhas-do-edital.tsx`, `lib/api/escolhas-do-edital-client.ts`, `lib/dominio/leitura-da-ata.ts` e `lib/dominio/escolhas-do-edital.ts`.

### 199.3 O que a plataforma acrescentou fica à vista (29/12/2026)

O back completa o rascunho com o fato do processo que faltou e avisa de onde veio (ADR-190). O aviso caía em "fontes não integradas", recolhido.

- Aparecem abertos: "Acrescentado pela plataforma", "Confira", "Divergência aberta" e "Falta decidir para esta seção".
- Mais de um aviso fica em um quadro só, em lista.

### 199.4 Ajustes da homologação na tela com IA real (30/12/2026)

- O preço importado com a cópia do registro guardada não mostra "Sem documento de suporte": a cópia é a prova. Anexar outro arquivo continua possível.
- A análise da IA sai um lote por vez: o pedido seguinte espera a resposta do anterior.
- A etiqueta da série curta e o texto da análise usam o mínimo de preços da norma do processo ("Menos de cinco preços: justifique"), o mesmo que a conferência cobra. Com a justificativa gravada, a etiqueta sai. Sem a conferência, vale o mínimo de três da IN 65.
- O valor do processo aparece como "Declarado no processo", e não "na abertura": concluir a Cotação passa a declarar o total da pesquisa (ADR-160), e o texto antigo atribuía à abertura um valor que ela não teve. Quando os dois são iguais, o painel diz "Igual ao total dos itens".
- Concluída a Cotação, o ETP e o TR recebem as fontes que a pesquisa usou, juntas e com os incisos ("Art. 23, § 1º, I e II"), sem pedir de novo. Com a Cotação em aberto elas só aparecem na lista. A fonte já declarada não é trocada. Preço de fonte que a lista não nomeia, ou pesquisa direta com menos de três fornecedores, deixa a escolha com o servidor.
- A memória escrita em prosa, como a da IA, que cita todas as fontes do processo não recebe mais o aviso "não cita a fonte", que só reconhecia a linha pronta da plataforma.

### 199.5 Com o processo encerrado, o ETP só se lê (30/12/2026)

- O estado da seção, os dados que só o órgão tem e o cálculo da quantidade (decisões 200, 202 e 203) pedem escrita, e a API recusa toda escrita em processo encerrado. Encerrado, eles não aparecem, e o botão da seção diz "Próxima Seção".
- Com o ETP aprovado e a pesquisa de preços pendente, a etapa final diz que falta a pesquisa.

### 199.6 Um só lugar para o item parecido do PCA (30/12/2026)

- Os itens parecidos que a busca acha (decisão 204) e o que "Procurar no Plano com IA" sugere (§199) aparecem na mesma lista, com um só botão, "É Este Item". O sugerido pela IA vem primeiro, com o motivo, e o mesmo item não se repete.
- Com o processo encerrado, a última revisão do ETP (decisão 205) continua à vista. A revisão por seção, que grava texto, não.

## 200. No ETP, avançar é aprovar, e com pendência ele sai como minuta (30/12/2026)

- **Contexto:** o manual da inteligência (v1.0, 28/12/2026) apontou que a seção salva aparecia como concluída, mesmo com colchete por preencher, pergunta ou sugestão por conferir. O back-end passou a calcular o estado de cada seção do ETP (ADR-191 de lá). A numeração pula de 190 para 200: as do meio estão na branch da cotação.
- **O botão da seção vira "Aprovar e Avançar"** quando há texto por aprovar. Em branco ou já aprovada e sem mudança, ele só avança.
- **Com pendência, o texto é salvo e a tela fica na seção**, com os motivos e "Localizar" em cada trecho. "Avançar sem Aprovar" aparece ao lado: nada trava.
- **"Pedir Validação Técnica"** registra quem valida e o quê. Aprovar a seção encerra o pedido.
- **A trilha e o progresso contam só o aprovado ou dispensado**, com o resumo por estado ("5 de 13 validadas, 3 aguardam dado do órgão"). A seção reaberta diz o que mudou depois da aprovação.
- **Na etapa final, a lista de pendências leva a cada seção e oferece a minuta** em DOCX e PDF. O botão de gerar espera o ETP completo. A incorporação do texto feito fora não passa por isso.
- **Os motivos vêm prontos do servidor da API.** A tela não repete as conferências; em `lib/dominio/verificacao.ts` ficam só os rótulos e as contas.
- **Sem o campo `verification`** (os outros documentos, ou a API anterior), a tela se comporta como antes.

## 201. A escolha do caminho pela natureza do objeto, e o leilão só para vender (30/12/2026)

- **Contexto:** o manual da inteligência (módulo 1) apontou erros jurídicos na primeira tela: concorrência "para compras de grande vulto", credenciamento entre as modalidades, escolha "de acordo com os valores estimados" e leilão aceito para comprar veículos.
- **Textos corrigidos** com o artigo de cada caminho, e três grupos: modalidades (Art. 28), contratação direta (Arts. 74 e 75) e procedimento auxiliar (Art. 78).
- **Leilão com descrição de aquisição não avança** (`descreveAquisicao`). A tela diz o motivo e as duas saídas: trocar o caminho ou dizer na descrição que é venda. Qualquer sinal de alienação no texto desfaz o bloqueio.
- **Sem "seguir mesmo assim":** é exceção à regra de não travar, porque a lei não admite o caso. O processo incorporado fica fora, porque já existe assim no órgão.
- **Fica para a próxima etapa** começar pela necessidade e só depois mostrar os caminhos.

## 202. O que só o órgão sabe fica num painel, e a resposta volta à IA (30/12/2026)

- **Contexto:** o dado que faltava saía entre colchetes no meio do ETP. O back-end passou a tirá-lo do texto e a mandá-lo à parte, com o motivo, quem informa e onde achar (ADR-192 de lá).
- **Painel "Dados que Só o Órgão Tem"** (`DadosDoOrgao`), abaixo das sugestões. Cada dado tem um campo de resposta. "Gerar com as Respostas" manda as respostas como orientação da seção, que a IA trata como declaração do servidor.
- **"Já Está Resolvido"** tira o dado da lista: na hora, com o texto gravado; no próximo salvamento, com texto por salvar.
- **Nada trava.** A seção pode ser aprovada com dado em aberto, e a conclusão do ETP passa a ser "adequada com condicionantes".
- **A resposta não é guardada como campo do processo.** Ela entra no texto da seção. Os números da quantidade ganham formulário próprio na próxima etapa.

## 203. A quantidade do ETP é calculada na seção 4, com os números que o servidor informa (30/12/2026)

- **Contexto:** a seção da quantidade respondia que o processo não tinha os dados. O back-end passou a ter a biblioteca de métodos e a fazer a conta (ADR-193 de lá).
- **Painel "Cálculo da Quantidade"** (`CalculoDaQuantidade`), só na seção 4 do ETP e recolhido. O método vem sugerido pelo objeto e pode ser trocado. Cada local tem os seus números; a fonte e o período são de cada dado, uma vez só.
- **A tela não calcula.** Manda os dados e mostra os passos, o total ou o que falta. Campo em branco não vira zero.
- **"Levar a Memória ao Texto"** escreve a memória pronta, sem IA, com o "Desfazer" de sempre. Levar de novo troca a memória anterior e preserva o resto do texto.
- **Usar é opcional.** Quem já tem a memória escreve direto na seção. Cálculo começado e incompleto segura a aprovação da seção; "Retirar o Cálculo" desfaz isso.
- **Com a API anterior, sem a rota, o painel não aparece.**

## 204. O PCA mostra os itens parecidos, e o servidor diz qual é (30/12/2026)

- **Contexto:** a seção do PCA respondia "não encontrado" quando o plano usava outro nome ("locação de automóveis" para "veículos"). O back-end passou a mandar até cinco itens parecidos e o registro da busca (ADR-195 de lá).
- **"É Este Item"** em cada candidato, no painel que já existia. Confirmar usa a mesma declaração de antes. O item só é citado depois disso.
- **"Confirmado por você"** quando o item escolhido está no plano; "Informado por você" continua para o que o plano anexado não traz.
- **Sem item correspondente**, "Preencher com dados do processo" escreve o registro da busca, com data, plano e termos, e deixa o motivo da ausência para o servidor.
- **O plano sem numeração** mostra a descrição, sem "item" vazio.

## 205. O ETP é revisado inteiro, e a revisão aponta em vez de reescrever (30/12/2026)

- **Contexto:** "Revisar com IA" ia seção por seção. No teste do manual da inteligência, ela disse "0 com sugestão, 13 sem alteração" num ETP com contradição entre seções. O back-end passou a ter uma chamada que lê o documento inteiro (ADR-196 de lá).
- **Painel "Revisão do ETP com IA"** (`RevisaoDoEtp`), na etapa final e só no ETP. Cada apontamento traz seção, trecho, problema, gravidade e o que fazer. A última revisão fica gravada e volta ao recarregar.
- **O crítico em aberto segura a aprovação da seção.** A válvula é "Não Se Aplica", com o motivo, que vai para a trilha. "Reabrir Apontamento" desfaz.
- **"Sem apontamento" vem com o que foi verificado.** Quando a IA não diz, a tela pede para conferir a seção.
- **Texto que mudou depois da revisão** aparece como "Texto Alterado", e a tela pede revisar de novo.
- **A revisão por seção sai do ETP** e continua nos outros documentos. "Atender Apontamentos" continua em todos, e no ETP só aparece quando há apontamento de parecer em aberto.

## 206. O processo novo começa pela necessidade, e as regras mostram os caminhos (30/12/2026)

- **Contexto:** a primeira tela pedia a modalidade antes de saber o que seria contratado. O manual da inteligência (módulo 1) pede a ordem inversa. O back-end passou a ter o motor de regras (ADR-197 de lá), sem IA.
- **O passo "Modalidade" vira "Necessidade"**, só no processo novo. A pessoa escreve o que precisa, ou anexa o DFD, e "Analisar Caminhos" mostra três grupos: possíveis, com condição e inadequados, cada caminho com motivo e artigo. O texto vai para o Objeto da Demanda.
- **O DFD anexado preenche a necessidade vazia**, com a leitura por regras que a incorporação já usa. O que a pessoa escreveu fica.
- **O tipo da demanda é sugerido pelo texto e trocado pelo servidor.** As perguntas que faltam aparecem uma vez, e cada resposta refaz a análise. O caminho recomendado não vem marcado.
- **"Já Sei o Caminho"** abre a lista de sempre. As mesmas regras conferem a escolha com o que for escrito depois.
- **Caminho inadequado pede justificativa**, que vai para a trilha. As outras saídas são trocar o caminho e corrigir o tipo. **Leilão para comprar continua sem essa válvula** (decisão 201).
- **Sem resposta do servidor, nada trava:** a tela avisa e mostra a lista de sempre.
- **Ficam como estão** a incorporação e o processo novo a partir do antigo.

## 207. A situação-problema do DFD sai de uma frase, com o que falta à parte (30/12/2026)

- **Contexto:** o manual da inteligência (módulo do DFD) mostra quem escreve só "Precisamos de computadores". "Melhorar a redação" não ajuda, porque não acrescenta nada. O back-end passou a ter uma chamada própria (ADR-198 de lá).
- **"Escrever a partir da frase"**, ao lado de "Melhorar a redação", nos dois lugares em que o DFD pede a situação-problema. A secretaria escolhida vai junto.
- **"O que falta saber"** lista as perguntas que só o órgão responde, com onde achar. Depois de "Usar sugestão", elas continuam à vista, para a pessoa responder no campo.
- **Nada trava:** pergunta sem resposta não impede salvar o DFD, e nada é gravado antes de salvar.

## 208. A lista do texto aparece como lista na prévia (30/12/2026)

- **Contexto:** "a)" e hifens saíam como parágrafos soltos na prévia e no arquivo (manual da inteligência, módulo 8). O back-end passou a gerar lista no Word e no PDF (ADR-199 de lá).
- **A prévia lê a linha com a mesma regra** (`itemDeLista`): o traço vira tópico, a letra e o número ficam como escritos, e o texto do item sai recuado. O inciso ("I - ") continua parágrafo.
- **O texto do editor não muda.** Quem escreve continua digitando "- " ou "a) ".

## 209. A busca do PNCP não diz "todo o país" (31/12/2026)

- **Contexto:** o índice do PNCP passa a guardar só os estados em que o GeraDocs atende, a começar pelo Sudeste (ADR-218 do back-end).
- **O texto da busca** diz "Compras publicadas no PNCP", e a busca realizada sem UF diz "sem filtro de estado", como no anexo da Cotação. A do Compras.gov.br continua "todo o país".
- **Estado ainda não carregado:** a tela mostra o aviso que o servidor manda, e não "nenhum preço".

## 210. O estado fora do índice é consultado direto no PNCP (31/12/2026)

- **Contexto:** o índice guarda só os estados em que o GeraDocs atende. Quem busca outro estado via um aviso no lugar dos preços. O back-end passou a consultar o PNCP na hora (ADR-223 de lá).
- **A busca é a mesma.** Dentro do índice, nada muda. Fora dele, a tela mostra "Consultando o PNCP", relê sozinha a cada 4 segundos e põe os preços na lista conforme chegam. O que já foi marcado fica, e dá para buscar outra coisa sem esperar.
- **Estado sem preço traz os de outros estados**, com a frase que diz isso. O país já foi consultado, então "Buscar em Todo o País" não aparece.
- **PNCP sem resposta não vira erro.** A tela não diz que não há preço: sugere buscar de novo, o código do catálogo ou o registro do preço.
- **A sugestão de fornecedores** segue a mesma regra. Atualiza a decisão 209, que mostrava o aviso do servidor.

## 211. O inventário e a medida das telas (31/12/2026)

- **Contexto:** as telas vão mostrar menos coisas de uma vez, e nada pode se perder no caminho.
- **`npm run inventario`** lê o código e lista toda ação, campo, aviso, bloco e título, inclusive o que só aparece em certas condições. Compara com `docs/inventario/base.json` e acusa o que sumiu. Mudar de arquivo não é perder.
- **O que muda de nome ou de lugar** ganha uma linha em `docs/inventario/destinos.json`, com o novo lugar.
- **`scripts/medir-telas.mjs`** mede cada tela no computador e no celular: palavras à vista, ações, botões de IA, altura e onde começa o que importa. A lista de telas e as contas de teste ficam fora do repositório.
- **Não barram o CI.** São rodados em cada mudança de tela, por quem a faz.

## 212. Correções rápidas das telas (31/12/2026)

- **Obrigatório que falta** no processo vira cartão, com Adicionar. No encerrado, sem o botão. Antes, só a conta "0 de 1" o denunciava.
- **Quem cria o processo cai dentro dele**, e não na lista. Vale também para o incorporado.
- **Erro de campo só depois de sair dele.** Até lá, uma linha neutra diz o que falta preencher. Valor lido de arquivo é conferido na hora.
- **O Resumo do Processo** mostra só o que já foi preenchido.
- **O título da seção** fica só no cabeçalho do editor.
- **Abertura no futuro** é dita como tal: "Abre em 10/03/2027, daqui a 69 dias."
- **Seção de valor que a IA não escreve por falta de preços:** a mensagem diz isso e leva a Preços Coletados. Se o processo não tem a Cotação, leva a adicioná-la. Com preços, vale o motivo do servidor.
- **Cada documento tem o seu editor:** ir direto de um a outro abria o segundo na seção em que o primeiro estava.

## 213. Revisão do documento inteiro e avisos das escolhas (31/12/2026)

- **A revisão com IA do documento inteiro** (decisão 205) vale também para TR, Edital, Aviso e Contrato (ADR-226 do back-end). Neles o apontamento crítico só avisa; no ETP continua segurando a aprovação da seção.
- **O texto que contraria o que o processo decidiu** aparece na etapa final: escolha do edital, Plano de Contratações Anual e contexto retirado. Some sozinho quando o texto ou a escolha mudam.
- **Melhorar a redação da demanda** avisa quando o texto diz algo diferente do processo. A IA não corrige o número: quem escreveu confere.
- **A linha da IA diz de onde veio o texto**, pelo nome: "A IA se baseou em: DFDs do processo, Dotação". Antes dizia só quantos "dados de origem". A lista completa segue em Ver Detalhes.
- **O texto recusado pela plataforma não some num aviso passageiro.** A mensagem fica na seção, diz o dado contrariado e tem o botão Ver Dados do Processo. Quando dá para tirar só a frase errada, o servidor recebe o texto sem ela, com o aviso do que conferir.

## 214. Novo Processo com uma pergunta e um caminho (31/12/2026)

- **Uma pergunta:** "O que o órgão precisa?", com exemplos do dia a dia. Ver o Caminho mostra um caminho só, o motivo em uma frase e Seguir por Este Caminho.
- **Ver Outros Caminhos** guarda as perguntas, a dispensa, a inexigibilidade, as outras modalidades, os artigos e o que conferir. Abre sozinho quando nenhum caminho é indicado ou quando o servidor já escolheu outro.
- **O tipo da demanda** vem das regras e, sem elas, da IA (ADR-227 do back-end). O que a IA propõe só vale depois que o servidor confirma. Sem IA, uma lista curta de tipos. Nada trava.
- **A consulta é no clique,** e não a cada letra. Mudar o texto é pedido novo: o tipo e o caminho do anterior saem da tela.
- **A Identificação já vem preenchida** com descrição, natureza, valor dito no texto e secretaria, quando o órgão tem uma só. Só preenche campo vazio ou o que ela mesma preencheu. Na dúvida fica vazio: serviço que pode ter mão de obra dedicada, dois valores no texto, preço por unidade ou por mês.

## 215. O processo com os documentos na frente (31/12/2026)

- **O topo** tem o objeto, a situação, um valor só com a origem e o próximo passo, com um botão. Sem alguma das consultas, por espera ou por erro, ele não afirma passo nenhum. No encerrado, não há próximo passo.
- **Documentos do Processo** vem logo abaixo. Depois, recolhidos e com o resumo na linha: Dados da Contratação, Demanda Consolidada e Outras Peças dos Autos. Manifestações e Trilha já eram uma linha.
- **`BlocoRecolhivel`**: o conteúdo continua montado e só não aparece, então nada digitado se perde. Abrem sozinhos a pendência, o rascunho recuperado da aba, a edição e o link com a âncora do bloco. Depois de aberto, só a pessoa fecha. Pendência nova dentro de um bloco usa `PendenciaDoBloco`.
- **O valor que vale nos documentos** é o que aparece. Declarado, preliminar e apurado ficam em Ver Composição. Adotar só aparece quando há diferença.
- **Lista de itens** com mais de dez mostra os dez primeiros, com busca e Ver Todos (`useListaCurta`). Até dez, nada muda.
- **Os links que mandam conferir um dado** chegam com o bloco certo aberto (`rotaDoBlocoDoProcesso`).

## 216. Editor com um botão de IA por momento e conferência no texto (31/12/2026)

- **Um botão de IA por momento.** Na seção vazia, Gerar com IA. Na que tem texto, Melhorar com IA, com Completar, Melhorar a Redação e Gerar de Novo dentro. Na demanda, Escrever com IA, com as duas formas dentro. A orientação para a IA abre em Mais Opções e serve a quem só tem uma frase; com texto escrito, recusa ou aviso, ela não se esconde.
- **Conferência no próprio texto.** O trecho que a IA propôs sem base fica marcado no campo, em qualquer seção. A barra logo acima diz quantos faltam e leva ao próximo, com Está Certo e Corrigir. Editar o trecho também conta como conferido. Continua uma a uma. O estado da seção do ETP só conta quantos faltam, sem repetir cada um.
- **O campo não colore trecho:** a marca é uma camada por cima, com o mesmo texto invisível, sem receber clique. Trocar fonte, borda ou recuo do `Textarea` pede trocar em `ConferenciaNoTexto`.
- **A revisão tem uma lista só,** O Que Conferir no Documento, com o que eram cinco blocos. O aviso de coerência sai da lista quando a divergência ou a origem que mudou já mostra o mesmo dado na mesma seção; na dúvida, fica. No editor da seção ele continua.
- **Uma revisão com IA por documento.** Onde existe a do documento inteiro, melhorar o texto seção a seção fica em Mais Opções. A seção sem texto é contada na revisão e nomeada só em "falta preencher".
- **`MenuDeOpcoes`** é o menu de todo botão com mais de uma forma.

## 217. Levantamento de Mercado em três passos (31/12/2026)

- **Três passos à vista:** Levantar as Alternativas, Escolher Uma, Escrever o Texto. Orientam e não travam: Escrever Agora abre o campo antes da escolha. Com texto na seção ou solução escolhida, ele já vem aberto, e uma vez aberto não se fecha.
- **Adicionar Alternativa** reúne Buscar Compras Parecidas, Aderir a uma Ata e Escrever por Conta Própria. Passar de um para outro não perde o que foi digitado nem a ata lida. O quadro "A solução proposta é Adesão de ATA?" saiu.
- **A leitura da ata cria a alternativa.** Guardar registra a adesão com o que a pessoa conferiu no formulário, sem escolhê-la. A mesma ata volta para a alternativa dela, e quem quiser guarda em outra que já exista. Guardada, a leitura se recolhe. Se guardar falhar depois de criar, a nova tentativa usa a criada.
- **Um botão de IA por momento:** Propor Alternativas até a escolha; depois, Gerar com IA. Propor outras continua em Adicionar Alternativa, e a proposta sem resposta não some da tela.
- **Sem IA ou com a leitura recusada,** a tela diz como registrar a adesão à mão.

## 218. Preços em poucos cliques e um item por linha (31/12/2026)

- **Buscar Preços já busca,** pelo texto do item, sem código do catálogo. Com mais de um item, escolher o item é o pedido. Mais Opções da Busca guarda o código, o Banco de Preços em Saúde, o tipo, os filtros e o município, e diz quantos estão em uso. A busca do ETP e a de ligar a compra a uma alternativa não mudaram.
- **Os compatíveis vêm primeiro;** depois os sem marca, os duvidosos e os incompatíveis. Ao marcar o primeiro preço, a ordem se fixa: a marca da IA que chega depois não move a linha debaixo do clique.
- **No preço coletado,** Corrigir, Desconsiderar, Reconsiderar e Retirar ficam em Opções. Reconferir continua à vista, porque é o próximo passo de quem tem um preço que a base não confirmou. O texto usa a largura toda.
- **Registrar Preço e Pedir a Fornecedores** ficam em Mais Opções, ao lado de Buscar Preços.
- **Com mais de três itens** (`MUITOS_ITENS`), cada um é uma linha com a situação, os pendentes primeiro, e abre ao clicar (`LinhaRecolhivel`). O item sem preço já abre buscando. O que a conferência apontou sobre o item fica dentro dele; o do processo segue no topo. A ordem é a de quando a tela abriu.
- **`LinhaRecolhivel` só monta o conteúdo na primeira abertura,** ao contrário do `BlocoRecolhivel`, e depois o mantém: 80 itens abrem leves e nada digitado se perde.
- **Análise Crítica e Preço de Referência:** os apontamentos seguem a mesma regra, e a tabela com mais de dez itens mostra os pendentes primeiro, com busca e Ver Todos.
- **Medida:** 80 itens com 96 ações à vista, contra 976. O preço entra em três cliques: abrir o item, marcar, importar.

## 219. Uma área só para incorporar, e a manifestação pelo que precisa de resposta (31/12/2026)

- **Status:** Aceito em 31/12/2026. Etapa 7 do plano da simplicidade. Muda as decisões 154 e 158 no passo dos documentos.
- **Contexto:** Incorporar pedia o arquivo em oito áreas, e o servidor leigo precisava saber a diferença entre ETP, TR e Mapa antes de enviar. A tela de Manifestações abria com o quadro e os três caminhos mesmo sem manifestação nenhuma.
- **Decisão:**
  - O passo dos documentos tem uma área de envio. O tipo sai do nome (`tipoPeloNome`) e, sem ele, do título que a leitura por regras acha. Sem IA. O que os dois não dizem é perguntado, e segura o passo.
  - Nome com duas pistas não decide: errar o tipo é pior do que perguntar. A peça que fala de um documento ("parecer sobre o edital") é peça.
  - O arquivo com tipo não muda de lugar sozinho. Se o título diz outro, o aviso oferece mover, e todo tipo se corrige na linha.
  - O mesmo arquivo não entra duas vezes, mas pode trazer dois documentos: "Ele Traz Outro Documento" o usa em outro tipo.
  - Data, autor e número ficam atrás de um botão, com o que já se sabe à vista. Com problema, abrem sozinhos.
  - Sem manifestação, a tela mostra Anexar Manifestação e a data do edital. Os caminhos surgem com a primeira, ou por Mais Opções. Recomeçar fica em Mais Opções até ser pedido, sugerido ou escolhido.
  - A manifestação aberta mostra primeiro os itens a responder. Os já respondidos ficam recolhidos.
  - Um botão de IA por vez: sem item, Ler com IA; com item, Conferir com IA.
- **Consequências:** O envio, a ordem das versões e o que o servidor recebe não mudaram: os testes de incorporar conferem os mesmos pedidos de antes.
- **Alternativas consideradas:** mandar o texto à IA para dizer o tipo: custa, demora, e o título por regras já resolve.

## 220. Listas curtas, menu menor e palavras comuns (31/12/2026)

- **Status:** Aceito em 31/12/2026. Etapa 8 do plano da simplicidade. Muda a decisão 163 no menu do coordenador.
- **Contexto:** Documentos mostrava o acervo inteiro de uma vez. O coordenador tinha a Prontidão numa tela e o lugar de resolver em outra, com quatro seções abertas. As telas usavam siglas que o servidor recém-chegado não conhece.
- **Decisão:**
  - **Documentos em páginas de 20,** com os filtros e a busca valendo para todos. Por processo, a página junta processos inteiros até somar 20 documentos (`emPaginasPorDocumento`): o processo nunca se divide. Filtro, busca ou visão nova começa da primeira página; desfeito o filtro, volta-se à página em que se estava. No celular, os números do alto viram uma linha e cada documento ocupa duas.
  - **Para o coordenador, a Prontidão é o topo dos Padrões do Órgão,** só com o obrigatório que falta; prontos e opcionais a um clique. Ela sai do menu dele, e o endereço antigo leva para lá. Para o servidor, nada muda.
  - **Timbre, Dados do Órgão, Normas e Modelos nascem recolhidos** (`SecaoDaPagina recolhida`). Abrem no clique, pela âncora, pelo atalho da prontidão, pela ação da seção e pelo rascunho recuperado. O conteúdo fica montado: nada digitado se perde ao fechar.
  - **`irParaSecao`** leva à seção da própria página. O navegador não avisa a âncora repetida, e por isso o aviso é nosso.
  - **Palavra comum no lugar da sigla técnica:** Opcional, Código do Catálogo, Preço Máximo da Embalagem, Estado da Tabela, Instrução Normativa 65. Nos documentos gerados, nada muda.
  - **O Que Dizem as Siglas,** no pé do menu, explica as que ficam. Um teste lê as telas e reprova a sigla sem explicação (`lib/siglas`).
- **Consequências:** O coordenador tem cinco entradas no menu. O que o servidor da API recebe não mudou.
- **Alternativas consideradas:** paginar na API: o acervo já vem inteiro para os filtros e as contagens, e a mudança não traria ganho à tela. Explicar cada sigla ao lado dela: enche a tela de texto repetido.
- **Medida:** 600 documentos em 2.149 px no computador e 2.954 px no celular, contra 56.200 px.

## 221. A área que rola recebe foco do teclado (01/01/2027)

- **Status:** Aceito em 01/01/2027. Etapa 9 do plano da simplicidade.
- **Contexto:** A prova final passou o verificador de acessibilidade em 29 telas, no computador e no celular, com tudo o que estava recolhido aberto. Sobrou um defeito, antigo: a tabela larga e a lista alta com rolagem própria não recebiam foco. Quem usa só o teclado não alcançava o que ficava fora da vista.
- **Decisão:** `focoNaRolagem` (`lib/navegador`) é a referência dessas áreas. Ela só entra na ordem do Tab quando há o que rolar e nada dentro recebe foco. No computador, com a tabela inteira à vista, não há parada a mais.
- **Consequências:** Nenhuma violação grave nas telas alteradas. Área nova com `overflow-x-auto` e só texto dentro usa a mesma referência.
- **Alternativas consideradas:** `tabIndex={0}` fixo: cria parada inútil no Tab em toda tabela que cabe na tela.

## 222. Documento pronto com menos botões, e a divergência dita uma vez (01/01/2027)

- **Status:** Aceito em 01/01/2027. Etapa 9 do plano da simplicidade. Completa a decisão 215.
- **Contexto:** Na medida final, o processo com tudo pronto ainda tinha 361 palavras à vista, com meta de 250. Eram quatro botões em cada documento e avisos que repetiam o valor de todos os documentos, inclusive o dos que concordam.
- **Decisão:**
  - **Documento pronto:** Visualizar Documento e Retificar à vista. Revisar Seções, Retificado Fora e o fundamento legal ficam em **Mais Opções**. No processo encerrado, nada muda.
  - **Divergência:** cada valor aparece uma vez, com quem o diz ("Processo, Cotação e TR: R$ 16.037,50 · ETP e Edital: R$ 13.850,00"). A lista completa continua em Ver e Resolver.
  - A Trilha perdeu o subtítulo, que repetia o título.
  - **O medidor** deixou de contar separador, asterisco e texto só do leitor de tela.
- **Consequências:** 272 palavras no mesmo processo, com três divergências abertas (eram 699 antes do plano). As 22 acima da meta são desses avisos, que pedem decisão do servidor e por isso não se escondem.
- **Alternativas consideradas:** recolher as divergências: o servidor poderia encerrar sem vê-las.

## 223. Mensagem curta, sem travessão (01/01/2027)

- **Status:** Aceito em 01/01/2027. Pedido do usuário após a validação do plano da simplicidade.
- **Contexto:** Avisos, alertas e explicações passavam de duas linhas, repetiam o título ou contavam como o sistema funciona por dentro. O servidor precisa de duas coisas: o fato e o que fazer.
- **Decisão:**
  - **Aviso diz o fato e a próxima ação,** nessa ordem. Não repete o título, não explica o mecanismo e não diz o que a própria tela já mostra.
  - **Ciência do envio à IA:** uma frase igual em todas as telas. Diz o que vai, que vai à IA de um terceiro, o que sai mascarado e que nome de pessoa não sai.
  - **Sem travessão** em texto de tela. Vírgula, ponto ou dois-pontos.
  - **Não encurtam:** o texto que entra no documento oficial, a citação legal e o vocabulário de status.
- **Consequências:** O inventário de telas registra cada aviso reescrito. Nenhum aviso, trava ou caminho saiu: mudou só a redação.
- **Alternativas consideradas:** esconder os avisos atrás de um botão: o servidor poderia seguir sem vê-los.

## 224. Onde fica agora (01/01/2027)

- **Uma linha por tela** (processo, editor e preços) diz a quem já usava o sistema o que mudou de lugar. Fechada uma vez, não volta naquele navegador.
- **Só em processo aberto antes de 01/01/2027.** Quem começa depois não vê o aviso, e ele some sozinho quando esses processos terminarem. No encerrado também não aparece.

## 225. O documento é da entidade: a página deixa de mostrar a marca no papel (01/01/2027)

- **Contexto:** Por decisão do dono do produto, o arquivo gerado sai só com o timbre do órgão (ADR-234 do back-end). A página da GovPro ainda anunciava marca d'água, tarja e carimbo.
- **Decisão:** A folha desenhada leva só o timbre da entidade. A seção de segurança jurídica passa a dizer o que o documento traz: o timbre, a assinatura de quem elaborou e o processo e a versão no nome do arquivo.
- **Também sai** o texto de rodapé com o nome da plataforma que o front montava para a entidade e nenhuma tela usava.
- **Revê** a §125 e a §167 no que desenham ou anunciam da marca no documento.

## 226. Dados do Órgão sai da tela (01/01/2027)

- **O bloco Dados do Órgão** (número de servidores e média de processos por mês) sai dos Padrões do Órgão, e o item dele, dos opcionais da Prontidão. Pedia trabalho ao coordenador, com asterisco de obrigatório, e não mudava nada no sistema.
- **O que já foi preenchido fica no banco.** A API continua igual (ADR-097 do back-end); só a tela deixou de usá-la.

## 227. Normas mais claras (01/01/2027)

- **Dois quadros, dois nomes.** A norma da pesquisa de preços "já vem com o GeraDocs e vale até o órgão escolher outra norma". Abaixo, o título "Normas do Órgão" separa o acervo próprio, e a lista vazia diz "Nenhuma norma própria cadastrada", numa linha.
- **"Só a Lei nº 14.133/2021" vira "Lei nº 14.133/2021"**, como a API já escrevia.
- **Validade da pesquisa:** o check "Sem prazo próprio" desabilita o campo. Desmarcado, os meses são obrigatórios. O que vai à API não muda.
- **Aprovação da autoridade** ganha rótulo e moldura, como os outros campos.

## 228. O menu PCA passa a se chamar Painel PCA (01/01/2027)

- **Só o nome do menu muda,** e com ele o atalho da Prontidão que manda para essa tela. O endereço, o título da página e o que a tela faz continuam iguais. Revê a §163 só no rótulo.

## 229. As telas do PCA dizem só o que foi conferido (01/01/2027)

- **Contexto:** correções junto com a ADR-235 do back-end. Nenhum recurso novo.
- **ETP 2 sem plano:** o link, que dizia "Configurações", vai ao Painel PCA e só aparece para o coordenador. O servidor lê "Informe o item abaixo".
- **Adequação orçamentária do TR:** "A contratação consta do plano" só aparece quando tudo foi encontrado nele. O que o servidor informou sai como "Previsão informada por você, não conferida no plano".
- **Importação:** trocar a planilha apaga o motivo da recusa anterior, e o plano de um item fala no singular.

## 230. A importação do PCA aceita a planilha de cada órgão (01/01/2027)

- **Contexto:** a ADR-236 do back-end. Cada órgão publica o PCA num modelo próprio, e a tela pedia cinco colunas na primeira aba.
- **Formatos:** XLSX, XLS, ODS e CSV. PDF e Word seguem de fora, e a recusa diz para enviar a planilha ou o CSV do PNCP.
- **Um texto só:** a lista de colunas sai. Basta uma coluna de descrição ou objeto.
- **Depois de importar,** um quadro curto mostra o que conferir: abas que ficaram de fora e linhas sem número. Sem nada a conferir, não aparece.
