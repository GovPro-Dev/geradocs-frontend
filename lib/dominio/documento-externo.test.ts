import { describe, expect, it } from "vitest"

import {
  AUTOR_MAXIMO_EXTERNO,
  TAMANHO_MAXIMO_EXTERNO,
  problemaNaDataDoDocumento,
  problemaNoArquivoExterno,
  problemaNoAutorExterno,
  problemaNoNumeroDaPeca,
  PECA_MAXIMA_EXTERNA,
  problemaNoRascunhoExterno,
  TETO_EXTERNO_MAXIMO_MB,
  formatarMegabytes,
  problemaDeEspaco,
  problemaNoTetoExterno,
  resumoDoEspaco,
  tamanhoNoAviso,
} from "@/lib/dominio"
import type { EspacoExterno } from "@/lib/types"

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

describe("o número da peça (ADR-109 do back-end)", () => {
  it("é opcional; tem no máximo 40 caracteres, sem os espaços das pontas", () => {
    expect(problemaNoNumeroDaPeca("")).toBeNull()
    expect(problemaNoNumeroDaPeca(` ${"9".repeat(PECA_MAXIMA_EXTERNA)} `)).toBeNull()
    expect(problemaNoNumeroDaPeca("9".repeat(41))).toBe("O número da peça precisa ter no máximo 40 caracteres.")
  })

  it("entra no rascunho depois da data", () => {
    const arquivo = { name: "etp.pdf", size: 10 }
    expect(problemaNoRascunhoExterno({ arquivo, autor: "", datadoEm: "", peca: "9".repeat(41) }, HOJE)).toBe(
      "O número da peça precisa ter no máximo 40 caracteres.",
    )
    expect(problemaNoRascunhoExterno({ arquivo, autor: "", datadoEm: "2999-01-01", peca: "9".repeat(41) }, HOJE)).toBe(
      "A data do documento não pode ser futura.",
    )
    expect(problemaNoRascunhoExterno({ arquivo, autor: "", datadoEm: "", peca: "17" }, HOJE)).toBeNull()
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

  it("a data pela metade ou que não existe não passa como data", () => {
    // Sem esta conferência, "07/10" seria comparado como texto e cairia em
    // "anterior a 01/04/2021", que não é o problema.
    expect(problemaNaDataDoDocumento("07/10", HOJE)).toBe("Data incompleta. Use dd/mm/aaaa.")
    expect(problemaNaDataDoDocumento("31/02/2025", HOJE)).toBe("Esta data não existe. Confira o dia e o mês.")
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

/** O espaço dos documentos de fora do órgão, com as recusas do servidor (ADR-106 do back-end). */
const MB = 1024 * 1024
const espaco = (teto: number, ocupado: number): EspacoExterno => ({
  teto,
  ocupado,
  restante: Math.max(0, teto - ocupado),
  definido: true,
})

describe("o tamanho nos avisos, como o servidor escreve", () => {
  it("megabytes com no máximo uma casa, quilobytes inteiros e nunca menos de 1 KB", () => {
    expect(tamanhoNoAviso(100 * MB)).toBe("100 MB")
    expect(tamanhoNoAviso(1.5 * MB)).toBe("1,5 MB")
    expect(tamanhoNoAviso(MB)).toBe("1 MB")
    expect(tamanhoNoAviso(4096 * MB)).toBe("4.096 MB")
    expect(tamanhoNoAviso(1500.5 * MB)).toBe("1.500,5 MB")
    expect(tamanhoNoAviso(1.25 * MB)).toBe("1,3 MB")
    expect(tamanhoNoAviso(1_258_291)).toBe("1,2 MB")
    expect(tamanhoNoAviso(MB - 1)).toBe("1.024 KB")
    expect(tamanhoNoAviso(1536)).toBe("2 KB")
    expect(tamanhoNoAviso(1024)).toBe("1 KB")
    expect(tamanhoNoAviso(1)).toBe("1 KB")
  })

  it("o teto em megabytes inteiros, com separador de milhar", () => {
    expect(formatarMegabytes(0)).toBe("0 MB")
    expect(formatarMegabytes(100 * MB)).toBe("100 MB")
    expect(formatarMegabytes(4096 * MB)).toBe("4.096 MB")
  })
})

describe("o teto que o administrador digita", () => {
  it("aceita megabytes inteiros de 0 a 4.096, com espaços em volta", () => {
    expect(TETO_EXTERNO_MAXIMO_MB).toBe(4096)
    for (const valor of ["0", "1", "100", " 250 ", "4096", "0100"]) expect(problemaNoTetoExterno(valor)).toBeNull()
  })

  it("recusa fração, negativo, acima do máximo, texto e vazio", () => {
    for (const valor of ["1,5", "1.5", "-1", "4097", "99999", "abc", "", "1e3"]) {
      expect(problemaNoTetoExterno(valor)).toBe("O teto vai de 0 a 4.096 MB, em megabytes inteiros.")
    }
  })
})

describe("os arquivos contra o espaço do órgão", () => {
  it("sem o espaço lido, sem arquivo ou cabendo exatamente, não barra", () => {
    expect(problemaDeEspaco([50 * MB], undefined)).toBeNull()
    expect(problemaDeEspaco([], espaco(0, 0))).toBeNull()
    expect(problemaDeEspaco([0], espaco(0, 0))).toBeNull()
    expect(problemaDeEspaco([MB, MB], espaco(2 * MB, 0))).toBeNull()
  })

  it("teto zero: o envio está desligado", () => {
    expect(problemaDeEspaco([1], espaco(0, 0))).toBe(
      "O envio de documentos feitos fora está desligado para o órgão. Fale com o administrador da plataforma para liberar.",
    )
  })

  it("nada sobrando, inclusive com o teto baixado abaixo do ocupado: chegou ao limite", () => {
    const limite =
      "Os documentos feitos fora do órgão chegaram ao limite de 100 MB. Fale com o administrador da plataforma para enviar outro arquivo."
    expect(problemaDeEspaco([1], espaco(100 * MB, 100 * MB))).toBe(limite)
    expect(problemaDeEspaco([1], espaco(100 * MB, 150 * MB))).toBe(limite)
  })

  it("um arquivo maior que o que resta: a mesma recusa do servidor", () => {
    expect(problemaDeEspaco([1.5 * MB], espaco(2 * MB, 0.5 * MB))).toBeNull()
    expect(problemaDeEspaco([1.5 * MB + 1], espaco(2 * MB, 0.5 * MB))).toBe(
      "O arquivo não cabe no espaço dos documentos feitos fora do órgão: restam 1,5 MB de 2 MB. Fale com o administrador da plataforma para ampliar o limite.",
    )
  })

  it("vários arquivos que, somados, não cabem: diz a soma", () => {
    expect(problemaDeEspaco([MB, 0, MB], espaco(2 * MB, 0.5 * MB))).toBe(
      "Os documentos de fora somam 2 MB, e restam 1,5 MB de 2 MB no espaço do órgão. Fale com o administrador da plataforma para ampliar o limite.",
    )
  })
})

describe("o espaço em uma linha", () => {
  it("livre, esgotado e desligado", () => {
    expect(resumoDoEspaco(espaco(100 * MB, 0))).toBe("Espaço do órgão para documentos de fora: 100 MB livres de 100 MB.")
    expect(resumoDoEspaco(espaco(4096 * MB, 1024))).toBe(
      "Espaço do órgão para documentos de fora: 4.096 MB livres de 4.096 MB.",
    )
    expect(resumoDoEspaco(espaco(100 * MB, 100 * MB))).toBe(
      "Espaço do órgão para documentos de fora esgotado: o limite é de 100 MB.",
    )
    expect(resumoDoEspaco(espaco(0, 0))).toBe("Envio de documentos de fora desligado para o órgão.")
  })
})
