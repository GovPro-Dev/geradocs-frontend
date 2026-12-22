import { describe, expect, it } from "vitest"

import {
  DADOS_DA_MANIFESTACAO_VAZIOS,
  FORMAS_DE_ATENDIMENTO,
  TIPOS_DE_MANIFESTACAO,
  apontamentosAbertosPorExtenso,
  condicionantesPorExtenso,
  manifestacaoAResponder,
  somaDosApontamentos,
  normalizarTrecho,
  pontosHerdadosAbertosPorExtenso,
  problemaNaTranscricao,
  problemaNoApontamento,
  problemaNoAtendimento,
  problemaNoMotivoDaExclusao,
  problemaNosDadosDaManifestacao,
  trechoEstaNoTexto,
} from "@/lib/dominio"
import type { ApontamentoInput, AtendimentoInput, DadosDaManifestacao } from "@/lib/types"

/** As regras da manifestação e dos apontamentos (ADR-111 do back-end), como a tela avisa antes de enviar. */

const HOJE = "2026-12-16"
const DADOS: DadosDaManifestacao = { ...DADOS_DA_MANIFESTACAO_VAZIOS, emissor: "Procuradoria Municipal" }

const TEXTO = `PARECER JURÍDICO Nº 9/2026
Recomenda-se a inclusão da justificativa
do quantitativo estimado, com memória de cálculo.`

const APONTAMENTO: ApontamentoInput = {
  resumo: "Incluir a memória de cálculo do quantitativo",
  trecho: "justificativa do quantitativo estimado",
  pagina: null,
  documentoAlvo: null,
  secaoAlvo: null,
  condicionaSeguimento: false,
}

const ATENDIMENTO: AtendimentoInput = { forma: "DOCUMENT_RECTIFICATION", nota: "", versaoQueAtendeu: null }

describe("os catálogos", () => {
  it("os dez tipos têm código e rótulo únicos", () => {
    expect(TIPOS_DE_MANIFESTACAO).toHaveLength(10)
    expect(new Set(TIPOS_DE_MANIFESTACAO.map((t) => t.codigo)).size).toBe(10)
    expect(new Set(TIPOS_DE_MANIFESTACAO.map((t) => t.rotulo)).size).toBe(10)
  })

  it("só a justificativa vira não acolhido, e só ela e o cumprimento parcial pedem a nota", () => {
    expect(FORMAS_DE_ATENDIMENTO.filter((f) => f.situacao === "nao_acolhido").map((f) => f.codigo)).toEqual([
      "NOT_APPLICABLE_JUSTIFICATION",
    ])
    expect(FORMAS_DE_ATENDIMENTO.filter((f) => f.pedeNota).map((f) => f.codigo)).toEqual([
      "PARTIAL_COMPLIANCE",
      "NOT_APPLICABLE_JUSTIFICATION",
    ])
  })
})

describe("os dados da manifestação", () => {
  it("passam com o emissor e o resto em branco", () => {
    expect(problemaNosDadosDaManifestacao(DADOS, HOJE)).toBeNull()
  })

  it("passam completos, com a data de hoje e a do dia da lei", () => {
    const completos = { ...DADOS, numeroDoEmissor: "9/2026", protocolo: "7777/2025", peca: "fls. 40-44" }
    expect(problemaNosDadosDaManifestacao({ ...completos, emitidaEm: HOJE }, HOJE)).toBeNull()
    expect(problemaNosDadosDaManifestacao({ ...completos, emitidaEm: "2021-04-01" }, HOJE)).toBeNull()
  })

  it("usam o dia de Brasília quando a tela não informa o de hoje", () => {
    expect(problemaNosDadosDaManifestacao({ ...DADOS, emitidaEm: "2999-01-01" })).toBe(
      "A data da manifestação não pode ser futura.",
    )
  })

  it.each<[string, Partial<DadosDaManifestacao>, string]>([
    ["sem emissor", { emissor: "   " }, "Informe o órgão ou a unidade que emitiu a manifestação."],
    ["emissor longo", { emissor: "a".repeat(201) }, "O emissor precisa ter no máximo 200 caracteres."],
    ["número longo", { numeroDoEmissor: "1".repeat(61) }, "O número do emissor precisa ter no máximo 60 caracteres."],
    ["protocolo longo", { protocolo: "1".repeat(61) }, "O número do protocolo precisa ter no máximo 60 caracteres."],
    ["peça longa", { peca: "f".repeat(41) }, "A peça ou as folhas precisam ter no máximo 40 caracteres."],
    [
      "antes da lei",
      { emitidaEm: "2021-03-31" },
      "A data da manifestação não pode ser anterior a 01/04/2021, quando a Lei 14.133 entrou em vigor.",
    ],
    ["futura", { emitidaEm: "2026-12-17" }, "A data da manifestação não pode ser futura."],
    ["data pela metade", { emitidaEm: "07/10" }, "Data incompleta. Use dd/mm/aaaa."],
    ["data que não existe", { emitidaEm: "31/02/2025" }, "Esta data não existe. Confira o dia e o mês."],
  ])("recusam %s", (_, mudanca, mensagem) => {
    expect(problemaNosDadosDaManifestacao({ ...DADOS, ...mudanca }, HOJE)).toBe(mensagem)
  })

  it("aceitam os limites exatos", () => {
    expect(
      problemaNosDadosDaManifestacao(
        {
          ...DADOS,
          emissor: "a".repeat(200),
          numeroDoEmissor: "1".repeat(60),
          protocolo: "1".repeat(60),
          peca: "f".repeat(40),
        },
        HOJE,
      ),
    ).toBeNull()
  })
})

describe("o trecho", () => {
  it("normaliza espaços e quebras como o servidor, sem mexer em letra nem pontuação", () => {
    expect(normalizarTrecho("  a\n\tb   c. ")).toBe("a b c.")
  })

  it("é achado no texto mesmo partido pela quebra de linha do PDF", () => {
    expect(trechoEstaNoTexto("inclusão da justificativa do quantitativo", TEXTO)).toBe(true)
  })

  it("não é achado com uma letra trocada, nem vazio", () => {
    expect(trechoEstaNoTexto("inclusao da justificativa", TEXTO)).toBe(false)
    expect(trechoEstaNoTexto("   ", TEXTO)).toBe(false)
  })
})

describe("o apontamento", () => {
  it("passa com o trecho no texto, e sem o texto deixa a conferência ao servidor", () => {
    expect(problemaNoApontamento(APONTAMENTO, TEXTO)).toBeNull()
    expect(problemaNoApontamento({ ...APONTAMENTO, trecho: "trecho que não está lá" })).toBeNull()
  })

  it("passa com página, documento e seção", () => {
    expect(
      problemaNoApontamento({ ...APONTAMENTO, pagina: 2, documentoAlvo: "ETP", secaoAlvo: "ETP-04" }, TEXTO),
    ).toBeNull()
  })

  it.each<[string, Partial<ApontamentoInput>, string]>([
    ["sem resumo", { resumo: " " }, "Informe o resumo do apontamento."],
    ["resumo longo", { resumo: "r".repeat(501) }, "O resumo precisa ter no máximo 500 caracteres."],
    ["trecho curto", { trecho: "curto  demai" }, "Copie o trecho da manifestação, com 12 a 2000 caracteres."],
    ["trecho longo", { trecho: "t".repeat(2001) }, "Copie o trecho da manifestação, com 12 a 2000 caracteres."],
    [
      "trecho fora do texto",
      { trecho: "nada disso está no parecer" },
      "O trecho não está no texto da manifestação. Copie o trecho exatamente como está nela.",
    ],
    ["página zero", { pagina: 0 }, "A página começa em 1."],
    ["página fracionada", { pagina: 1.5 }, "A página começa em 1."],
    ["seção sem documento", { secaoAlvo: "ETP-04" }, "Escolha o documento antes da seção."],
  ])("recusa %s", (_, mudanca, mensagem) => {
    expect(problemaNoApontamento({ ...APONTAMENTO, ...mudanca }, TEXTO)).toBe(mensagem)
  })

  it("conta o trecho mínimo depois de juntar os espaços", () => {
    expect(problemaNoApontamento({ ...APONTAMENTO, trecho: "Recomenda-se" }, TEXTO)).toBeNull()
  })
})

describe("o atendimento", () => {
  it("passa a retificação sem nota e sem versão, e com a versão do documento", () => {
    expect(problemaNoAtendimento(ATENDIMENTO, false)).toBeNull()
    expect(problemaNoAtendimento({ ...ATENDIMENTO, versaoQueAtendeu: 2 }, true)).toBeNull()
  })

  it("passa a justificativa e o cumprimento parcial com a nota", () => {
    expect(problemaNoAtendimento({ ...ATENDIMENTO, forma: "NOT_APPLICABLE_JUSTIFICATION", nota: "Já consta." }, true)).toBeNull()
    expect(problemaNoAtendimento({ ...ATENDIMENTO, forma: "PARTIAL_COMPLIANCE", nota: "Faltou o mapa." }, false)).toBeNull()
  })

  it.each<[string, Partial<AtendimentoInput>, boolean, string]>([
    [
      "justificativa sem nota",
      { forma: "NOT_APPLICABLE_JUSTIFICATION", nota: "  " },
      true,
      "Informe por que o apontamento não se aplica.",
    ],
    ["parcial sem nota", { forma: "PARTIAL_COMPLIANCE" }, true, "Informe o que ficou de fora e por quê."],
    ["nota longa", { nota: "n".repeat(4001) }, true, "A nota precisa ter no máximo 4000 caracteres."],
    [
      "versão fora da retificação",
      { forma: "DOCUMENT_ATTACHMENT", versaoQueAtendeu: 2 },
      true,
      "A versão que atendeu só vale para a retificação do documento.",
    ],
    [
      "versão sem documento",
      { versaoQueAtendeu: 2 },
      false,
      "Escolha o documento do apontamento antes da versão que atendeu.",
    ],
    ["versão zero", { versaoQueAtendeu: 0 }, true, "A versão do documento começa em 1."],
    ["versão fracionada", { versaoQueAtendeu: 1.5 }, true, "A versão do documento começa em 1."],
  ])("recusa %s", (_, mudanca, temDocumento, mensagem) => {
    expect(problemaNoAtendimento({ ...ATENDIMENTO, ...mudanca }, temDocumento)).toBe(mensagem)
  })
})

describe("a transcrição e o motivo da exclusão", () => {
  it("a transcrição vai de 1 a 200.000 caracteres", () => {
    expect(problemaNaTranscricao("texto")).toBeNull()
    expect(problemaNaTranscricao("t".repeat(200_000))).toBeNull()
    expect(problemaNaTranscricao("  ")).toBe("Cole o texto da manifestação, com até 200.000 caracteres.")
    expect(problemaNaTranscricao("t".repeat(200_001))).toBe("Cole o texto da manifestação, com até 200.000 caracteres.")
  })

  it("o motivo vai de 1 a 1.000 caracteres", () => {
    expect(problemaNoMotivoDaExclusao("Anexada em duplicidade.")).toBeNull()
    expect(problemaNoMotivoDaExclusao("m".repeat(1000))).toBeNull()
    const mensagem = "Informe por que a manifestação sai do processo, com até 1.000 caracteres."
    expect(problemaNoMotivoDaExclusao("")).toBe(mensagem)
    expect(problemaNoMotivoDaExclusao("m".repeat(1001))).toBe(mensagem)
  })
})

describe("os abertos por extenso", () => {
  it("concorda no singular e no plural", () => {
    expect(apontamentosAbertosPorExtenso(1)).toBe("1 apontamento a responder")
    expect(apontamentosAbertosPorExtenso(3)).toBe("3 apontamentos a responder")
    expect(condicionantesPorExtenso(1)).toBe("1 é condição para seguir")
    expect(condicionantesPorExtenso(2)).toBe("2 são condição para seguir")
  })

  it("quem vem responder abre a que tem condição para seguir ou, sem ela, a primeira com aberto", () => {
    const m = (id: string, apontamentosAbertos: number, abertosQueCondicionam = 0, excluida = false) => ({
      id,
      excluida,
      apontamentosAbertos,
      abertosQueCondicionam,
    })
    expect(manifestacaoAResponder([m("a", 0), m("b", 2), m("c", 1, 1)])).toBe("c")
    expect(manifestacaoAResponder([m("a", 3, 1, true), m("b", 0), m("c", 1), m("d", 4)])).toBe("c")
    expect(manifestacaoAResponder([m("a", 0), m("b", 2, 1, true)])).toBeNull()
  })

  it("soma as manifestações do processo, menos as excluídas", () => {
    expect(
      somaDosApontamentos([
        { excluida: false, apontamentosAbertos: 2, abertosQueCondicionam: 1 },
        { excluida: false, apontamentosAbertos: 3, abertosQueCondicionam: 0 },
        { excluida: true, apontamentosAbertos: 9, abertosQueCondicionam: 9 },
      ]),
    ).toEqual({ total: 5, condicionantes: 1 })
    expect(somaDosApontamentos([])).toEqual({ total: 0, condicionantes: 0 })
  })

  it("os pontos de atenção herdados que seguem abertos, por extenso (ADR-126)", () => {
    expect(pontosHerdadosAbertosPorExtenso(1)).toBe("1 ponto de atenção herdado segue aberto")
    expect(pontosHerdadosAbertosPorExtenso(2)).toBe("2 pontos de atenção herdados seguem abertos")
  })
})
