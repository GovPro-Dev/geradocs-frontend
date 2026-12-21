import { describe, expect, it } from "vitest"

import {
  ESPECIES_DA_PECA,
  especieSugerida,
  nomeSugeridoDaPeca,
  pecaDoArquivo,
  problemaNaPeca,
  problemaNoMotivoDaRetirada,
  problemaNoNomeDaPeca,
  tamanhosDasPecas,
} from "@/lib/dominio/outras-pecas"

/** A outra peça dos autos (ADR-141 do back-end), antes de subir. */

const HOJE = "2026-12-20"
const arquivo = (name: string, size = 1000) => ({ name, size })

describe("o nome e a espécie sugeridos pelo arquivo", () => {
  it("o nome é o do arquivo sem a extensão, com sublinhados e espaços repetidos limpos", () => {
    expect(nomeSugeridoDaPeca("Parecer jurídico 31-2025.pdf")).toBe("Parecer jurídico 31-2025")
    expect(nomeSugeridoDaPeca("  certidao__negativa   fgts .docx")).toBe("certidao negativa fgts")
    expect(nomeSugeridoDaPeca("sem extensao")).toBe("sem extensao")
    // Só a extensão: fica o nome inteiro, que é o que há.
    expect(nomeSugeridoDaPeca(".pdf")).toBe(".pdf")
    expect(nomeSugeridoDaPeca(`${"a".repeat(300)}.pdf`)).toHaveLength(255)
  })

  it("a espécie vem do nome, sem acento nem caixa; sem pista é Outra", () => {
    expect(especieSugerida("PARECER_JURIDICO.pdf")).toBe("Parecer")
    expect(especieSugerida("Despacho do prefeito.pdf")).toBe("Despacho")
    expect(especieSugerida("Certidão negativa.pdf")).toBe("Certidão")
    expect(especieSugerida("certidao fgts.pdf")).toBe("Certidão")
    expect(especieSugerida("Publicação do aviso.pdf")).toBe("Publicação")
    expect(especieSugerida("extrato do contrato.pdf")).toBe("Publicação")
    expect(especieSugerida("Diário Oficial 12-03.pdf")).toBe("Publicação")
    expect(especieSugerida("DOM 1234.pdf")).toBe("Publicação")
    expect(especieSugerida("ata da sessão.pdf")).toBe("Outra")
    // "dom" dentro de outra palavra não é o Diário Oficial do Município.
    expect(especieSugerida("domicilio.pdf")).toBe("Outra")
  })

  it("a peça nova nasce com o nome e a espécie sugeridos, e o resto em branco", () => {
    expect(pecaDoArquivo("x", arquivo("Despacho 12.pdf"))).toEqual({
      id: "x",
      arquivo: arquivo("Despacho 12.pdf"),
      especie: "Despacho",
      nome: "Despacho 12",
      datadaEm: "",
      peca: "",
    })
    expect(ESPECIES_DA_PECA).toEqual(["Parecer", "Despacho", "Certidão", "Publicação", "Outra"])
  })
})

describe("as regras antes de subir", () => {
  it("o nome é obrigatório e cabe em 255 caracteres, contados como o servidor guarda", () => {
    expect(problemaNoNomeDaPeca("   ")).toBe("Informe o nome da peça.")
    expect(problemaNoNomeDaPeca("a".repeat(256))).toBe("O nome da peça precisa ter no máximo 255 caracteres.")
    expect(problemaNoNomeDaPeca(` ${"a".repeat(255)}  `)).toBeNull()
    expect(problemaNoNomeDaPeca("Parecer    jurídico")).toBeNull()
  })

  it("o motivo da retirada é obrigatório e cabe em 1.000 caracteres", () => {
    expect(problemaNoMotivoDaRetirada(" ")).toBe("Informe por que a peça sai do processo.")
    expect(problemaNoMotivoDaRetirada("a".repeat(1001))).toBe("O motivo precisa ter no máximo 1.000 caracteres.")
    expect(problemaNoMotivoDaRetirada(` ${"a".repeat(1000)} `)).toBeNull()
  })

  it("o primeiro problema da peça: arquivo, nome, data e número, nessa ordem", () => {
    const boa = { ...pecaDoArquivo("x", arquivo("parecer.pdf")), datadaEm: "2025-01-10", peca: "12" }
    expect(problemaNaPeca(boa, HOJE)).toBeNull()
    expect(problemaNaPeca({ ...boa, arquivo: arquivo("parecer.odt") }, HOJE)).toBe("O documento precisa ser PDF ou DOCX.")
    expect(problemaNaPeca({ ...boa, nome: "" }, HOJE)).toBe("Informe o nome da peça.")
    expect(problemaNaPeca({ ...boa, datadaEm: "2027-01-01" }, HOJE)).toBe("A data do documento não pode ser futura.")
    expect(problemaNaPeca({ ...boa, peca: "1".repeat(41) }, HOJE)).toBe(
      "O número da peça precisa ter no máximo 40 caracteres.",
    )
    // Sem a data de hoje, vale a de Brasília.
    expect(problemaNaPeca(boa)).toBeNull()
  })

  it("só o arquivo que passou nas regras conta no espaço do órgão", () => {
    const pecas = [
      pecaDoArquivo("a", arquivo("a.pdf", 10)),
      pecaDoArquivo("b", arquivo("b.odt", 20)),
      pecaDoArquivo("c", arquivo("c.docx", 30)),
    ]
    expect(tamanhosDasPecas(pecas)).toEqual([10, 30])
  })
})
