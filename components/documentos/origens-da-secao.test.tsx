import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { MudancasNasOrigens } from "@/components/documentos/origens-da-secao"
import { urlDaApi } from "@/lib/teste/handlers"
import { comOrigens, origemDaSecao, origemMudadaApi } from "@/lib/teste/reaproveitamento"
import { renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"
import type { SecaoDocumento } from "@/lib/types"

const toast = vi.fn()
vi.mock("@/components/shared/providers", () => ({ useToast: () => toast }))
beforeEach(() => toast.mockReset())

const PROCESSO = "p-1"
const mudada = origemDaSecao({ texto: "São 200 cadeiras.", textoTrazido: "São 120 cadeiras.", mudou: true })

describe("a origem que mudou depois de trazida (§178)", () => {
  it("sem mudança, não mostra nada", () => {
    renderizar(<MudancasNasOrigens processoId={PROCESSO} tipo="TR" origens={[]} />)
    expect(screen.queryByRole("region", { name: "Mudanças nas origens" })).not.toBeInTheDocument()
  })

  it("na seção, mostra o antes e o agora e traz de novo", async () => {
    const trazer = vi.fn()
    renderizar(<MudancasNasOrigens processoId={PROCESSO} tipo="TR" origens={[mudada]} onTrazer={trazer} />)

    expect(screen.getByRole("region", { name: "Mudanças nas origens" })).toHaveTextContent(
      "A origem mudou: “Descrição da Necessidade” (ETP, versão 2).",
    )
    expect(screen.queryByText("São 120 cadeiras.")).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ver a Mudança" }))
    expect(screen.getByText("São 120 cadeiras.")).toBeInTheDocument()
    expect(screen.getByText("São 200 cadeiras.")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Trazer de Novo" }))
    expect(trazer).toHaveBeenCalledWith(mudada)
    expect(screen.queryByRole("button", { name: "Ir para a Seção" })).not.toBeInTheDocument()
  })

  it("a que a IA leu não oferece trazer o texto, e sem o texto de antes mostra só o de agora", async () => {
    const lida = { ...mudada, lidaPelaIa: true }
    const semAntes = origemDaSecao({ secaoDeOrigem: "3", mudou: true, lidaPelaIa: true })
    renderizar(
      <MudancasNasOrigens
        processoId={PROCESSO}
        tipo="TR"
        origens={[lida, semAntes]}
        onTrazer={vi.fn()}
      />,
    )
    expect(screen.getAllByText("A origem lida pela IA mudou")).toHaveLength(2)
    expect(screen.queryByRole("button", { name: "Trazer de Novo" })).not.toBeInTheDocument()
    for (const botao of screen.getAllByRole("button", { name: "Ver a Mudança" })) await userEvent.click(botao)
    expect(screen.getAllByText("Quando a IA leu")).toHaveLength(1)
    expect(screen.getAllByText("Agora")).toHaveLength(2)
  })

  it("o dado que saiu do processo avisa, sem oferecer trazer o que não existe, e pode ser mantido", async () => {
    const saiu = origemDaSecao({ textoTrazido: "Total: R$ 1.200,00", mudou: true })
    delete saiu.texto
    delete saiu.resumo
    renderizar(<MudancasNasOrigens processoId={PROCESSO} tipo="TR" origens={[saiu]} onTrazer={vi.fn()} />)

    expect(screen.queryByRole("button", { name: "Trazer de Novo" })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ver a Mudança" }))
    expect(screen.getByText("Total: R$ 1.200,00")).toBeInTheDocument()
    expect(screen.getByText("O dado saiu do processo ou não vale mais para esta seção.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Manter o Texto" })).toBeEnabled()
  })

  it("mantém o texto e avisa", async () => {
    const mantidas = comOrigens([origemMudadaApi()])
    renderizar(<MudancasNasOrigens processoId={PROCESSO} tipo="TR" origens={[mudada]} />)
    await userEvent.click(screen.getByRole("button", { name: "Manter o Texto" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Texto mantido. A decisão ficou na trilha do processo."))
    expect(mantidas).toEqual(["TR/2<ETP/1"])
  })

  it("a recusa do servidor aparece", async () => {
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/documents/:tipo/sections/:secao/reuse/:doc/:origem/kept`, () =>
        HttpResponse.json({ detail: "Esta seção não traz texto dessa origem." }, { status: 400 }),
      ),
    )
    renderizar(<MudancasNasOrigens processoId={PROCESSO} tipo="TR" origens={[mudada]} />)
    await userEvent.click(screen.getByRole("button", { name: "Manter o Texto" }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Esta seção não traz texto dessa origem."))
  })

  it("na etapa final, conta, diz a seção e leva a ela", async () => {
    const ir = vi.fn()
    renderizar(
      <MudancasNasOrigens
        processoId={PROCESSO}
        tipo="TR"
        origens={[mudada, { ...mudada, secao: "77" }]}
        secoes={[{ id: "2", titulo: "Fundamentação da Contratação" } as SecaoDocumento]}
        onIrParaSecao={ir}
      />,
    )
    expect(screen.getByRole("heading", { name: "Origens que Mudaram (2)" })).toBeInTheDocument()
    expect(screen.getAllByText("A origem mudou")[0]!.parentElement).toHaveTextContent(
      "A origem mudou · Fundamentação da Contratação: “Descrição da Necessidade”",
    )
    await userEvent.click(screen.getAllByRole("button", { name: "Ir para a Seção" })[0]!)
    expect(ir).toHaveBeenCalledWith("2")
    expect(screen.queryByRole("button", { name: "Trazer de Novo" })).not.toBeInTheDocument()
  })
})
