import { describe, expect, it } from "vitest"

import {
  avisoDoEncerrado,
  celulasDoQuadro,
  encerraOProcesso,
  problemaNaDecisao,
  problemaNoMotivoDeDesfazer,
  ROTULO_DO_DESFECHO,
  TEXTO_DA_DECISAO_MAXIMO,
  MARCADORES_DA_SUGESTAO,
  problemaNaSugestaoDeArquivamento,
  problemaNoTextoDoDespacho,
  situacaoDosItens,
  TEXTO_DO_DESPACHO_MAXIMO,
} from "@/lib/dominio"

describe("o texto do despacho", () => {
  it("em branco pede o texto; o limite conta o texto aparado", () => {
    expect(problemaNoTextoDoDespacho("  \n ")).toBe("Escreva o texto do despacho antes de confirmar.")
    expect(problemaNoTextoDoDespacho(` ${"a".repeat(TEXTO_DO_DESPACHO_MAXIMO)}  `)).toBeNull()
    expect(problemaNoTextoDoDespacho("a".repeat(TEXTO_DO_DESPACHO_MAXIMO + 1))).toBe(
      "O texto do despacho passa de 20.000 caracteres.",
    )
  })
})

describe("o quadro guardado", () => {
  it("vira cabeçalho e linhas, sem linha vazia", () => {
    const quadro = 'ITEM | APONTAMENTO | TRECHO\n1 | Juntar a CND | "juntar" (p. 2)\n\n2 | Corrigir / ajustar | "x"'
    expect(celulasDoQuadro(quadro)).toEqual({
      cabecalho: ["ITEM", "APONTAMENTO", "TRECHO"],
      linhas: [
        ["1", "Juntar a CND", '"juntar" (p. 2)'],
        ["2", "Corrigir / ajustar", '"x"'],
      ],
    })
    expect(celulasDoQuadro("")).toEqual({ cabecalho: [""], linhas: [] })
  })
})

describe("a situação dos itens", () => {
  it("diz quantos estão em aberto, no singular e no plural", () => {
    expect(situacaoDosItens(0, 1)).toBe("O item está resolvido")
    expect(situacaoDosItens(0, 3)).toBe("Os 3 itens estão resolvidos")
    expect(situacaoDosItens(1, 1)).toBe("1 de 1 item em aberto")
    expect(situacaoDosItens(2, 3)).toBe("2 de 3 itens em aberto")
  })
})

describe("o despacho de sugestão de arquivamento (ADR-123)", () => {
  it("vale a regra do texto, e cada marcador por preencher trava, na ordem do texto proposto", () => {
    const [motivos, orientacoes] = MARCADORES_DA_SUGESTAO
    expect(problemaNaSugestaoDeArquivamento(" ")).toBe("Escreva o texto do despacho antes de confirmar.")
    expect(problemaNaSugestaoDeArquivamento("a".repeat(TEXTO_DO_DESPACHO_MAXIMO + 1))).toBe(
      "O texto do despacho passa de 20.000 caracteres.",
    )
    expect(problemaNaSugestaoDeArquivamento(`3. ${motivos}\n6. ${orientacoes}`)).toBe(
      `Preencha o trecho ${motivos} antes de confirmar: o despacho vai à autoridade.`,
    )
    expect(problemaNaSugestaoDeArquivamento(`6. ${orientacoes}`)).toBe(
      `Preencha o trecho ${orientacoes} antes de confirmar: o despacho vai à autoridade.`,
    )
  })

  it("outro colchete qualquer passa", () => {
    expect(problemaNaSugestaoDeArquivamento("Ver o item [2] do parecer. [Diga por que]")).toBeNull()
  })
})

describe("a decisão da autoridade (ADR-125)", () => {
  it("arquivado, revogado e anulado encerram; o saneamento não", () => {
    expect(Object.values(ROTULO_DO_DESFECHO)).toEqual(["Arquivado", "Revogado", "Anulado", "Retorno para saneamento"])
    expect(encerraOProcesso("ARCHIVED")).toBe(true)
    expect(encerraOProcesso("REVOKED")).toBe(true)
    expect(encerraOProcesso("ANNULLED")).toBe(true)
    expect(encerraOProcesso("SANITATION")).toBe(false)
  })

  it("o registro pede a manifestação, o desfecho e a observação dentro do limite", () => {
    expect(problemaNaDecisao("", "ARCHIVED", "")).toBe("Escolha a manifestação com a decisão da autoridade.")
    expect(problemaNaDecisao("m", null, "")).toBe("Escolha o desfecho da decisão da autoridade.")
    expect(problemaNaDecisao("m", "ARCHIVED", ` ${"a".repeat(TEXTO_DA_DECISAO_MAXIMO)} `)).toBeNull()
    expect(problemaNaDecisao("m", "ARCHIVED", "a".repeat(TEXTO_DA_DECISAO_MAXIMO + 1))).toBe(
      "A observação passa de 1.000 caracteres.",
    )
  })

  it("desfazer pede o motivo, aparado, com até 1.000 caracteres", () => {
    const recusa = "Informe por que o registro da decisão é desfeito, com até 1.000 caracteres."
    expect(problemaNoMotivoDeDesfazer("   ")).toBe(recusa)
    expect(problemaNoMotivoDeDesfazer("a".repeat(TEXTO_DA_DECISAO_MAXIMO + 1))).toBe(recusa)
    expect(problemaNoMotivoDeDesfazer(` ${"a".repeat(TEXTO_DA_DECISAO_MAXIMO)} `)).toBeNull()
  })

  it("o aviso do encerrado: pela decisão que encerra, desfazer; fora dela, reabrir", () => {
    expect(avisoDoEncerrado({ desfecho: "REVOKED" }, "mudar")).toBe(
      "O processo foi revogado por decisão da autoridade e não é reaberto. Se o registro foi engano, desfaça-o em Decisão da Autoridade.",
    )
    expect(avisoDoEncerrado({ desfecho: "SANITATION" }, "mudar")).toBe("O processo está encerrado. Reabra-o para mudar.")
    expect(avisoDoEncerrado(undefined, "mudar")).toBe("O processo está encerrado. Reabra-o para mudar.")
  })

  it("com o processo novo aberto a partir dele, o aviso aponta o novo, e não o desfazer (ADR-126)", () => {
    expect(avisoDoEncerrado({ desfecho: "ARCHIVED" }, "mudar", "PROC-2026-000099")).toBe(
      "O processo foi arquivado por decisão da autoridade e não é reaberto. O processo novo PROC-2026-000099 segue a partir dele.",
    )
    // Fora da decisão que encerra, o número não muda o aviso.
    expect(avisoDoEncerrado(undefined, "mudar", "PROC-2026-000099")).toBe(
      "O processo está encerrado. Reabra-o para mudar.",
    )
  })
})
