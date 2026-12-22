import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { FormularioDaEntidade } from "@/components/admin/formulario-da-entidade"
import { urlDaApi } from "@/lib/teste/handlers"
import { fireEvent, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { Tenant } from "@/lib/types"

/**
 * A edição da entidade num lugar só (§163): nome, usuários do plano, teto de IA
 * (ADR-064) e espaço dos documentos de fora (ADR-106). São três gravações no
 * servidor; só vai a do que mudou.
 */
const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

const ID = "615aa89a-215e-4591-add9-0264c0b4639e"
const MB = 1024 * 1024
const ROTA = `${urlDaApi}/organizations/${ID}`
const ORGANIZACAO = {
  id: ID,
  name: "Câmara de Teste",
  unit: "Sede",
  entityType: "CAMARA",
  maxUsers: 10,
  activeUsers: 3,
  status: "ACTIVE",
  version: 1,
}
const ENTIDADE = { id: ID, nome: "Câmara de Teste", tipo: "camara", limiteUsuarios: 10, usuariosAtivos: 3 } as Tenant

/** O que chegou ao servidor, na ordem. */
let enviados: [string, unknown][]
const fechou = vi.fn()

beforeEach(() => {
  avisos.mockClear()
  fechou.mockClear()
  enviados = []
  const guardar = (rota: string, resposta: object) =>
    async ({ request }: { request: Request }) => {
      enviados.push([rota, await request.json()])
      return HttpResponse.json(resposta)
    }
  servidor.use(
    http.get(ROTA, () => HttpResponse.json(ORGANIZACAO)),
    http.patch(ROTA, guardar("entidade", ORGANIZACAO)),
    http.get(`${ROTA}/ai-budget`, () => HttpResponse.json({ spentAmount: 0, defined: false, available: false })),
    http.put(`${ROTA}/ai-budget`, guardar("teto", { limitAmount: 1, spentAmount: 0, defined: true, available: true })),
    http.get(`${ROTA}/external-storage`, () =>
      HttpResponse.json({ limitBytes: 100 * MB, usedBytes: 0, remainingBytes: 100 * MB, defined: false }),
    ),
    http.put(
      `${ROTA}/external-storage`,
      guardar("espaco", { limitBytes: MB, usedBytes: 0, remainingBytes: MB, defined: true }),
    ),
  )
})

const abrir = async () => {
  renderizar(<FormularioDaEntidade entidade={ENTIDADE} onFechar={fechou} />)
  await screen.findByRole("form", { name: "Editar Câmara de Teste" })
}
const campo = (rotulo: RegExp) => screen.getByLabelText(rotulo)
const trocar = (rotulo: RegExp, valor: string) => fireEvent.change(campo(rotulo), { target: { value: valor } })
const salvar = () => screen.getByRole("button", { name: "Salvar" })
const NOME = /Nome da Entidade/
const LIMITE = /Limite de Usuários/
const TETO = /Teto Mensal de IA/
const ESPACO = /Documentos de Fora, em MB/

describe("editar entidade", () => {
  it("abre com o que está gravado; salvar sem mudar nada só fecha", async () => {
    await abrir()
    expect(campo(NOME)).toHaveValue("Câmara de Teste")
    expect(campo(LIMITE)).toHaveValue("10")
    expect(campo(TETO)).toHaveValue("")
    expect(campo(ESPACO)).toHaveValue("100")

    await userEvent.click(salvar())
    await waitFor(() => expect(fechou).toHaveBeenCalled())
    expect(enviados).toEqual([])
    expect(avisos).not.toHaveBeenCalled()
  })

  it("um salvar grava tudo o que mudou, e o tipo e a unidade vão como estão", async () => {
    await abrir()
    trocar(NOME, "Câmara de Vila Velha")
    trocar(LIMITE, "20")
    await userEvent.type(campo(TETO), "25,50")
    trocar(ESPACO, "250")
    await userEvent.click(salvar())

    await waitFor(() => expect(fechou).toHaveBeenCalled())
    expect(enviados).toEqual([
      ["entidade", expect.objectContaining({ name: "Câmara de Vila Velha", maxUsers: 20, entityType: "CAMARA", unit: "Sede" })],
      ["teto", { limitAmount: 25.5 }],
      ["espaco", { limitMegabytes: 250 }],
    ])
    expect(avisos).toHaveBeenCalledWith("Câmara de Vila Velha atualizada.")
    expect(window.sessionStorage.getItem(`geradocs:rascunho:entidade:${ID}`)).toBeNull()
  })

  it("mudar só o espaço não toca no plano nem no teto; zero desliga e Enter salva", async () => {
    await abrir()
    await userEvent.clear(campo(ESPACO))
    await userEvent.type(campo(ESPACO), "0{Enter}")

    await waitFor(() => expect(fechou).toHaveBeenCalled())
    expect(enviados).toEqual([["espaco", { limitMegabytes: 0 }]])
  })

  it.each([
    [NOME, "", "Informe o nome da entidade."],
    [LIMITE, "", "Informe o limite de usuários."],
    [LIMITE, "0", "O limite deve estar entre 1 e 999."],
    [ESPACO, "", "O teto vai de 0 a 4.096 MB, em megabytes inteiros."],
    [ESPACO, "1,5", "O teto vai de 0 a 4.096 MB, em megabytes inteiros."],
    [ESPACO, "-1", "O teto vai de 0 a 4.096 MB, em megabytes inteiros."],
    [ESPACO, "4097", "O teto vai de 0 a 4.096 MB, em megabytes inteiros."],
  ])("%s com %j não salva e diz o porquê", async (rotulo, valor, motivo) => {
    await abrir()
    trocar(rotulo, valor)

    expect(screen.getByText(motivo)).toBeInTheDocument()
    expect(salvar()).toBeDisabled()
    fireEvent.submit(screen.getByRole("form"))
    expect(enviados).toEqual([])
  })

  it("teto que já existia não pode ser apagado: zero é que desliga", async () => {
    servidor.use(
      http.get(`${ROTA}/ai-budget`, () =>
        HttpResponse.json({ limitAmount: 25.5, spentAmount: 0, remainingAmount: 25.5, defined: true, available: true }),
      ),
    )
    await abrir()
    expect(campo(TETO)).toHaveValue("25,50")
    await userEvent.clear(campo(TETO))

    expect(screen.getByText("Informe o teto. Zero desliga a IA.")).toBeInTheDocument()
    expect(salvar()).toBeDisabled()
  })

  it("a recusa do servidor aparece e a ficha continua aberta, com o digitado", async () => {
    servidor.use(
      http.patch(ROTA, () => HttpResponse.json({ detail: "A entidade tem 3 usuários ativos." }, { status: 400 })),
    )
    await abrir()
    trocar(LIMITE, "2")
    trocar(ESPACO, "50")
    await userEvent.click(salvar())

    await waitFor(() => expect(avisos).toHaveBeenCalledWith("A entidade tem 3 usuários ativos."))
    expect(campo(LIMITE)).toHaveValue("2")
    expect(fechou).not.toHaveBeenCalled()
    // Parou na primeira recusa: nada depois dela foi enviado.
    expect(enviados).toEqual([])
  })

  it("Esc e Cancelar fecham sem enviar", async () => {
    await abrir()
    trocar(LIMITE, "20")
    fireEvent.keyDown(campo(LIMITE), { key: "Escape" })
    expect(fechou).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(fechou).toHaveBeenCalledTimes(2)
    expect(enviados).toEqual([])
  })

  it("sem a leitura do teto e do espaço, o resto continua editável", async () => {
    servidor.use(
      http.get(`${ROTA}/ai-budget`, () => HttpResponse.json({ detail: "Falhou." }, { status: 500 })),
      http.get(`${ROTA}/external-storage`, () => HttpResponse.json({ detail: "Falhou." }, { status: 500 })),
    )
    await abrir()
    expect(screen.getAllByText("Indisponível agora.")).toHaveLength(2)

    trocar(LIMITE, "20")
    await userEvent.click(salvar())
    await waitFor(() => expect(fechou).toHaveBeenCalled())
    expect(enviados.map(([rota]) => rota)).toEqual(["entidade"])
  })
})
