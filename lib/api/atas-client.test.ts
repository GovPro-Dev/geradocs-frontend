import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"

import { problema } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** As compras do órgão e as Atas que viram alternativa (§182; ADR-167 do back-end). */
async function cliente() {
  vi.resetModules()
  return import("@/lib/api/atas-client")
}

afterEach(() => vi.resetModules())

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const ITEM = "a1b2c3d4-0000-4111-8222-333344445555"
const REGISTRO = "11320964000133-1-000050/2026#1#1"
const CNPJS = `${urlDaApi}/price-search/own-buyers`

const origemApi = (extras: Record<string, unknown> = {}) => ({
  alternativeId: "alt-1",
  kind: "ADHESION",
  purchaseControlNumber: "11320964000133-1-000050/2026",
  buyerName: "MUNICIPIO DE TESTE",
  city: "Teste",
  uf: "PE",
  purchaseLink: "https://pncp.gov.br/app/editais/11320964000133/2026/50",
  checkStatus: "CONFIRMED",
  checkedAt: "2026-12-23T12:00:00Z",
  items: [
    {
      itemId: ITEM,
      recordId: REGISTRO,
      description: "GÁS DE COZINHA",
      unit: "KG",
      unitPrice: 15,
      registeredQuantity: 180,
      limit: 90,
      ata: {
        ataControlNumber: "11320964000133-1-000050/2026-000001",
        label: "12/2026",
        validUntil: "2027-06-30",
        status: "IN_FORCE",
        link: "https://pncp.gov.br/app/atas/11320964000133/2026/50/1",
      },
    },
  ],
  notices: [
    { code: "REMINDER", level: "INFO", text: "Para aderir, a lei exige." },
    { code: "LIMIT", level: "WARN", itemId: ITEM, text: "Seu órgão pode pedir até 90 KG." },
  ],
  ...extras,
})

describe("CNPJs do órgão", () => {
  it("lê os informados, as sugestões e o máximo", async () => {
    servidor.use(
      http.get(CNPJS, () =>
        HttpResponse.json({
          buyers: [{ cnpj: "11320964000133", purchases: 0 }],
          suggestions: [{ cnpj: "27142058000126", name: "FUNDO DE TESTE", sphere: "M", purchases: 40 }],
          max: 60,
        }),
      ),
    )
    const { lerCnpjsDoOrgao } = await cliente()

    await expect(lerCnpjsDoOrgao()).resolves.toEqual({
      informados: [{ cnpj: "11320964000133", nome: null, compras: 0 }],
      sugestoes: [{ cnpj: "27142058000126", nome: "FUNDO DE TESTE", compras: 40 }],
      maximo: 60,
    })
  })

  it("troca a lista inteira; a recusa traz a frase do servidor", async () => {
    const corpos: unknown[] = []
    servidor.use(
      http.put(CNPJS, async ({ request }) => {
        corpos.push(await request.json())
        return corpos.length === 1
          ? HttpResponse.json({ buyers: [], suggestions: [], max: 60 })
          : HttpResponse.json(problema(400, "CNPJ inválido: confira os 14 números."), { status: 400 })
      }),
    )
    const { salvarCnpjsDoOrgao } = await cliente()

    await salvarCnpjsDoOrgao(["11320964000133"])
    expect(corpos).toEqual([{ cnpjs: ["11320964000133"] }])
    await expect(salvarCnpjsDoOrgao(["1"])).rejects.toThrow("CNPJ inválido: confira os 14 números.")
  })
})

describe("alternativas que saíram de uma compra", () => {
  it("lê o órgão, o item, a Ata e os avisos", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/alternative-sources`, () => HttpResponse.json([origemApi()])),
    )
    const { listarOrigensDasAlternativas } = await cliente()

    await expect(listarOrigensDasAlternativas(PROCESSO)).resolves.toEqual([
      {
        alternativaId: "alt-1",
        tipo: "ADHESION",
        orgao: "MUNICIPIO DE TESTE",
        lugar: "Teste/PE",
        link: "https://pncp.gov.br/app/editais/11320964000133/2026/50",
        itens: [
          {
            itemId: ITEM,
            registro: REGISTRO,
            descricao: "GÁS DE COZINHA",
            unidade: "KG",
            preco: 15,
            quantidade: 180,
            limite: 90,
            ata: {
              controle: "11320964000133-1-000050/2026-000001",
              rotulo: "12/2026",
              ate: "2027-06-30",
              link: "https://pncp.gov.br/app/atas/11320964000133/2026/50/1",
              situacao: "IN_FORCE",
            },
          },
        ],
        avisos: [
          { codigo: "REMINDER", texto: "Para aderir, a lei exige.", itemId: null, lembrete: true },
          { codigo: "LIMIT", texto: "Seu órgão pode pedir até 90 KG.", itemId: ITEM, lembrete: false },
        ],
      },
    ])
  })

  it("o que a fonte não traz fica nulo, e endereço que não é https não é aberto", async () => {
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/${PROCESSO}/alternative-sources`, () =>
        HttpResponse.json([
          origemApi({
            city: undefined,
            uf: undefined,
            purchaseLink: "javascript:alert(1)",
            items: [{ itemId: ITEM, recordId: REGISTRO, description: "GÁS", unitPrice: 15 }],
          }),
        ]),
      ),
    )
    const { listarOrigensDasAlternativas } = await cliente()

    const [origem] = await listarOrigensDasAlternativas(PROCESSO)
    expect(origem).toMatchObject({ lugar: null, link: null })
    expect(origem?.itens[0]).toMatchObject({ unidade: null, quantidade: null, limite: null, ata: null })
  })

  it("manda só o preço da busca e, quando a pessoa sabe, a Ata", async () => {
    const corpos: unknown[] = []
    servidor.use(
      http.post(
        `${urlDaApi}/procurement-processes/${PROCESSO}/items/${ITEM}/similar-purchases/alternative`,
        async ({ request }) => {
          corpos.push(await request.json())
          return HttpResponse.json(origemApi(), { status: 201 })
        },
      ),
    )
    const { usarComoAlternativa } = await cliente()

    await expect(usarComoAlternativa(PROCESSO, ITEM, REGISTRO, null)).resolves.toMatchObject({ alternativaId: "alt-1" })
    await usarComoAlternativa(PROCESSO, ITEM, REGISTRO, "11320964000133-1-000050/2026-000001")
    expect(corpos).toEqual([
      { recordId: REGISTRO },
      { recordId: REGISTRO, ataControlNumber: "11320964000133-1-000050/2026-000001" },
    ])
  })
})
