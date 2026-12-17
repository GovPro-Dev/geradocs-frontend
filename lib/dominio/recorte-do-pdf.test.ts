import { describe, expect, it } from "vitest"

import {
  ehPdf,
  nomeDoRecorte,
  precisaDeRecorte,
  recortavel,
  problemaNoEnvioDoArquivo,
  problemaNoIntervaloDoRecorte,
  problemaNoTamanhoDoRecorte,
  problemaParaAbrirORecorte,
  TAMANHO_MAXIMO_PARA_RECORTE,
} from "@/lib/dominio/recorte-do-pdf"

/** O recorte do PDF no navegador (ADR-128 do back-end): as regras da tela. */

const MB = 1024 * 1024

describe("quando o recorte se aplica", () => {
  it("só o PDF se recorta, e só o PDF acima de 20 MB precisa dele", () => {
    expect(ehPdf({ name: "integra.PDF" })).toBe(true)
    expect(ehPdf({ name: "parecer.docx" })).toBe(false)
    expect(recortavel({ name: "integra.pdf", size: 1 })).toBe(true)
    expect(recortavel({ name: "integra.pdf", size: 0 })).toBe(false)
    expect(recortavel({ name: "parecer.docx", size: 1 })).toBe(false)
    expect(precisaDeRecorte({ name: "integra.pdf", size: 20 * MB + 1 })).toBe(true)
    expect(precisaDeRecorte({ name: "integra.pdf", size: 20 * MB })).toBe(false)
    expect(precisaDeRecorte({ name: "parecer.docx", size: 30 * MB })).toBe(false)
  })

  it("o navegador abre até 500 MB", () => {
    expect(TAMANHO_MAXIMO_PARA_RECORTE).toBe(500 * MB)
    expect(problemaParaAbrirORecorte({ size: 500 * MB })).toBeNull()
    expect(problemaParaAbrirORecorte({ size: 500 * MB + 1 })).toBe(
      "O arquivo passa de 500 MB e não abre no navegador. Baixe a peça no GPI e anexe-a.",
    )
  })
})

describe("problemaNoIntervaloDoRecorte", () => {
  it("pede as duas pontas e um intervalo dentro do PDF, da menor para a maior", () => {
    const fora = "Informe um intervalo de páginas entre 1 e 658, da menor para a maior."
    expect(problemaNoIntervaloDoRecorte("", "", 658)).toBe("Informe a primeira e a última página da manifestação.")
    expect(problemaNoIntervaloDoRecorte("300", "", 658)).toBe("Informe a primeira e a última página da manifestação.")
    expect(problemaNoIntervaloDoRecorte("", "304", 658)).toBe("Informe a primeira e a última página da manifestação.")
    expect(problemaNoIntervaloDoRecorte("0", "4", 658)).toBe(fora)
    expect(problemaNoIntervaloDoRecorte("304", "300", 658)).toBe(fora)
    expect(problemaNoIntervaloDoRecorte("650", "659", 658)).toBe(fora)
    expect(problemaNoIntervaloDoRecorte("300", "304", 658)).toBeNull()
    expect(problemaNoIntervaloDoRecorte("658", "658", 658)).toBeNull()
    expect(problemaNoIntervaloDoRecorte("1", "658", 658)).toBeNull()
  })
})

describe("problemaNoTamanhoDoRecorte", () => {
  it("o recorte vai até 20 MB", () => {
    expect(problemaNoTamanhoDoRecorte(20 * MB)).toBeNull()
    expect(problemaNoTamanhoDoRecorte(21 * MB)).toBe("O recorte tem 21,0 MB, acima de 20 MB. Escolha menos páginas.")
  })
})

describe("problemaNoEnvioDoArquivo", () => {
  const integra = { name: "integra.pdf", size: 290 * MB }

  it("a íntegra acima de 20 MB só vai recortada, e o recorte vai como qualquer arquivo", () => {
    expect(problemaNoEnvioDoArquivo(integra, null)).toBe("Recorte as páginas da manifestação: o arquivo passa de 20 MB.")
    expect(problemaNoEnvioDoArquivo({ name: "integra.pdf", size: 500 * MB }, null)).toBe(
      "Recorte as páginas da manifestação: o arquivo passa de 20 MB.",
    )
    expect(problemaNoEnvioDoArquivo({ name: "integra.pdf", size: 500 * MB + 1 }, null)).toBe(
      "Anexe a peça baixada do GPI: o arquivo passa de 500 MB.",
    )
    expect(problemaNoEnvioDoArquivo(integra, { name: "integra (páginas 3 a 7).pdf", size: 2 * MB })).toBeNull()
    expect(problemaNoEnvioDoArquivo(integra, { name: "integra (páginas 3 a 7).pdf", size: 0 })).toBe(
      "O documento está vazio.",
    )
  })

  it("sem recorte, vale a regra de sempre", () => {
    expect(problemaNoEnvioDoArquivo({ name: "parecer.pdf", size: 3 * MB }, null)).toBeNull()
    expect(problemaNoEnvioDoArquivo({ name: "parecer.docx", size: 21 * MB }, null)).toBe(
      "O documento precisa ter no máximo 20 MB.",
    )
    expect(problemaNoEnvioDoArquivo({ name: "parecer.odt", size: MB }, null)).toBe("O documento precisa ser PDF ou DOCX.")
  })
})

describe("nomeDoRecorte", () => {
  it("leva o intervalo no nome do original", () => {
    expect(nomeDoRecorte("integra parte 2.pdf", 300, 304)).toBe("integra parte 2 (páginas 300 a 304).pdf")
    expect(nomeDoRecorte("Integra.PDF", 7, 7)).toBe("Integra (página 7).pdf")
    expect(nomeDoRecorte(".pdf", 1, 2)).toBe("documento (páginas 1 a 2).pdf")
  })

  it("encurta a base, e não o intervalo, para caber nos 200 caracteres do servidor", () => {
    const nome = nomeDoRecorte(`${"a".repeat(240)}.pdf`, 120, 134)
    expect(nome).toHaveLength(200)
    expect(nome.endsWith(" (páginas 120 a 134).pdf")).toBe(true)
    expect(nomeDoRecorte(`${"a".repeat(179)} b.pdf`, 1, 2)).toBe(`${"a".repeat(179)} (páginas 1 a 2).pdf`)
  })
})
