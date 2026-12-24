import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

/**
 * Suíte de testes do front-end. O gate de cobertura vale para `lib/**` — é onde
 * mora domínio e dados; telas e componentes são cobertos por cenário nomeado, não
 * por percentual.
 *
 * **Sem exclusões de conveniência desde 22/08/2026.** `client.ts` e `hooks.ts`
 * ficaram de fora até o Bloco 10, sob a justificativa de que um era "o mock
 * encolhendo" e o outro, "invólucro do TanStack". As duas envelheceram: 22
 * funções da fachada já falavam com o servidor, e as escolhas de invalidação dos
 * hooks são regra de produto. Fora do gate, elas escondiam dois defeitos reais —
 * encerrar processo e editar usuário procuravam nas fixtures gente que só
 * existia no servidor.
 *
 * Sem plugin do React: o transformador do Vite resolve TSX sozinho. O arquivo é
 * `.mts` porque o `package.json` não declara `type: module` — como `.ts`, o Vite
 * o carregaria como CommonJS e avisaria a cada execução.
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    globals: true,
    // Dois projetos, separados pelo nome do arquivo: `.test.ts` é lógica e roda em
    // Node; `.test.tsx` precisa de DOM e roda em jsdom. Montar o jsdom custa mais
    // que a maioria dos testes de lógica, e no CI ele era montado 105 vezes à toa
    // (decisão 164). Teste novo que use `window` ou `render` leva a extensão `.tsx`.
    projects: [
      {
        extends: true,
        test: {
          name: "logica",
          // Um módulo por processo, e não por arquivo: 4,5 s em vez de 18 no CI (decisão
          // 184). Teste de lógica que mexa em global ou relógio desfaz no `afterEach`.
          isolate: false,
          environment: "node",
          setupFiles: ["./lib/teste/setup.ts"],
          include: ["{app,components,lib}/**/*.{test,spec}.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "tela",
          // Threads sobem mais rápido que processos, e cada arquivo segue isolado.
          pool: "threads",
          environment: "jsdom",
          setupFiles: ["./lib/teste/setup.ts", "./lib/teste/setup-tela.ts"],
          include: ["{app,components,lib}/**/*.{test,spec}.tsx"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts"],
      exclude: [
        "lib/mocks/**",
        "lib/teste/**",
        "lib/api/gerado/**",
        "**/*.test.ts",
      ],
      reporter: ["text", "lcov"],
      thresholds: {
        // Piso absoluto, não catraca. Foi catraca de 20 a 21/08/2026, subindo
        // de 11% a cada bloco; ao fechar o Bloco 7 chegou a 100 nos quatro
        // números, e a partir daqui qualquer queda é regressão.
        lines: 100,
        functions: 100,
        statements: 100,
        // Branch foi o último a chegar. O que faltava eram fallbacks `??` que
        // existiam só para satisfazer o compilador, porque a especificação
        // declarava todo campo como opcional; com o contrato afirmando
        // `required`, eles viraram código sem caminho e saíram.
        branches: 100,
      },
    },
  },
})
