import { describe, expect, it, vi } from "vitest"

import {
  DESCRICAO_MAX,
  NUMERO_NO_ORGAO_MAX,
  OBJETO_DA_DEMANDA_MAX,
  problemaNaDescricao,
  problemaNoObjetoDaDemanda,
  problemaNoNumeroNoOrgao,
  problemaNoNumeroDoIncorporado,
  problemaNaAberturaNoOrgao,
  LEI_14133_PUBLICADA,
  documentosPendentes,
  documentosPorFazerSemCobranca,
  statusDoDocumentoNoProcesso,
  motivoDoEncerramento,
  tiposGerados,
} from "@/lib/dominio"
import type { DocumentoGerado, Processo, TipoDocumento } from "@/lib/types"

function processo(documentos: TipoDocumento[]): Processo {
  return {
    id: "PROC-2026-001",
    numero: "PROC-2026-000001",
    entidadeId: "PREF-001",
    objeto: "Aquisição de material de expediente",
    modalidade: "Pregão Eletrônico",
    secretaria: "Secretaria de Administração",
    status: "em_elaboracao",
    valorEstimado: 100000,
    responsavel: "Maria Costa",
    criadoEm: "2026-08-20",
    atualizadoEm: "2026-08-21",
    ultimaMovimentacaoEm: "2026-08-21",
    etpStatus: "Não iniciado",
    trStatus: "Não iniciado",
    documentos,
    fases: { retificacao: false },
  }
}

function documento(processoId: string, tipo: TipoDocumento): DocumentoGerado {
  return {
    id: `DOC-2026-000${tipo.length}`,
    entidadeId: "PREF-001",
    processoId,
    titulo: `${tipo}: Aquisição`,
    tipo,
    geradoEm: "2026-08-21T10:00:00",
    status: "final",
    versao: 1,
    arquivos: [],
  }
}

describe("tiposGerados", () => {
  it("considera apenas os documentos do processo consultado", () => {
    const documentos = [documento("PROC-2026-001", "ETP"), documento("PROC-2026-999", "TR")]

    expect(tiposGerados("PROC-2026-001", documentos)).toEqual(["ETP"])
  })
})

/**
 * O encerramento cobra os obrigatórios da modalidade atual (ADR-047 do
 * back-end): o opcional por fazer não pede justificativa, e o obrigatório que
 * nem estava na lista pede.
 */
describe("documentosPendentes", () => {
  it("devolve os obrigatórios que faltam, na ordem canônica do fluxo", () => {
    // A ordem importa na tela: o servidor lê a lista como roteiro.
    expect(documentosPendentes(processo(["Edital", "ETP", "TR"]), [])).toEqual(["ETP", "TR", "Edital"])
  })

  it("ignora o que já foi gerado", () => {
    expect(documentosPendentes(processo(["ETP", "TR", "Edital"]), ["ETP"])).toEqual(["TR", "Edital"])
  })

  it("com os obrigatórios gerados não há pendência, mesmo com opcional por fazer", () => {
    const comMapa = processo(["ETP", "Mapa", "TR", "Edital"])

    expect(documentosPendentes(comMapa, ["ETP", "TR", "Edital"])).toEqual([])
    expect(documentosPorFazerSemCobranca(comMapa, ["ETP", "TR", "Edital"])).toEqual(["Mapa"])
  })

  it("o documento fora da modalidade vigente não é opcional por fazer (§155)", () => {
    // O Aviso incorporado de uma dispensa que virou pregão.
    const pregaoComAviso = processo(["Cotação", "ETP", "TR", "Edital", "Aviso", "Contrato"])

    expect(documentosPorFazerSemCobranca(pregaoComAviso, ["ETP", "TR", "Edital"])).toEqual(["Cotação", "Contrato"])
    expect(documentosPorFazerSemCobranca(pregaoComAviso, ["Cotação", "ETP", "TR", "Edital", "Contrato"])).toEqual([])
    // Na dispensa com disputa o Aviso é da modalidade: obrigatório, cobrado, e não opcional.
    const comDisputa = { ...pregaoComAviso, modalidade: "Dispensa Art. 75" as const, formaDaDispensa: "DISPUTE" as const }
    expect(documentosPendentes(comDisputa, ["TR"])).toEqual(["Aviso"])
    expect(documentosPorFazerSemCobranca(comDisputa, ["TR"])).toEqual(["Cotação", "ETP", "Contrato"])
  })

  it("cobra o obrigatório que nem está na lista", () => {
    expect(documentosPendentes(processo(["ETP"]), ["ETP"])).toEqual(["TR", "Edital"])
  })

  it("é a modalidade de agora que conta: o Edital de quem virou dispensa não é cobrado", () => {
    const virouDispensa = { ...processo(["ETP", "TR", "Edital"]), modalidade: "Dispensa Art. 75" as const }

    expect(documentosPendentes(virouDispensa, ["TR"])).toEqual([])
    // O Edital ficou da modalidade anterior: é histórico, não opcional por fazer (§155).
    expect(documentosPorFazerSemCobranca(virouDispensa, ["TR"])).toEqual(["ETP"])
    // A dispensa com disputa cobra o Aviso.
    expect(documentosPendentes({ ...virouDispensa, formaDaDispensa: "DISPUTE" }, ["TR"])).toEqual(["Aviso"])
  })
})

describe("encerramento", () => {
  it("registra na trilha o motivo de encerrar com pendência", () => {
    // Registrar o porquê é o que separa uma decisão do servidor de um descuido.
    expect(motivoDoEncerramento("  O TR será elaborado no processo apenso.  ")).toBe(
      "Encerrado com pendências. O TR será elaborado no processo apenso.",
    )
  })

  it("registra a conclusão normal quando não há pendência", () => {
    // Quem cobra a justificativa é o servidor, e ele só aceita encerrar sem ela
    // quando não falta documento — justificativa vazia significa isso.
    expect(motivoDoEncerramento("")).toBe("Todos os documentos foram gerados.")
    expect(motivoDoEncerramento("   ")).toBe("Todos os documentos foram gerados.")
  })
})

describe("statusDoDocumentoNoProcesso", () => {
  it("gerar o ETP marca o status do ETP no processo", () => {
    // ETP e TR têm coluna própria na listagem: o servidor precisa ver, sem abrir
    // o processo, se os dois documentos centrais já existem.
    expect(statusDoDocumentoNoProcesso("ETP")).toEqual({ etpStatus: "Completo" })
  })

  it("gerar o TR marca o status do TR", () => {
    expect(statusDoDocumentoNoProcesso("TR")).toEqual({ trStatus: "Completo" })
  })

  it("os demais tipos não mexem em status nenhum", () => {
    expect(statusDoDocumentoNoProcesso("Edital")).toEqual({})
    expect(statusDoDocumentoNoProcesso("Cotação")).toEqual({})
  })
})

describe("problemaNoNumeroNoOrgao", () => {
  it("em branco é não informado, e serve: o campo é opcional (ADR-096)", () => {
    expect(problemaNoNumeroNoOrgao("")).toBeNull()
    expect(problemaNoNumeroNoOrgao("   ")).toBeNull()
    expect(problemaNoNumeroNoOrgao("004321/2025")).toBeNull()
  })

  it("aceita até 60 caracteres depois de aparar, como o back-end", () => {
    expect(NUMERO_NO_ORGAO_MAX).toBe(60)
    expect(problemaNoNumeroNoOrgao("9".repeat(60))).toBeNull()
    expect(problemaNoNumeroNoOrgao(` ${"9".repeat(60)} `)).toBeNull()
    expect(problemaNoNumeroNoOrgao("9".repeat(61))).toBe("O número do processo no órgão tem até 60 caracteres.")
  })
})

describe("problemaNaDescricao", () => {
  it("é obrigatória, de 3 a 1.000 caracteres aparados, como no servidor (§156)", () => {
    expect(problemaNaDescricao("")).toBe("Informe a descrição do processo.")
    expect(problemaNaDescricao("   ")).toBe("Informe a descrição do processo.")
    expect(problemaNaDescricao(" ab ")).toBe("A descrição do processo precisa de ao menos 3 caracteres.")
    expect(problemaNaDescricao("abc")).toBeNull()
    expect(problemaNaDescricao("a".repeat(DESCRICAO_MAX))).toBeNull()
    expect(problemaNaDescricao("a".repeat(DESCRICAO_MAX + 1))).toBe("A descrição do processo tem até 1.000 caracteres.")
  })
})

describe("problemaNoObjetoDaDemanda", () => {
  it("em branco serve; preenchido, de 3 a 2.000 caracteres aparados (§156)", () => {
    expect(problemaNoObjetoDaDemanda("")).toBeNull()
    expect(problemaNoObjetoDaDemanda("   ")).toBeNull()
    expect(problemaNoObjetoDaDemanda(" ab ")).toBe("O Objeto da Demanda precisa de ao menos 3 caracteres.")
    expect(problemaNoObjetoDaDemanda("abc")).toBeNull()
    expect(problemaNoObjetoDaDemanda("a".repeat(OBJETO_DA_DEMANDA_MAX))).toBeNull()
    expect(problemaNoObjetoDaDemanda("a".repeat(OBJETO_DA_DEMANDA_MAX + 1))).toBe(
      "O Objeto da Demanda tem até 2.000 caracteres.",
    )
  })
})

describe("problemaNoNumeroDoIncorporado", () => {
  it("no incorporado o número é obrigatório, e em branco não serve", () => {
    const falta = "Informe o número do processo no órgão: o processo incorporado precisa dele."
    expect(problemaNoNumeroDoIncorporado("")).toBe(falta)
    expect(problemaNoNumeroDoIncorporado("   ")).toBe(falta)
  })

  it("informado, vale o mesmo limite do campo opcional", () => {
    expect(problemaNoNumeroDoIncorporado("004521/2025")).toBeNull()
    expect(problemaNoNumeroDoIncorporado("9".repeat(60))).toBeNull()
    expect(problemaNoNumeroDoIncorporado("9".repeat(61))).toBe("O número do processo no órgão tem até 60 caracteres.")
  })
})

describe("problemaNaAberturaNoOrgao", () => {
  const hoje = "2026-12-12"

  it("aceita de 01/04/2021 até hoje, inclusive as duas pontas", () => {
    expect(LEI_14133_PUBLICADA).toBe("2021-04-01")
    expect(problemaNaAberturaNoOrgao("2021-04-01", hoje)).toBeNull()
    expect(problemaNaAberturaNoOrgao("2025-10-07", hoje)).toBeNull()
    expect(problemaNaAberturaNoOrgao(hoje, hoje)).toBeNull()
  })

  it("recusa a data ausente ou incompleta, como o campo a entrega", () => {
    const falta = "Informe a data de abertura do processo no órgão."
    expect(problemaNaAberturaNoOrgao("", hoje)).toBe(falta)
    // O campo devolve o texto pela metade, e não vazio: a mensagem diz o que falta.
    expect(problemaNaAberturaNoOrgao("07/10", hoje)).toBe("Data incompleta. Use dd/mm/aaaa.")
    expect(problemaNaAberturaNoOrgao("31/02/2025", hoje)).toBe("Esta data não existe. Confira o dia e o mês.")
  })

  it("recusa a data futura, a partir de amanhã", () => {
    expect(problemaNaAberturaNoOrgao("2026-12-13", hoje)).toBe("A data de abertura no órgão não pode ser futura.")
  })

  it("recusa a data anterior à Lei 14.133, a partir da véspera", () => {
    expect(problemaNaAberturaNoOrgao("2021-03-31", hoje)).toBe(
      "A data de abertura no órgão não pode ser anterior a 01/04/2021, quando a Lei 14.133 foi publicada.",
    )
  })

  it("sem o dia informado, compara com hoje em Brasília", () => {
    vi.useFakeTimers()
    // 01h30 UTC do dia 13 ainda é 22h30 do dia 12 em Brasília.
    vi.setSystemTime(new Date("2026-12-13T01:30:00Z"))
    try {
      expect(problemaNaAberturaNoOrgao("2026-12-12")).toBeNull()
      expect(problemaNaAberturaNoOrgao("2026-12-13")).toBe("A data de abertura no órgão não pode ser futura.")
    } finally {
      vi.useRealTimers()
    }
  })
})
