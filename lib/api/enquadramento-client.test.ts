import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { analisarCaminhos, proporTipoDaDemanda } from "@/lib/api/enquadramento-client"
import { semCaminhos, urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

describe("os caminhos da contratação", () => {
  it("manda o que foi respondido e traduz os caminhos para a tela", async () => {
    let corpo: unknown
    servidor.use(
      http.post(`${urlDaApi}/procurement-paths`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({
          ...semCaminhos,
          kind: "PURCHASE",
          soleSupplier: false,
          questions: [{ code: "YEAR_SPEND", text: "Quanto já gastou?" }],
          paths: [
            {
              modality: "ELECTRONIC_AUCTION",
              status: "APPLICABLE",
              reason: "É comum.",
              legalBasis: "Art. 29",
              conditions: ["Confirme."],
            },
          ],
          checks: ["Verifique a ata."],
          recommended: "ELECTRONIC_AUCTION",
        })
      }),
    )
    const analise = await analisarCaminhos({ texto: "Notebooks", padraoUsual: true, gastoNoExercicio: 0 })
    expect(corpo).toEqual({ description: "Notebooks", usualStandard: true, yearSpend: 0 })
    expect(analise).toMatchObject({
      tipo: "PURCHASE",
      tipoSugerido: false,
      fornecedorUnico: false,
      perguntas: [{ codigo: "YEAR_SPEND", texto: "Quanto já gastou?" }],
      caminhos: [
        {
          modalidade: "Pregão Eletrônico",
          estado: "APPLICABLE",
          motivo: "É comum.",
          fundamento: "Art. 29",
          condicoes: ["Confirme."],
        },
      ],
      conferencias: ["Verifique a ata."],
      recomendado: "Pregão Eletrônico",
    })
  })

  it("sem tipo no texto, não há caminho nem recomendação", async () => {
    const analise = await analisarCaminhos({ texto: "Atender a secretaria" })
    expect(analise).toMatchObject({ tipo: undefined, fornecedorUnico: undefined, caminhos: [], recomendado: undefined })
    expect(analise.tipos[0]).toEqual({ valor: "PURCHASE", rotulo: "Compra de bens" })
  })

  it("o tipo proposto diz de onde veio, e ausente quando ninguém reconhece", async () => {
    expect(await proporTipoDaDemanda("Atender a secretaria")).toEqual({ tipo: undefined, origem: "NONE" })
    let corpo: unknown
    servidor.use(
      http.post(`${urlDaApi}/procurement-paths/kind-suggestion`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({ kind: "SERVICE", source: "AI" })
      }),
    )
    expect(await proporTipoDaDemanda("Falta médico")).toEqual({ tipo: "SERVICE", origem: "AI" })
    expect(corpo).toEqual({ description: "Falta médico" })
  })
})
