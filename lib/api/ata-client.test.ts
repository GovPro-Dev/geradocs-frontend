import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { guardarLeituraDaAta, listarLeiturasDaAta } from "@/lib/api/ata-client"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

describe("a leitura da Ata guardada na alternativa", () => {
  it("manda tudo o que foi lido, e lê de volta o que a API guardou", async () => {
    let corpo: unknown = null
    const daApi = {
      alternativeId: "a-1", label: "Ata 10/2026", managingBody: "Município de Teste", validUntil: "2027-03-01",
      ataObject: "Material de expediente",
      items: [{ description: "Papel A4", covered: true, registeredQuantity: 500, unit: "Resma", unitPrice: 24.9 }],
    }
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/p-1/market-alternatives/a-1/ata-reading`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json(daApi)
      }),
      http.get(`${urlDaApi}/procurement-processes/p-1/ata-readings`, () => HttpResponse.json([daApi])),
    )
    const [guardada] = await listarLeiturasDaAta("p-1")
    expect(guardada).toEqual({
      alternativaId: "a-1", numero: "Ata 10/2026", orgaoGerenciador: "Município de Teste", vigenteAte: "2027-03-01",
      objetoDaAta: "Material de expediente",
      itens: [{ descricao: "Papel A4", registrado: true, quantidade: 500, unidade: "Resma", precoUnitario: 24.9 }],
    })
    await guardarLeituraDaAta("p-1", guardada!)
    const { alternativeId, ...semOId } = daApi
    expect(alternativeId).toBe("a-1")
    expect(corpo).toEqual(semOId)
  })

  it("o que a Ata não informa não vai no pedido", async () => {
    let corpo: unknown = null
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/p-1/market-alternatives/a-1/ata-reading`, async ({ request }) => {
        corpo = await request.json()
        return HttpResponse.json({})
      }),
    )
    await guardarLeituraDaAta("p-1", {
      alternativaId: "a-1", numero: null, orgaoGerenciador: "Município de Teste", vigenteAte: null, objetoDaAta: null,
      itens: [{ descricao: "Papel A4", registrado: false, quantidade: null, unidade: null, precoUnitario: null }],
    })
    expect(corpo).toEqual({ managingBody: "Município de Teste", items: [{ description: "Papel A4", covered: false }] })
  })
})
