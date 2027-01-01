import fs from "node:fs"
import path from "node:path"

import ts from "typescript"
import { describe, expect, it } from "vitest"

import { SIGLAS } from "@/lib/siglas/siglas"

/** Fora do glossário: formato de arquivo, tamanho, algarismo romano, e o que não é sigla ou não está nas telas do órgão. */
const FORA = new Set([
  ..."PDF DOCX DOC TXT PNG JPEG CSV XLSX XLS ODS MB KB API IP DDD OBJETO".split(" "),
  // Vem com o nome por extenso ao lado, na mesma frase: "Instrução Normativa nº 65 (IN 65)".
  "IN",
])
const ROMANO = /^[IVXL]+$/
/** Páginas públicas e as do administrador da plataforma: não são telas do servidor. */
const OUTRAS_TELAS = /landing|onboarding|admin|mocks|teste|gerado/

function arquivos(pasta: string): string[] {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((item) => {
    const caminho = path.join(pasta, item.name)
    if (OUTRAS_TELAS.test(caminho)) return []
    if (item.isDirectory()) return arquivos(caminho)
    return /\.tsx?$/.test(item.name) && !/\.test\./.test(item.name) ? [caminho] : []
  })
}

/** O texto em português do arquivo: o que está entre as marcas e entre aspas, sem comentário nem código. */
function textos(arquivo: string): string[] {
  const fonte = ts.createSourceFile(arquivo, fs.readFileSync(arquivo, "utf8"), ts.ScriptTarget.Latest, true)
  const achados: string[] = []
  const visitar = (no: ts.Node) => {
    const literal =
      ts.isJsxText(no) ||
      ts.isStringLiteralLike(no) ||
      no.kind === ts.SyntaxKind.TemplateHead ||
      no.kind === ts.SyntaxKind.TemplateMiddle ||
      no.kind === ts.SyntaxKind.TemplateTail
    if (literal) achados.push((no as ts.LiteralLikeNode).text)
    ts.forEachChild(no, visitar)
  }
  visitar(fonte)
  return achados.filter((texto) => /[a-zà-ú]{2,} | [a-zà-ú]{2,}/.test(texto))
}

describe("as siglas das telas (decisão 220)", () => {
  it("toda sigla que aparece nas telas do órgão está explicada", () => {
    const explicadas = new Set(SIGLAS.flatMap(({ sigla }) => sigla.split(/ e |-/)))
    const semExplicacao = new Map<string, string>()
    for (const arquivo of ["app/(app)", "components", "lib"].flatMap(arquivos)) {
      for (const texto of textos(arquivo)) {
        for (const [achada] of texto.matchAll(/\b[A-Z]{2,}s?\b/g)) {
          const sigla = achada.replace(/s$/, "")
          if (!explicadas.has(sigla) && !FORA.has(sigla) && !ROMANO.test(sigla)) semExplicacao.set(sigla, arquivo)
        }
      }
    }
    expect(Object.fromEntries(semExplicacao)).toEqual({})
  })

  it("cada sigla aparece uma vez só", () => {
    expect(new Set(SIGLAS.map(({ sigla }) => sigla)).size).toBe(SIGLAS.length)
  })
})
