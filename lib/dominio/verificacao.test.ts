import { describe, expect, it } from "vitest"

import {
  origensDaReabertura,
  pendenciasDaVerificacao,
  resumoDaVerificacao,
  statusDoEstado,
} from "@/lib/dominio/verificacao"
import type { EstadoDaSecao, SecaoDocumento, VerificacaoDaSecao } from "@/lib/types"

const secao = (
  id: string,
  estado?: EstadoDaSecao,
  verificacao: Partial<VerificacaoDaSecao> = {},
  outros: Partial<SecaoDocumento> = {},
): SecaoDocumento => ({
  id,
  titulo: `Título ${id}`,
  status: "Não iniciado",
  obrigatoria: true,
  origem: "catalogo",
  conteudo: "",
  ...(estado ? { verificacao: { estado, motivos: [], reabertaPor: [], ...verificacao } } : {}),
  ...outros,
})

describe("estado das seções do ETP", () => {
  it("só a validada e a ausência justificada contam como concluídas", () => {
    const estados: [EstadoDaSecao, string][] = [
      ["NOT_STARTED", "Não iniciado"],
      ["DRAFT", "Em andamento"],
      ["PENDING_ORGANIZATION_DATA", "Em revisão"],
      ["PENDING_TECHNICAL_VALIDATION", "Em revisão"],
      ["REOPENED", "Em revisão"],
      ["VALIDATED", "Completo"],
      ["JUSTIFIED_ABSENCE", "Completo"],
    ]
    for (const [estado, status] of estados) expect(statusDoEstado(estado)).toBe(status)
  })

  it("o resumo conta por estado, no singular e no plural, e só existe no ETP", () => {
    expect(
      resumoDaVerificacao([
        secao("1", "VALIDATED"),
        secao("2", "JUSTIFIED_ABSENCE"),
        secao("3", "PENDING_ORGANIZATION_DATA"),
        secao("4", "PENDING_ORGANIZATION_DATA"),
        secao("5", "REOPENED"),
        secao("6", "DRAFT"),
      ]),
    ).toBe("2 de 6 validadas, 1 reaberta, 2 aguardam dado do órgão, 1 em elaboração")
    expect(resumoDaVerificacao([secao("1")])).toBeNull()
  })

  it("diz pelo nome o que mudou depois da aprovação", () => {
    const secoes = [secao("4"), secao("7")]
    expect(
      origensDaReabertura({ estado: "REOPENED", motivos: [], reabertaPor: ["SOLUTION", "4", "99"] }, secoes),
    ).toEqual(["a solução escolhida no levantamento", "Título 4", "seção 99"])
  })

  it("lista só o que impede, com o motivo de cada seção", () => {
    const pendencias = pendenciasDaVerificacao([
      secao("1", "VALIDATED"),
      secao("2", "NOT_STARTED", {}, { obrigatoria: false }),
      secao("3", "REOPENED", { reabertaPor: ["1"] }),
      secao("4", "PENDING_ORGANIZATION_DATA", {
        motivos: [{ mensagem: "Informe a quantidade." }, { mensagem: "Informe a quantidade.", trecho: "x" }],
      }),
      secao("5", "DRAFT"),
      secao("6", "NOT_STARTED"),
      secao("12", "PENDING_TECHNICAL_VALIDATION", { validacaoTecnica: "Meio ambiente" }),
      // Criada pelo servidor e em branco: não sai no documento e não o impede.
      secao("3.1", "NOT_STARTED", {}, { origem: "servidor", obrigatoria: false }),
      secao("9"),
    ])
    expect(pendencias.map((p) => [p.id, p.motivos])).toEqual([
      ["2", ["Preencha ou dispense com justificativa."]],
      ["3", ["Mudou depois da aprovação: Título 1."]],
      ["4", ["Informe a quantidade."]],
      ["5", ["Falta a sua aprovação."]],
      ["6", ["Falta preencher."]],
      ["12", ["Falta validar: Meio ambiente"]],
    ])
  })
})
