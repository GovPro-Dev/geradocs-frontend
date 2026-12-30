import { describe, expect, it, vi } from "vitest"

import { EstadoDaSecaoDoEtp } from "@/components/documentos/estado-da-secao"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"
import type { SecaoDocumento, VerificacaoDaSecao } from "@/lib/types"

const secao: SecaoDocumento = {
  id: "4",
  titulo: "Estimativa das Quantidades",
  status: "Em andamento",
  obrigatoria: true,
  origem: "catalogo",
  conteudo: "São necessários [quantidade] veículos.",
}

function montar(verificacao: Partial<VerificacaoDaSecao>, conteudo = secao.conteudo) {
  const localizar = vi.fn()
  const validacao = vi.fn()
  renderizar(
    <EstadoDaSecaoDoEtp
      secao={{ ...secao, conteudo }}
      verificacao={{ estado: "DRAFT", motivos: [], reabertaPor: [], ...verificacao }}
      secoes={[{ ...secao, id: "1", titulo: "Descrição da Necessidade" }]}
      alterado={false}
      pendente={false}
      onLocalizar={localizar}
      onValidacaoTecnica={validacao}
    />,
  )
  return { localizar, validacao }
}

describe("estado da seção do ETP (decisão 200)", () => {
  it("mostra o motivo com o trecho, e localiza o trecho no texto", async () => {
    const { localizar } = montar({
      estado: "PENDING_ORGANIZATION_DATA",
      motivos: [{ mensagem: "Preencha o campo.", trecho: "[quantidade]" }, { mensagem: "Informe os dados da conta." }],
    })
    expect(screen.getByText("Aguarda dado do órgão")).toBeVisible()
    expect(screen.getByText("Informe os dados da conta.")).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Localizar" }))
    expect(localizar).toHaveBeenCalledWith("[quantidade]")
  })

  it("a reaberta diz qual seção mudou", () => {
    montar({ estado: "REOPENED", reabertaPor: ["1"] })
    expect(screen.getByText("Descrição da Necessidade")).toBeVisible()
  })

  it("pede a validação técnica com quem e o quê, e não registra em branco", async () => {
    const { validacao } = montar({})
    await userEvent.click(screen.getByRole("button", { name: "Pedir Validação Técnica" }))
    expect(screen.getByRole("button", { name: "Registrar" })).toBeDisabled()
    await userEvent.type(screen.getByLabelText("Quem valida e o quê"), " Setor de TI ")
    await userEvent.click(screen.getByRole("button", { name: "Registrar" }))
    expect(validacao).toHaveBeenCalledWith("Setor de TI")
  })

  it("retira o pedido registrado, e em branco não há o que validar", async () => {
    const { validacao } = montar({ estado: "PENDING_TECHNICAL_VALIDATION", validacaoTecnica: "Setor de TI" })
    await userEvent.click(screen.getByRole("button", { name: "Retirar Pedido" }))
    expect(validacao).toHaveBeenCalledWith("")
  })

  it("seção em branco não oferece a validação técnica", () => {
    montar({ estado: "NOT_STARTED" }, "")
    expect(screen.queryByRole("button", { name: "Pedir Validação Técnica" })).toBeNull()
  })
})
