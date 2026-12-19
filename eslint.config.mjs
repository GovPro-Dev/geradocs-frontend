import { defineConfig, globalIgnores } from "eslint/config"
import nextCoreWebVitals from "eslint-config-next/core-web-vitals"
import nextTypescript from "eslint-config-next/typescript"

// ─── Aderência ao DS no regime Tailwind (utility-first) ─────────────────────
// A fonte única de verdade das cores/fontes/raios é o bloco @theme de
// app/globals.css. Cores devem vir de classes de token (bg-royal,
// text-tint-success-fg...), NUNCA de hex cru nem de valores arbitrários de
// cor no Tailwind (bg-[#2563EB]). Valores estruturais pontuais em brackets
// (min-w-[560px] de tabela rolável) continuam permitidos — são o
// equivalente utility-first das "dimensões pontuais" que antes eram números.
const TOKENS_DO_DS = [
  {
    selector: "Literal[value=/#[0-9a-fA-F]{3,8}\\b/]",
    message: "Cor hex crua — use uma classe de token do design system (ex.: bg-royal, text-tint-success-fg).",
  },
  {
    selector: "Literal[value=/-\\[#[0-9a-fA-F]/]",
    message: "Cor arbitrária no Tailwind (bg-[#...]) burla o @theme — use a classe de token correspondente.",
  },
  {
    selector: "Literal[value=/-\\[rgb/]",
    message: "Cor arbitrária no Tailwind (…-[rgb(...)]) burla o @theme — use a classe de token correspondente.",
  },
  {
    selector: "Literal[value=/\\btext-\\[[0-9]/]",
    message: "Tamanho de fonte arbitrário (text-[NNpx]) burla a escala tipográfica — use text-xs/sm/base/md/lg/xl/2xl.",
  },
]

// ─── Controles de formulário só do kit ──────────────────────────────────────
// Lista, caixa de marcar, data e arquivo nativos se desenham do jeito de cada
// sistema (o calendário do Chrome, o do Safari, o do Windows). As telas usam os
// do kit em `components/ui`, que é o único lugar onde o controle nativo pode
// aparecer, escondido por baixo do desenho da plataforma.
const CONTROLES_DO_KIT = [
  {
    selector: "JSXOpeningElement[name.name='select']",
    message: "Lista nativa fora do kit — use o Dropdown de @/components/ui.",
  },
  {
    selector: "JSXOpeningElement[name.name='input'] > JSXAttribute[name.name='type'][value.value=/^(checkbox|radio)$/]",
    message: "Caixa de marcar nativa fora do kit — use a Checkbox (ou o Toggle) de @/components/ui.",
  },
  {
    selector:
      "JSXOpeningElement[name.name='input'] > JSXAttribute[name.name='type'][value.value=/^(date|datetime-local|time|month|week)$/]",
    message: "Data nativa fora do kit — use o DateInput (ou o DateTimeInput) de @/components/ui.",
  },
  {
    selector: "JSXOpeningElement[name.name='input'] > JSXAttribute[name.name='type'][value.value='file']",
    message: "Arquivo nativo fora do kit — use o FileUpload (área de soltar) ou o FileButton de @/components/ui.",
  },
]

const config = defineConfig([
  globalIgnores([
    "node_modules/**",
    ".next/**",
    "out/**",
    "design_system/**",
    "next-env.d.ts",
    // Skills instaladas por terceiros: código de agente, não do produto.
    // Lintá-las mistura aviso alheio com aviso nosso e esconde o que importa.
    ".claude/**",
    ".agents/**",
    // Tipos gerados do contrato OpenAPI: alterá-los à mão é o que este arquivo
    // existe para impedir, então lintá-los não muda nada.
    "lib/api/gerado/**",
  ]),
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...TOKENS_DO_DS],
    },
  },
  {
    files: ["app/**/*.tsx", "components/**/*.tsx"],
    ignores: ["components/ui/**"],
    rules: {
      "no-restricted-syntax": ["error", ...TOKENS_DO_DS, ...CONTROLES_DO_KIT],
    },
  },
])

export default config
