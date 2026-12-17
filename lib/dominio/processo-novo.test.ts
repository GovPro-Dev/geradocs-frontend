import { describe, expect, it } from "vitest"

import {
  podeAbrirProcessoNovo,
  pontosHerdadosPorExtenso,
  problemaNoNumeroDoProcessoNovo,
} from "@/lib/dominio/processo-novo"

/** O processo novo a partir do antigo (ADR-126 do back-end): as regras da capa e do assistente. */
describe("o processo novo a partir do antigo", () => {
  const registradaEm = "2026-12-17T14:00:00Z"
  const novo = { processoId: "p-novo", numero: "PROC-2026-000099" }

  it("só o processo encerrado pela decisão que encerra abre processo novo, e só um", () => {
    expect(podeAbrirProcessoNovo({ decisaoDaAutoridade: { desfecho: "ARCHIVED", registradaEm } })).toBe(true)
    expect(podeAbrirProcessoNovo({ decisaoDaAutoridade: { desfecho: "REVOKED", registradaEm } })).toBe(true)
    expect(podeAbrirProcessoNovo({ decisaoDaAutoridade: { desfecho: "ANNULLED", registradaEm } })).toBe(true)
    // O saneamento não encerra: o processo segue.
    expect(podeAbrirProcessoNovo({ decisaoDaAutoridade: { desfecho: "SANITATION", registradaEm } })).toBe(false)
    // Sem decisão vigente, nada a recomeçar.
    expect(podeAbrirProcessoNovo({})).toBe(false)
    // Já aberto, não há segundo.
    expect(
      podeAbrirProcessoNovo({ decisaoDaAutoridade: { desfecho: "ARCHIVED", registradaEm }, processoNovo: novo }),
    ).toBe(false)
  })

  it("o número no órgão do processo novo é opcional, mas nunca o do antigo, sem caixa nem espaço nas pontas", () => {
    const mesmo = "O processo novo precisa de outro número no órgão: 004321/2025-A é o do processo antigo."
    expect(problemaNoNumeroDoProcessoNovo("004321/2025-A", "004321/2025-A")).toBe(mesmo)
    expect(problemaNoNumeroDoProcessoNovo("  004321/2025-a ", " 004321/2025-A")).toBe(mesmo)
    expect(problemaNoNumeroDoProcessoNovo("4567/2026", "004321/2025-A")).toBeNull()
    // Em branco é opcional, como no processo comum.
    expect(problemaNoNumeroDoProcessoNovo("   ", "004321/2025-A")).toBeNull()
    // Sem número no antigo, valem só as regras de sempre.
    expect(problemaNoNumeroDoProcessoNovo("4567/2026", undefined)).toBeNull()
    expect(problemaNoNumeroDoProcessoNovo("9".repeat(61), undefined)).toBe(
      "O número do processo no órgão tem até 60 caracteres.",
    )
    expect(problemaNoNumeroDoProcessoNovo("9".repeat(60), undefined)).toBeNull()
  })

  it("os pontos herdados por extenso, como a trilha diz", () => {
    expect(pontosHerdadosPorExtenso(0)).toBe("sem pontos de atenção herdados")
    expect(pontosHerdadosPorExtenso(1)).toBe("1 ponto de atenção herdado")
    expect(pontosHerdadosPorExtenso(8)).toBe("8 pontos de atenção herdados")
  })
})
