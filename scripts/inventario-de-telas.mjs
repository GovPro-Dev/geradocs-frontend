/**
 * Inventário das telas: toda ação, campo, aviso, bloco e título que o código pode mostrar, inclusive o que só aparece em certas
 * condições. Serve para mudar uma tela sem perder nada dela.
 *
 *   npm run inventario              compara com docs/inventario/base.json e lista o que sumiu sem destino
 *   npm run inventario -- --gravar  grava a base (só no início de um ciclo de mudanças)
 *
 * O item que muda de nome ou deixa de existir ganha uma linha em docs/inventario/destinos.json, com o novo lugar:
 *   { "ação · Adotar": "Detalhe do processo, em Ver Composição" }
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import ts from "typescript"

const RAIZ = fileURLToPath(new URL("..", import.meta.url))
const PASTA = path.join(RAIZ, "docs/inventario")
const BASE = path.join(PASTA, "base.json")
const DESTINOS = path.join(PASTA, "destinos.json")

const ACOES = new Set(["Button", "button", "a", "Link", "FileButton", "Toggle", "summary", "ChoiceCard", "FilterTabs"])
const CAMPOS = new Set([
  "Input", "input", "Textarea", "textarea", "Dropdown", "select", "Checkbox", "FormField", "FileUpload", "MoneyInput",
  "QuantityInput", "SearchInput", "DateInput", "DateTimeInput",
])
const AVISOS = new Set(["InfoBanner", "ValidationMsg"])
const TITULOS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "SectionBlock"])
/** Os atributos que dizem à pessoa o que o elemento é. */
const NOMES = ["label", "title", "titulo", "rotulo", "aria-label", "placeholder", "legend", "alt"]

const arquivos = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return arquivos(p)
    return e.name.endsWith(".tsx") && !/\.(test|spec)\.tsx$/.test(e.name) ? [p] : []
  })

const limpo = (texto) => texto.replace(/\s+/g, " ").trim()

/** Os textos que uma expressão pode mostrar: cada lado de uma condição conta. */
function textos(no) {
  if (!no) return []
  if (ts.isStringLiteralLike(no)) return [limpo(no.text)]
  if (ts.isTemplateExpression(no))
    return [limpo(no.head.text + no.templateSpans.map((s) => "{…}" + s.literal.text).join(""))]
  if (ts.isJsxExpression(no) || ts.isParenthesizedExpression(no) || ts.isAsExpression(no)) return textos(no.expression)
  if (ts.isConditionalExpression(no)) return [...textos(no.whenTrue), ...textos(no.whenFalse)]
  if (ts.isBinaryExpression(no)) {
    const lados = [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(no.operatorToken.kind)
      ? [no.left, no.right]
      : no.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? [no.right] : []
    return lados.flatMap(textos)
  }
  if (ts.isJsxElement(no) || ts.isJsxFragment(no)) return filhos(no.children)
  return []
}

/** O texto corrido dos filhos, com {…} no lugar do dado; condição entre os filhos abre uma variação para cada lado. */
function filhos(nos) {
  let variacoes = [""]
  for (const no of nos) {
    if (ts.isJsxText(no)) variacoes = variacoes.map((v) => v + no.text)
    else if (ts.isJsxSelfClosingElement(no)) continue
    else if (ts.isJsxExpression(no) && !no.expression) continue
    else {
      const opcoes = textos(no)
      const partes = opcoes.length ? opcoes : ts.isJsxExpression(no) ? ["{…}"] : [""]
      variacoes = variacoes.flatMap((v) => partes.map((p) => `${v}${p}`)).slice(0, 12)
    }
  }
  return [...new Set(variacoes.map(limpo))].filter((t) => /\p{L}/u.test(t.replaceAll("{…}", "")))
}

function itensDe(arquivo) {
  const fonte = ts.createSourceFile(arquivo, fs.readFileSync(arquivo, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const itens = []
  const visitar = (no) => {
    if (ts.isJsxElement(no) || ts.isJsxSelfClosingElement(no)) {
      const abre = ts.isJsxElement(no) ? no.openingElement : no
      const nome = abre.tagName.getText(fonte)
      const atributos = new Map(
        abre.attributes.properties.filter(ts.isJsxAttribute).map((a) => [a.name.getText(fonte), a.initializer]),
      )
      const papel = textos(atributos.get("role"))[0]
      const tipo = AVISOS.has(nome) || papel === "alert" || papel === "status" ? "aviso"
        : CAMPOS.has(nome) ? "campo"
        : ACOES.has(nome) || atributos.has("onClick") || papel === "menuitem" ? "ação"
        : TITULOS.has(nome) ? "título"
        : /^[A-Z]/.test(nome) && NOMES.some((n) => atributos.has(n)) ? "bloco" : null
      if (tipo) {
        const doAtributo = NOMES.flatMap((n) => textos(atributos.get(n)))
        const doConteudo = ts.isJsxElement(no) && tipo !== "campo" && tipo !== "bloco" && nome !== "SectionBlock" ? filhos(no.children) : []
        for (const texto of new Set([...doConteudo, ...doAtributo]))
          if (/\p{L}/u.test(texto.replaceAll("{…}", ""))) itens.push({ tipo, texto })
      }
    }
    // Opções de menu e de filtro costumam vir em lista: { label: "Mais Recentes", ... }.
    if (ts.isPropertyAssignment(no) && ["label", "titulo", "rotulo"].includes(no.name.getText(fonte)))
      for (const texto of textos(no.initializer)) if (/\p{L}/u.test(texto)) itens.push({ tipo: "opção", texto })
    ts.forEachChild(no, visitar)
  }
  visitar(fonte)
  const importa = fonte.statements.filter(ts.isImportDeclaration).map((d) => d.moduleSpecifier.text)
  return { itens, importa }
}

const caminho = (p) => path.relative(RAIZ, p).split(path.sep).join("/")
const lidos = new Map(["app", "components"].flatMap((d) => arquivos(path.join(RAIZ, d))).map((a) => [a, itensDe(a)]))

/** O arquivo que um import alcança; nulo quando é pacote ou módulo sem tela. */
function alvo(de, especificador) {
  const bruto = especificador.startsWith("@/") ? path.join(RAIZ, especificador.slice(2))
    : especificador.startsWith(".") ? path.resolve(path.dirname(de), especificador) : null
  return bruto ? [`${bruto}.tsx`, path.join(bruto, "index.tsx")].find((p) => lidos.has(p)) ?? null : null
}

const telasDe = new Map([...lidos.keys()].map((a) => [a, new Set()]))
for (const pagina of [...lidos.keys()].filter((a) => a.endsWith("page.tsx"))) {
  const rota = "/" + caminho(path.dirname(pagina)).split("/").slice(1).filter((p) => !p.startsWith("(")).join("/")
  const fila = [pagina]
  const vistos = new Set(fila)
  while (fila.length) {
    const atual = fila.pop()
    telasDe.get(atual).add(rota)
    for (const i of lidos.get(atual).importa) {
      const p = alvo(atual, i)
      if (!p || vistos.has(p)) continue
      vistos.add(p)
      fila.push(p)
    }
  }
}

const atual = {}
for (const [arquivo, { itens }] of [...lidos].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (!itens.length) continue
  atual[caminho(arquivo)] = { telas: [...telasDe.get(arquivo)].sort(), itens: itens.map((i) => `${i.tipo} · ${i.texto}`) }
}

/** Quantas vezes cada item existe no produto: mudar de arquivo não é perder. */
const contar = (inventario) => {
  const conta = new Map()
  for (const [arquivo, { itens }] of Object.entries(inventario))
    for (const item of itens) conta.set(item, [...(conta.get(item) ?? []), arquivo])
  return conta
}
const total = (i) => Object.values(i).reduce((n, a) => n + a.itens.length, 0)

if (process.argv.includes("--gravar")) {
  fs.mkdirSync(PASTA, { recursive: true })
  fs.writeFileSync(BASE, JSON.stringify(atual, null, 1) + "\n")
  if (!fs.existsSync(DESTINOS)) fs.writeFileSync(DESTINOS, "{}\n")
  console.log(`Base gravada: ${total(atual)} itens em ${Object.keys(atual).length} arquivos.`)
} else {
  const antes = contar(JSON.parse(fs.readFileSync(BASE, "utf8")))
  const agora = contar(atual)
  const destinos = JSON.parse(fs.readFileSync(DESTINOS, "utf8"))
  const perdidos = [...antes].filter(([item, onde]) => (agora.get(item)?.length ?? 0) < onde.length && !destinos[item])
  for (const [item, onde] of perdidos)
    console.log(`${item}\n    antes ${onde.length}, agora ${agora.get(item)?.length ?? 0} · ${[...new Set(onde)].join(", ")}`)
  console.log(perdidos.length
    ? `\n${perdidos.length} itens sem destino. Devolva-os à tela ou diga o novo lugar em docs/inventario/destinos.json.`
    : `Nada se perdeu: ${antes.size} itens distintos conferidos, ${Object.keys(destinos).length} com novo lugar anotado.`)
  process.exitCode = perdidos.length ? 1 : 0
}
