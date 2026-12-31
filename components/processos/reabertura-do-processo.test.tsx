import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  ANCORA_DA_REABERTURA,
  MOTIVO_DA_REABERTURA_MAX,
  ReaberturaDoProcesso,
  problemaNoMotivoDaReabertura,
} from "@/components/processos/reabertura-do-processo"
import { problema, processoApi } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, fireEvent, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * Reabrir o processo encerrado: o cartão da capa e o pedido do motivo.
 *
 * A rota existia sem tela. O que estes testes cobram é o que a reabertura promete: nada é
 * gravado sem motivo, o motivo vai ao servidor da API sem os espaços das pontas, a recusa dele
 * aparece sem apagar o que foi digitado, e cancelar não grava.
 */
const toast = vi.fn()
vi.mock("@/components/shared/providers", async (original) => ({
  ...(await original<typeof import("@/components/shared/providers")>()),
  useToast: () => toast,
}))

beforeEach(() => {
  toast.mockClear()
})

const PROCESSO = processoApi.id
const ROTA = `${urlDaApi}/procurement-processes/${PROCESSO}/reopening`
const RASCUNHO = `geradocs:rascunho:reabertura:${PROCESSO}`
const MOTIVO = "Corrigir a pesquisa de preços do Papel A4 antes de retificar o Termo de Referência."

/**
 * A rota de reabrir, como o servidor da API a responde.
 *
 * @param resposta o processo reaberto, ou a recusa
 * @returns o corpo de cada pedido que chegou
 */
function comReabertura(resposta: () => Response | Promise<Response> = () => HttpResponse.json(processoApi)) {
  const pedidos: unknown[] = []
  servidor.use(
    http.post(ROTA, async ({ request }) => {
      pedidos.push(await request.json())
      return resposta()
    }),
  )
  return pedidos
}

const campo = () => screen.getByRole("textbox", { name: "Motivo da Reabertura" })
const confirmar = () => screen.getByRole("button", { name: "Confirmar Reabertura" })

async function abrirOPedido() {
  renderizar(<ReaberturaDoProcesso processoId={PROCESSO} />)
  await userEvent.click(screen.getByRole("button", { name: "Reabrir Processo" }))
}

describe("reabertura do processo", () => {
  it("o cartão diz o que acontece, e a janela só abre no clique", () => {
    renderizar(<ReaberturaDoProcesso processoId={PROCESSO} />)

    expect(
      screen.getByText("O processo volta a ser editado, e a reabertura fica na trilha com o motivo."),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Reabrir Processo" })).toBeEnabled()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("o cartão tem a âncora a que o aviso do processo encerrado, na Cotação, leva", () => {
    renderizar(<ReaberturaDoProcesso processoId={PROCESSO} />)

    expect(ANCORA_DA_REABERTURA).toBe("reabrir-processo")
    expect(document.getElementById(ANCORA_DA_REABERTURA)).toContainElement(
      screen.getByRole("button", { name: "Reabrir Processo" }),
    )
  })

  it("o pedido do motivo é um diálogo modal, com o foco no campo", async () => {
    await abrirOPedido()

    const dialogo = screen.getByRole("dialog", { name: "Reabrir Processo" })
    expect(dialogo).toHaveAttribute("aria-modal", "true")
    expect(dialogo).toHaveAccessibleDescription(
      "O processo volta a ser editado. O motivo fica na trilha, com autor e data.",
    )
    expect(campo()).toHaveFocus()
  })

  it("sem motivo o botão fica travado, e a tela diz o que falta", async () => {
    const pedidos = comReabertura()
    await abrirOPedido()

    expect(confirmar()).toBeDisabled()
    expect(confirmar()).toHaveAccessibleDescription("Informe o motivo da reabertura, com até 500 caracteres.")
    expect(screen.getByText("Informe o motivo da reabertura, com até 500 caracteres.")).toBeVisible()

    // Só espaços não é motivo.
    await userEvent.type(campo(), "   ")
    expect(confirmar()).toBeDisabled()
    expect(confirmar()).toHaveAccessibleDescription("Informe o motivo da reabertura, com até 500 caracteres.")
    expect(pedidos).toEqual([])
  })

  it("o motivo tem o teto do servidor: passou dele, o botão trava e a tela diz quanto tem", async () => {
    const pedidos = comReabertura()
    await abrirOPedido()

    // No teto, com espaços nas pontas que não são enviados nem contados.
    fireEvent.change(campo(), { target: { value: `  ${"a".repeat(MOTIVO_DA_REABERTURA_MAX)}  ` } })
    expect(confirmar()).toBeEnabled()
    expect(confirmar()).not.toHaveAccessibleDescription()
    expect(screen.getByText("500 de 500 caracteres.")).toBeInTheDocument()

    fireEvent.change(campo(), { target: { value: "a".repeat(MOTIVO_DA_REABERTURA_MAX + 1) } })
    expect(confirmar()).toBeDisabled()
    expect(confirmar()).toHaveAccessibleDescription("O motivo da reabertura tem até 500 caracteres, e este tem 501.")
    expect(pedidos).toEqual([])
  })

  it("com motivo, manda a reabertura com o motivo sem os espaços das pontas, avisa e fecha", async () => {
    const pedidos = comReabertura()
    await abrirOPedido()

    await userEvent.type(campo(), `  ${MOTIVO}  `)
    expect(confirmar()).not.toHaveAccessibleDescription()
    await userEvent.click(confirmar())

    await waitFor(() => expect(toast).toHaveBeenCalledWith("Processo reaberto."))
    expect(pedidos).toEqual([{ reason: MOTIVO }])
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    // Enviado, o motivo sai da aba: não reabre a janela na próxima visita.
    expect(window.sessionStorage.getItem(RASCUNHO)).toBeNull()
  })

  it("a recusa do servidor aparece na janela, e o motivo digitado fica", async () => {
    const recusa = "O processo foi arquivado por decisão da autoridade e não é reaberto."
    const pedidos = comReabertura(() =>
      HttpResponse.json(problema(400, recusa, "BUSINESS_RULE_VIOLATION"), { status: 400 }),
    )
    await abrirOPedido()

    await userEvent.type(campo(), MOTIVO)
    await userEvent.click(confirmar())

    expect(await screen.findByText(recusa)).toBeInTheDocument()
    expect(pedidos).toEqual([{ reason: MOTIVO }])
    expect(screen.getByRole("dialog", { name: "Reabrir Processo" })).toBeInTheDocument()
    expect(campo()).toHaveValue(MOTIVO)
    expect(confirmar()).toBeEnabled()
    expect(toast).not.toHaveBeenCalled()
    expect(window.sessionStorage.getItem(RASCUNHO)).not.toBeNull()
  })

  it("depois da recusa, a segunda tentativa que o servidor aceita reabre", async () => {
    let tentativas = 0
    comReabertura(() =>
      ++tentativas === 1
        ? HttpResponse.json(problema(503, "Serviço indisponível. Tente de novo."), { status: 503 })
        : HttpResponse.json(processoApi),
    )
    await abrirOPedido()
    await userEvent.type(campo(), MOTIVO)

    await userEvent.click(confirmar())
    expect(await screen.findByText("Serviço indisponível. Tente de novo.")).toBeInTheDocument()
    await userEvent.click(confirmar())

    await waitFor(() => expect(toast).toHaveBeenCalledWith("Processo reaberto."))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("Cancelar e Esc fecham sem gravar, e o motivo sai da aba", async () => {
    const pedidos = comReabertura()
    await abrirOPedido()
    await userEvent.type(campo(), MOTIVO)

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem(RASCUNHO)).toBeNull()

    // Reaberta, a janela vem vazia: o cancelado não volta.
    await userEvent.click(screen.getByRole("button", { name: "Reabrir Processo" }))
    expect(campo()).toHaveValue("")
    await userEvent.type(campo(), "Outro motivo.")
    await userEvent.keyboard("{Escape}")

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(pedidos).toEqual([])
    expect(toast).not.toHaveBeenCalled()
  })

  it("a recusa de uma tentativa não volta na janela aberta de novo", async () => {
    const recusa = "Só é possível reabrir um processo encerrado."
    comReabertura(() => HttpResponse.json(problema(400, recusa, "BUSINESS_RULE_VIOLATION"), { status: 400 }))
    await abrirOPedido()
    await userEvent.type(campo(), MOTIVO)
    await userEvent.click(confirmar())
    expect(await screen.findByText(recusa)).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    await userEvent.click(screen.getByRole("button", { name: "Reabrir Processo" }))

    expect(screen.getByRole("dialog", { name: "Reabrir Processo" })).toBeInTheDocument()
    expect(screen.queryByText(recusa)).not.toBeInTheDocument()
  })

  it("o motivo digitado e não enviado reabre a janela depois de atualizar a página (decisão 150)", async () => {
    await abrirOPedido()
    await userEvent.type(campo(), MOTIVO)
    cleanup()

    renderizar(<ReaberturaDoProcesso processoId={PROCESSO} />)

    await waitFor(() => expect(campo()).toHaveValue(MOTIVO))
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    expect(confirmar()).toBeEnabled()
  })

  it("o Tab não sai da janela", async () => {
    await abrirOPedido()
    await userEvent.type(campo(), "Motivo.")

    await userEvent.tab()
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus()
    await userEvent.tab()
    expect(confirmar()).toHaveFocus()
    await userEvent.tab()
    expect(campo()).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(confirmar()).toHaveFocus()
  })

  it("ao cancelar, devolve o foco ao botão que abriu", async () => {
    await abrirOPedido()

    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))

    expect(screen.getByRole("button", { name: "Reabrir Processo" })).toHaveFocus()
  })

  it("enquanto reabre, não cancela nem confirma de novo", async () => {
    let liberar: () => void = () => undefined
    const pedidos = comReabertura(
      () => new Promise<Response>((resolver) => (liberar = () => resolver(HttpResponse.json(processoApi)))),
    )
    await abrirOPedido()
    await userEvent.type(campo(), MOTIVO)
    await userEvent.click(confirmar())

    const reabrindo = await screen.findByRole("button", { name: "Reabrindo..." })
    expect(reabrindo).toBeDisabled()
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled()
    await userEvent.keyboard("{Escape}")
    expect(screen.getByRole("dialog", { name: "Reabrir Processo" })).toBeInTheDocument()

    liberar()
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Processo reaberto."))
    expect(pedidos).toHaveLength(1)
  })
})

describe("problemaNoMotivoDaReabertura: os limites do servidor da API", () => {
  it("em branco ou só com espaços, pede o motivo", () => {
    expect(problemaNoMotivoDaReabertura("")).toBe("Informe o motivo da reabertura, com até 500 caracteres.")
    expect(problemaNoMotivoDaReabertura(" \n ")).toBe("Informe o motivo da reabertura, com até 500 caracteres.")
  })

  it("aceita até 500 caracteres, sem contar os espaços das pontas", () => {
    expect(problemaNoMotivoDaReabertura("Retificar o ETP.")).toBeNull()
    expect(problemaNoMotivoDaReabertura(` ${"a".repeat(500)} `)).toBeNull()
    expect(problemaNoMotivoDaReabertura("a".repeat(501))).toBe(
      "O motivo da reabertura tem até 500 caracteres, e este tem 501.",
    )
  })
})
