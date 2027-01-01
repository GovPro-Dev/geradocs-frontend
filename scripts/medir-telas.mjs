/**
 * Mede o que cada tela pede de quem usa: palavras à vista, ações clicáveis, botões de IA, altura e a que distância do
 * topo começa o que importa. Roda contra um sistema no ar, com a lista de telas num arquivo à parte.
 *
 *   MEDIR_URL=http://localhost:3000 MEDIR_LISTA=telas.json MEDIR_CONTAS=contas.json \
 *     node scripts/medir-telas.mjs [filtro] [--comparar antes.json] [--saida agora.json]
 *
 * telas.json:  [{ "nome": "detalhe-cheio", "caminho": "/processos/detalhe?id=...", "conta": "servidor",
 *                 "alvo": "Documentos do Processo", "metas": { "palavras": 250, "alvoPx": 500 } }]
 * contas.json: { "servidor": ["cpf", "senha"] }. Só conta de teste, e o arquivo fica fora do repositório.
 */
import fs from "node:fs"

import { chromium } from "@playwright/test"

const { MEDIR_URL = "http://localhost:3000", MEDIR_LISTA, MEDIR_CONTAS } = process.env
if (!MEDIR_LISTA || !MEDIR_CONTAS) {
  console.error("Informe MEDIR_LISTA e MEDIR_CONTAS.")
  process.exit(2)
}
const args = process.argv.slice(2)
const opcao = (nome) => (args.includes(nome) ? args[args.indexOf(nome) + 1] : null)
const filtro = args[0] && !args[0].startsWith("--") ? new RegExp(args[0]) : null
const contas = JSON.parse(fs.readFileSync(MEDIR_CONTAS, "utf8"))
const lista = JSON.parse(fs.readFileSync(MEDIR_LISTA, "utf8")).filter((t) => !filtro || filtro.test(t.nome))
const antes = opcao("--comparar") ? JSON.parse(fs.readFileSync(opcao("--comparar"), "utf8")) : {}

const TELAS = {
  computador: { viewport: { width: 1366, height: 768 } },
  celular: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}

async function assentar(page) {
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(400)
}

const medir = (page, alvo) =>
  page.evaluate((procurado) => {
    const raiz = document.querySelector("main") ?? document.body
    const visivel = (e) => {
      const r = e.getBoundingClientRect()
      return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden" && !e.closest(".sr-only")
    }
    const nome = (e) => (e.innerText || e.getAttribute("aria-label") || e.placeholder || "").trim().replace(/\s+/g, " ")
    const texto = raiz.innerText.trim()
    // Separador e asterisco não são palavras, e o texto só do leitor de tela não está à vista.
    const soParaLeitor = [...raiz.querySelectorAll(".sr-only")].filter((e) => e.innerText && !e.parentElement.closest(".sr-only"))
      .reduce((soma, e) => soma + e.innerText.trim().split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length, 0)
    const acoes = [...raiz.querySelectorAll("button,a[href],input,select,textarea,[role=button],[contenteditable=true]")]
      .filter(visivel)
    let altura = document.scrollingElement.scrollHeight
    let rolado = document.scrollingElement
    for (const e of [raiz, ...raiz.querySelectorAll("*")])
      if (e.scrollHeight > altura && (e === raiz || /auto|scroll/.test(getComputedStyle(e).overflowY))) {
        altura = e.scrollHeight
        rolado = e
      }
    const achado = procurado && [...raiz.querySelectorAll("h1,h2,h3,h4,button,a")].filter(visivel)
      .find((e) => nome(e).startsWith(procurado))
    return {
      palavras: texto.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length - soParaLeitor,
      acoes: acoes.length,
      ia: acoes.filter((e) => /\bIA\b/.test(nome(e))).length,
      altura,
      alvoPx: achado ? Math.round(achado.getBoundingClientRect().top + rolado.scrollTop) : null,
    }
  }, alvo ?? null)

async function entrar(navegador, conta, aparelho) {
  const contexto = await navegador.newContext({ ...TELAS[aparelho], locale: "pt-BR", timezoneId: "America/Sao_Paulo" })
  const page = await contexto.newPage()
  await page.goto(MEDIR_URL + "/login", { timeout: 90_000 })
  const senha = page.locator("input[type=password]")
  await senha.waitFor({ timeout: 60_000 })
  await page.waitForTimeout(800)
  await page.locator("input").first().fill(contas[conta][0])
  await senha.fill(contas[conta][1])
  await senha.press("Enter")
  await page.waitForURL((u) => !u.pathname.includes("login"), { timeout: 30_000 })
  return page
}

// Uma sessão por conta: a segunda sessão da mesma conta derruba a primeira.
const filas = new Map()
for (const tela of lista) filas.set(tela.conta, [...(filas.get(tela.conta) ?? []), tela])
const navegador = await chromium.launch()
const saida = {}
await Promise.all([...filas].map(async ([conta, telas]) => {
  for (const aparelho of Object.keys(TELAS)) {
    const page = await entrar(navegador, conta, aparelho)
    for (const tela of telas) {
      const chave = `${tela.nome}@${aparelho}`
      try {
        await page.goto(MEDIR_URL + tela.caminho, { timeout: 40_000 })
        await assentar(page)
        saida[chave] = await medir(page, tela.alvo)
      } catch (erro) {
        saida[chave] = { erro: String(erro.message).split("\n")[0].slice(0, 120) }
      }
    }
    await page.context().close()
  }
}))
await navegador.close()

let fora = 0
for (const tela of lista)
  for (const aparelho of Object.keys(TELAS)) {
    const chave = `${tela.nome}@${aparelho}`
    const m = saida[chave]
    if (m.erro) {
      fora++
      console.log(chave.padEnd(34), "ERRO", m.erro)
      continue
    }
    const partes = ["palavras", "acoes", "ia", "altura", "alvoPx"].map((k) => {
      const velho = antes[chave]?.[k]
      // A altura do celular é outra coisa: a meta vale para o computador, salvo a que diz o contrário.
      const meta = aparelho === "computador" ? tela.metas?.[k] : tela.metasCelular?.[k]
      const acima = meta != null && (m[k] == null || m[k] > meta)
      if (acima) fora++
      return `${k} ${m[k] ?? "sem"}${velho != null && velho !== m[k] ? ` (era ${velho})` : ""}${acima ? ` [meta ${meta}]` : ""}`
    })
    console.log(chave.padEnd(34), partes.join(" · "))
  }
if (opcao("--saida")) fs.writeFileSync(opcao("--saida"), JSON.stringify(saida, null, 1) + "\n")
console.log(`\n${Object.keys(saida).length} medidas, ${fora} fora da meta ou com erro.`)
