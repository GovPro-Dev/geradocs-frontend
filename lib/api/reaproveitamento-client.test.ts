import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { salvarSecao } from "@/lib/api/authoring-client"
import {
  lerOrigensDaSecao,
  lerOrigensMudadas,
  manterTextoDaOrigem,
  origensParaApi,
} from "@/lib/api/reaproveitamento-client"
import { urlDaApi } from "@/lib/teste/handlers"
import { comOrigens, origemApi, origemDaSecao, origemMudadaApi, RESUMO } from "@/lib/teste/reaproveitamento"
import { servidor } from "@/lib/teste/servidor-msw"

const PROCESSO = "0f0f0f0f-0000-0000-0000-000000000001"

describe("as origens da seção (§178)", () => {
  it("lê o que a seção pode trazer, com e sem texto", async () => {
    comOrigens([
      origemApi(),
      origemApi({ sourceSectionCode: "2", sourceLabel: "ETP", text: undefined, hash: undefined, copiedText: "Antigo." }),
      origemApi({ sectionCode: "9" }),
    ])
    const semTexto = origemDaSecao({ secaoDeOrigem: "2", rotulo: "ETP", textoTrazido: "Antigo." })
    delete semTexto.texto
    delete semTexto.resumo
    expect(await lerOrigensDaSecao(PROCESSO, "TR", "2")).toEqual([origemDaSecao(), semTexto])
  })

  /** O texto do processo anterior não tem resumo: não é cópia a acompanhar (§180). */
  it("lê a seção do processo anterior, sem resumo", async () => {
    comOrigens([
      origemApi({ hash: undefined, previousProcess: "PROC-2026-000007", sourceLabel: "ETP do processo PROC-2026-000007" }),
    ])
    const anterior = origemDaSecao({
      rotulo: "ETP do processo PROC-2026-000007",
      processoAnterior: "PROC-2026-000007",
    })
    delete anterior.resumo
    expect(await lerOrigensDaSecao(PROCESSO, "TR", "2")).toEqual([anterior])
  })

  it("lê as que mudaram e mantém o texto de uma", async () => {
    const mantidas = comOrigens([origemApi(), origemMudadaApi()])
    const mudadas = await lerOrigensMudadas(PROCESSO, "TR")
    expect(mudadas).toEqual([
      origemDaSecao({ texto: "São 200 cadeiras.", textoTrazido: "São 120 cadeiras.", mudou: true }),
    ])
    await manterTextoDaOrigem(PROCESSO, "TR", mudadas[0]!)
    expect(mantidas).toEqual(["TR/2<ETP/1"])
    expect(await lerOrigensMudadas(PROCESSO, "TR")).toEqual([])
  })

  it("a gravação leva de onde o texto veio, e só quando veio de algum lugar", async () => {
    const corpos: unknown[] = []
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao`, async ({ request }) => {
        corpos.push(await request.json())
        return HttpResponse.json({ detail: "fim" }, { status: 400 })
      }),
    )
    const usada = { documento: "Cotação" as const, secaoDeOrigem: "5", resumo: RESUMO }
    expect(origensParaApi([usada])).toEqual([{ documentType: "COTACAO", sectionCode: "5", hash: RESUMO }])
    await expect(salvarSecao(PROCESSO, "TR", "9", "Texto.", undefined, undefined, [usada])).rejects.toThrow()
    await expect(salvarSecao(PROCESSO, "TR", "9", "Texto.", undefined, undefined, [])).rejects.toThrow()
    expect(corpos).toEqual([
      { content: "Texto.", reuses: [{ documentType: "COTACAO", sectionCode: "5", hash: RESUMO }] },
      { content: "Texto." },
    ])
  })
})
