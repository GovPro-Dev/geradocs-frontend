import { describe, expect, it, vi } from "vitest"

import { LeituraDoArquivo, type LeiturasDaLista } from "@/components/processos/leitura-do-arquivo"
import { SugestoesDoCampo } from "@/components/processos/sugestoes-do-campo"
import type { EstadoDaLeitura, LeituraDoDocumento } from "@/lib/dominio"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"

/** A leitura de cada arquivo no assistente de incorporação, e o que ela sugere aos campos (§158). */

function leitura(parcial: Partial<LeituraDoDocumento> = {}): LeituraDoDocumento {
  return {
    textoDisponivel: true,
    texto: "",
    tipo: null,
    especie: null,
    data: null,
    numero: null,
    descricao: null,
    objetoDaDemanda: null,
    secretaria: null,
    natureza: null,
    valor: null,
    fundamento: null,
    modalidade: null,
    ...parcial,
  }
}

function lista(estado: EstadoDaLeitura | undefined, vigente: LeiturasDaLista["vigente"] = "Dispensa Art. 75") {
  return {
    estados: estado ? { a: estado } : {},
    vigente,
    onMover: vi.fn(),
    onLerDeNovo: vi.fn(),
  }
}

describe("LeituraDoArquivo", () => {
  it("fora do assistente, sem leitura, fora das regras ou sem nada a dizer, não mostra nada", () => {
    const vazios = [
      renderizar(<LeituraDoArquivo id="a" onde="TR" leituras={undefined} />),
      renderizar(<LeituraDoArquivo id="a" onde="TR" leituras={lista(undefined)} />),
      renderizar(<LeituraDoArquivo id="a" onde="TR" leituras={lista({ estado: "fora" })} />),
      renderizar(<LeituraDoArquivo id="a" onde="TR" leituras={lista({ estado: "lido", leitura: leitura({ tipo: "TR" }) })} />),
    ]
    for (const { container } of vazios) expect(container).toBeEmptyDOMElement()
  })

  it("enquanto lê, diz que está lendo", () => {
    renderizar(<LeituraDoArquivo id="a" onde="TR" leituras={lista({ estado: "lendo" })} />)
    expect(screen.getByRole("status")).toHaveTextContent("Lendo o documento...")
  })

  it("a falha não trava: diz o motivo e deixa ler de novo", async () => {
    const leituras = lista({ estado: "falhou", mensagem: "O servidor não respondeu." })
    renderizar(<LeituraDoArquivo id="a" onde="TR" leituras={leituras} />)
    expect(
      screen.getByText("Não foi possível ler este arquivo: O servidor não respondeu. Ele entra no processo do mesmo jeito."),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Ler de Novo" }))
    expect(leituras.onLerDeNovo).toHaveBeenCalledWith("a")
  })

  it("o PDF sem texto avisa que os dados ficam com a pessoa", () => {
    renderizar(<LeituraDoArquivo id="a" onde="TR" leituras={lista({ estado: "lido", leitura: leitura({ textoDisponivel: false }) })} />)
    expect(screen.getByText(/Sem texto para ler, como num PDF digitalizado/)).toBeInTheDocument()
  })

  it("o arquivo que parece de outro tipo tem o botão de mover; a modalidade citada diferente é aviso", async () => {
    const leituras = lista({
      estado: "lido",
      leitura: leitura({ tipo: "TR", modalidade: { valor: "Pregão Eletrônico", pagina: 2, trecho: "pregão" } }),
    })
    renderizar(<LeituraDoArquivo id="a" onde="ETP" leituras={leituras} />)
    expect(screen.getByText("Parece um TR.")).toBeInTheDocument()
    expect(
      screen.getByText(
        "O texto cita Pregão Eletrônico, e a modalidade vigente é Dispensa de Licitação. Se o processo mudou de modalidade, está certo; se não, confira a modalidade escolhida.",
      ),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Mover para TR" }))
    expect(leituras.onMover).toHaveBeenCalledWith("a", "TR")
  })
})

describe("SugestoesDoCampo", () => {
  const opcoes = [
    { valor: "Buffet", exibicao: "Buffet", origem: "Lido do TR vigente, p. 1", trecho: "OBJETO: Buffet" },
    { valor: "Coffee break", exibicao: "Coffee break", origem: "Lido do ETP, p. 2", trecho: "" },
  ]

  it("sem leitura, não mostra nada", () => {
    const { container } = renderizar(<SugestoesDoCampo campo="Descrição" atual="" opcoes={undefined} onUsar={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("o valor lido no campo mostra a origem e o trecho para conferir; o outro valor lido pode ser usado", async () => {
    const onUsar = vi.fn()
    renderizar(<SugestoesDoCampo campo="Descrição" atual="Buffet" opcoes={opcoes} onUsar={onUsar} />)
    const bloco = screen.getByLabelText("Lido para Descrição")
    expect(bloco).toHaveTextContent("Confira")
    expect(bloco).toHaveTextContent("Lido do TR vigente, p. 1")
    expect(bloco).toHaveTextContent("OBJETO: Buffet")
    expect(bloco).toHaveTextContent("Lido: Coffee break")
    await userEvent.click(screen.getByRole("button", { name: "Usar Este" }))
    expect(onUsar).toHaveBeenCalledWith("Coffee break")
  })

  it("o campo digitado pela pessoa fica, e o valor lido aparece para usar, sem trecho vazio", async () => {
    const onUsar = vi.fn()
    renderizar(<SugestoesDoCampo campo="Descrição" atual="Lanche" opcoes={[opcoes[1]!]} onUsar={onUsar} />)
    expect(screen.queryByText("Confira")).not.toBeInTheDocument()
    expect(screen.getByText("Lido: Coffee break")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Usar" }))
    expect(onUsar).toHaveBeenCalledWith("Coffee break")
  })
})
