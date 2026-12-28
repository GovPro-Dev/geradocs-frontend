import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { listarPrecosDasAlternativas } from "@/lib/api/contratacoes-da-alternativa-client"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

const compra = {
  id: "l-1", itemId: "i-1", item: "Papel A4", recordId: "r-1", controlNumber: "c-1", buyerName: "MUNICIPIO DE TESTE",
  city: "Vitória", uf: "ES", purchaseLink: "https://pncp.gov.br/app/editais/1", description: "Papel", unit: "Resma",
  unitPrice: 24.9, resultDate: "2026-10-01", situation: "VALID", outOfDemand: true,
}
const faixa = { itemId: "i-1", item: "Papel A4", unit: "Resma", lowest: 21, highest: 24.9, count: 2 }

describe("as contratações das alternativas", () => {
  it("traduz a contratação e a faixa, e diz nulo no que o PNCP ou o sigilo não deixa ver", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/alternative-prices`, () =>
        HttpResponse.json([
          { alternativeId: "a-1", amountsHidden: false, purchases: [compra], ranges: [faixa] },
          {
            alternativeId: "a-2",
            amountsHidden: true,
            purchases: [{
              ...compra, id: undefined, city: undefined, uf: undefined, unit: undefined, unitPrice: undefined,
              purchaseLink: "http://exemplo.test/1",
            }],
            ranges: [{ ...faixa, unit: undefined, lowest: undefined, highest: undefined }],
          },
        ]),
      ),
    )

    const [aberta, sigilosa] = await listarPrecosDasAlternativas("p-1")

    expect(aberta?.contratacoes[0]).toMatchObject({ id: "l-1", lugar: "Vitória/ES", link: compra.purchaseLink, unidade: "Resma", preco: 24.9, foraDaDemanda: true })
    expect(aberta?.faixas[0]).toMatchObject({ unidade: "Resma", menor: 21, maior: 24.9, contratacoes: 2 })
    expect(sigilosa?.contratacoes[0]).toMatchObject({ id: null, lugar: null, link: null, unidade: null, preco: null })
    expect(sigilosa?.faixas[0]).toMatchObject({ unidade: null, menor: null, maior: null })
  })
})
