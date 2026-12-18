import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { render } from "@testing-library/react"

import { DadosDoOrgao } from "@/components/configuracoes/dados-do-orgao"
import { Providers } from "@/components/shared/providers"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * Dados do Órgão (ADR-097 do back-end): o coordenador declara o número de
 * servidores e a média de processos por mês, e vê o uso real do mês ao lado.
 */
function comDimensionamento(corpo: Record<string, unknown>) {
  let atual = corpo
  const enviados: Record<string, unknown>[] = []
  servidor.use(
    http.get(`${urlDaApi}/organization-sizing`, () => HttpResponse.json(atual)),
    http.put(`${urlDaApi}/organization-sizing`, async ({ request }) => {
      const enviado = (await request.json()) as Record<string, unknown>
      enviados.push(enviado)
      atual = {
        staffCount: enviado.staffCount,
        monthlyProcesses: enviado.monthlyProcesses,
        processesOpenedThisMonth: atual.processesOpenedThisMonth,
        updatedAt: "2026-12-12T10:00:00Z",
        version: enviado.version === undefined ? 0 : Number(enviado.version) + 1,
      }
      return HttpResponse.json(atual)
    }),
  )
  return enviados
}

/** Com o provedor real, para o aviso de sucesso e de recusa aparecer na tela. */
function renderizarComAvisos() {
  render(
    <Providers>
      <DadosDoOrgao />
    </Providers>,
  )
}

const campoServidores = () => screen.getByRole("textbox", { name: "Número de servidores do órgão" })
const campoProcessos = () => screen.getByRole("textbox", { name: "Média de processos de contratação por mês" })

describe("dados do órgão", () => {
  it("antes de declarar, os campos vêm vazios e o uso do mês aparece sozinho", async () => {
    comDimensionamento({ processesOpenedThisMonth: 3 })
    renderizar(<DadosDoOrgao />)

    expect(await screen.findByText(/Processos abertos neste mês/)).toHaveTextContent("Processos abertos neste mês: 3")
    expect(screen.queryByText(/média declarada/)).not.toBeInTheDocument()
    expect(campoServidores()).toHaveValue("")
    expect(campoProcessos()).toHaveValue("")
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled()
  })

  it("a primeira declaração vai sem versão, e a correção leva a versão lida", async () => {
    const enviados = comDimensionamento({ processesOpenedThisMonth: 1 })
    renderizarComAvisos()

    await userEvent.type(await screen.findByRole("textbox", { name: "Número de servidores do órgão" }), "1.200")
    await userEvent.type(campoProcessos(), "6")
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))

    await waitFor(() => expect(enviados).toEqual([{ staffCount: 1200, monthlyProcesses: 6 }]))
    expect(await screen.findByText(/média declarada: 6/)).toBeInTheDocument()
    expect(await screen.findByText("Dados do órgão salvos.")).toBeInTheDocument()
    expect(campoServidores()).toHaveValue("1200")

    await userEvent.clear(campoProcessos())
    await userEvent.type(campoProcessos(), "0")
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))
    await waitFor(() => expect(enviados[1]).toEqual({ staffCount: 1200, monthlyProcesses: 0, version: 0 }))
    await waitFor(() => expect(window.sessionStorage.getItem("geradocs:rascunho:dimensionamento")).toBeNull())
  })

  it("os números digitados e não salvos voltam depois de atualizar (decisão 150)", async () => {
    comDimensionamento({ staffCount: 10, monthlyProcesses: 2, processesOpenedThisMonth: 0, version: 4 })
    renderizar(<DadosDoOrgao />)
    await userEvent.type(await screen.findByRole("textbox", { name: "Número de servidores do órgão" }), "0")
    cleanup()

    renderizar(<DadosDoOrgao />)
    await waitFor(() => expect(campoServidores()).toHaveValue("100"))
    expect(campoProcessos()).toHaveValue("2")
    await userEvent.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(campoServidores()).toHaveValue("10")
    expect(window.sessionStorage.getItem("geradocs:rascunho:dimensionamento")).toBeNull()
  })

  it("fora das faixas, diz o que está errado e não envia", async () => {
    const enviados = comDimensionamento({
      staffCount: 10,
      monthlyProcesses: 2,
      processesOpenedThisMonth: 0,
      updatedAt: "2026-12-01T10:00:00Z",
      version: 4,
    })
    renderizar(<DadosDoOrgao />)

    await waitFor(() => expect(campoServidores()).toHaveValue("10"))
    await userEvent.clear(campoServidores())
    await userEvent.type(campoServidores(), "0")
    await userEvent.clear(campoProcessos())
    await userEvent.type(campoProcessos(), "10001")
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))

    expect(screen.getByText("O número de servidores vai de 1 a 100.000.")).toBeInTheDocument()
    expect(screen.getByText("A média de processos por mês vai de 0 a 10.000.")).toBeInTheDocument()
    expect(enviados).toHaveLength(0)
  })

  it("sem mudança, Salvar fica desligado e diz por quê", async () => {
    comDimensionamento({ staffCount: 10, monthlyProcesses: 2, processesOpenedThisMonth: 5, version: 0 })
    renderizar(<DadosDoOrgao />)

    const salvar = await screen.findByRole("button", { name: "Salvar" })
    await waitFor(() => expect(campoServidores()).toHaveValue("10"))
    expect(salvar).toBeDisabled()
    expect(salvar).toHaveAccessibleDescription("Nada mudou desde o último salvamento.")
    expect(screen.getByText(/Processos abertos neste mês/)).toHaveTextContent("5 (média declarada: 2)")
  })

  it("quando outra aba salvou antes, mostra a recusa do servidor", async () => {
    comDimensionamento({ staffCount: 10, monthlyProcesses: 2, processesOpenedThisMonth: 0, version: 0 })
    servidor.use(
      http.put(`${urlDaApi}/organization-sizing`, () =>
        HttpResponse.json({ detail: "Outra pessoa alterou antes. Recarregue." }, { status: 412 }),
      ),
    )
    renderizarComAvisos()

    await waitFor(() => expect(campoServidores()).toHaveValue("10"))
    await userEvent.type(campoServidores(), "5")
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))

    expect(await screen.findByRole("status")).toHaveTextContent("Outra pessoa alterou antes. Recarregue.")
    expect(campoServidores()).toHaveValue("105")
  })

  it("quando a consulta falha, oferece tentar de novo", async () => {
    servidor.use(
      http.get(`${urlDaApi}/organization-sizing`, () => HttpResponse.json({ detail: "erro" }, { status: 500 })),
    )
    renderizar(<DadosDoOrgao />)

    expect(await screen.findByRole("button", { name: /Tentar novamente/i })).toBeInTheDocument()
  })
})
