import { describe, expect, it } from "vitest"

import {
  AUTOR_MAXIMO_EXTERNO,
  TAMANHO_MAXIMO_EXTERNO,
  problemaNaDataDoDocumento,
  problemaNoArquivoExterno,
  problemaNoAutorExterno,
  problemaNoRascunhoExterno,
} from "@/lib/dominio"

/** As regras do documento feito fora, as mesmas do servidor (ADR-105 do back-end). */
const HOJE = "2026-12-12"

describe("o arquivo", () => {
  it("aceita PDF e DOCX, em qualquer caixa, de 1 byte a 20 MB", () => {
    expect(problemaNoArquivoExterno({ name: "etp.pdf", size: 1 })).toBeNull()
    expect(problemaNoArquivoExterno({ name: "TR.DOCX", size: TAMANHO_MAXIMO_EXTERNO })).toBeNull()
    expect(TAMANHO_MAXIMO_EXTERNO).toBe(20 * 1024 * 1024)
  })

  it("recusa outro formato, o vazio e o maior que 20 MB", () => {
    expect(problemaNoArquivoExterno({ name: "etp.doc", size: 10 })).toBe("O documento precisa ser PDF ou DOCX.")
    expect(problemaNoArquivoExterno({ name: "etp.pdf.exe", size: 10 })).toBe("O documento precisa ser PDF ou DOCX.")
    expect(problemaNoArquivoExterno({ name: "pdf", size: 10 })).toBe("O documento precisa ser PDF ou DOCX.")
    expect(problemaNoArquivoExterno({ name: "etp.pdf", size: 0 })).toBe("O documento está vazio.")
    expect(problemaNoArquivoExterno({ name: "etp.pdf", size: TAMANHO_MAXIMO_EXTERNO + 1 })).toBe(
      "O documento precisa ter no máximo 20 MB.",
    )
  })
})

describe("quem elaborou", () => {
  it("é opcional e tem até 200 caracteres, contados sem os espaços das pontas", () => {
    expect(problemaNoAutorExterno("")).toBeNull()
    expect(problemaNoAutorExterno(` ${"a".repeat(AUTOR_MAXIMO_EXTERNO)} `)).toBeNull()
    expect(problemaNoAutorExterno("a".repeat(201))).toBe(
      "Quem elaborou o documento precisa ter no máximo 200 caracteres.",
    )
  })
})

describe("a data do documento", () => {
  it("é opcional; vale de 01/04/2021 até hoje em Brasília", () => {
    expect(problemaNaDataDoDocumento("", HOJE)).toBeNull()
    expect(problemaNaDataDoDocumento("2021-04-01", HOJE)).toBeNull()
    expect(problemaNaDataDoDocumento(HOJE, HOJE)).toBeNull()
    expect(problemaNaDataDoDocumento("2026-12-13", HOJE)).toBe("A data do documento não pode ser futura.")
    expect(problemaNaDataDoDocumento("2021-03-31", HOJE)).toBe(
      "A data do documento não pode ser anterior a 01/04/2021, quando a Lei 14.133 foi publicada.",
    )
  })

  it("sem o dia informado, compara com hoje em Brasília", () => {
    expect(problemaNaDataDoDocumento("2999-01-01")).toBe("A data do documento não pode ser futura.")
  })
})

describe("o rascunho do assistente", () => {
  it("sem arquivo não há o que conferir", () => {
    expect(problemaNoRascunhoExterno({ arquivo: null, autor: "a".repeat(300), datadoEm: "2999-01-01" }, HOJE)).toBeNull()
  })

  it("com arquivo, o primeiro problema é o que aparece: arquivo, depois quem elaborou, depois a data", () => {
    const arquivo = { name: "etp.pdf", size: 10 }
    expect(problemaNoRascunhoExterno({ arquivo, autor: "Maria", datadoEm: "2025-10-20" }, HOJE)).toBeNull()
    expect(
      problemaNoRascunhoExterno({ arquivo: { name: "etp.txt", size: 10 }, autor: "a".repeat(201), datadoEm: "2999-01-01" }, HOJE),
    ).toBe("O documento precisa ser PDF ou DOCX.")
    expect(problemaNoRascunhoExterno({ arquivo, autor: "a".repeat(201), datadoEm: "2999-01-01" }, HOJE)).toBe(
      "Quem elaborou o documento precisa ter no máximo 200 caracteres.",
    )
    expect(problemaNoRascunhoExterno({ arquivo, autor: "", datadoEm: "2999-01-01" }, HOJE)).toBe(
      "A data do documento não pode ser futura.",
    )
    expect(problemaNoRascunhoExterno({ arquivo, autor: "", datadoEm: "" })).toBeNull()
  })
})
