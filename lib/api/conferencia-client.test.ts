import { describe, expect, it } from "vitest"

import { justificarDivergencia, lerConferenciaDoProcesso } from "@/lib/api/conferencia-client"
import { CHAVE, comDivergencias, divergenciaApi } from "@/lib/teste/conferencia"

const PROCESSO = "0f0f0f0f-0000-0000-0000-000000000001"

describe("a conferência do processo (§179)", () => {
  it("lê o que cada documento e o cadastro dizem", async () => {
    comDivergencias([
      divergenciaApi(),
      divergenciaApi({
        key: "d".repeat(64),
        subject: "ITEM_QUANTITY",
        subjectLabel: "quantidade do item",
        item: "Cadeira giratória",
        statements: [
          { value: "120 Unidade", sentence: "120 Unidade" },
          { documentType: "EDITAL", value: "100 Unidade", sentence: "Cadeira giratória: 100 unidades." },
        ],
        justification: { reason: "Entrega parcelada.", at: "2026-12-23T16:00:00Z" },
      }),
    ])
    expect(await lerConferenciaDoProcesso(PROCESSO)).toEqual([
      {
        chave: CHAVE,
        assunto: "vigência do contrato",
        lados: [
          { documento: "TR", secao: "8", titulo: "Vigência", valor: "12 meses", frase: "A vigência é de 12 meses." },
          {
            documento: "Contrato",
            secao: "3",
            titulo: "Vigência e Prorrogação",
            valor: "24 meses",
            frase: "Vigência de 24 meses.",
          },
        ],
      },
      {
        chave: "d".repeat(64),
        assunto: "quantidade do item",
        item: "Cadeira giratória",
        lados: [
          { valor: "120 Unidade", frase: "120 Unidade" },
          { documento: "Edital", valor: "100 Unidade", frase: "Cadeira giratória: 100 unidades." },
        ],
        justificativa: { texto: "Entrega parcelada.", em: "2026-12-23T16:00:00Z" },
      },
    ])
  })

  it("grava e retira a justificativa", async () => {
    const gravadas = comDivergencias([divergenciaApi()])
    await justificarDivergencia(PROCESSO, CHAVE, "Os lotes têm vigências diferentes.")
    expect((await lerConferenciaDoProcesso(PROCESSO))[0]?.justificativa).toEqual({
      texto: "Os lotes têm vigências diferentes.",
      em: "2026-12-23T16:00:00Z",
      por: "Servidora de Compras",
    })
    await justificarDivergencia(PROCESSO, CHAVE, "")
    expect((await lerConferenciaDoProcesso(PROCESSO))[0]?.justificativa).toBeUndefined()
    expect(gravadas.map((gravada) => gravada.texto)).toEqual(["Os lotes têm vigências diferentes.", ""])
  })
})
