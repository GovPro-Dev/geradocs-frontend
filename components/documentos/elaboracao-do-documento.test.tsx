import { HttpResponse, http } from "msw"
import { useState } from "react"
import { beforeEach, describe, expect, it } from "vitest"

import { ElaboracaoDoDocumento } from "@/components/documentos/elaboracao-do-documento"
import { ESCOLHA_INICIAL, type EscolhaDaElaboracao } from "@/lib/documentos/elaboracao"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { renderizar, screen, userEvent } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * Quem elaborou o documento, quando o cadastro de quem conclui não tem CPF.
 *
 * <p>O CPF só falta enquanto a conta não foi ativada, e é o próprio servidor
 * que o informa ao ativar (ADR-151 do back-end). Se o caso aparecer, o aviso
 * aponta a saída que está na tela, sem mandar a pessoa a mais ninguém (§168).
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"

const AVISO = "Seu cadastro não tem CPF. Escolha Pessoa Externa e informe seu nome e CPF."

/** O bloco com a escolha guardada, como a etapa final o usa. */
function Bloco() {
  const [escolha, setEscolha] = useState<EscolhaDaElaboracao>(ESCOLHA_INICIAL)
  return (
    <ElaboracaoDoDocumento
      processoId={PROCESSO}
      tipo="TR"
      escolha={escolha}
      onChange={setEscolha}
      mostrarErros={false}
    />
  )
}

function comSessaoSemCpf() {
  servidor.use(
    http.get(`${urlDaApi}/me`, () =>
      HttpResponse.json({ ...sessaoServidor, user: { ...sessaoServidor.user, cpf: null } }),
    ),
  )
}

describe("responsável pela elaboração", () => {
  beforeEach(() => {
    // O acervo de normas do órgão, vazio: o TR não cita ato.
    servidor.use(http.get(`${urlDaApi}/regulations`, () => HttpResponse.json([])))
  })

  it("cadastro sem CPF: o aviso aponta a Pessoa Externa, e não o coordenador", async () => {
    comSessaoSemCpf()
    renderizar(<Bloco />)

    expect(await screen.findByText(AVISO)).toBeInTheDocument()
    expect(screen.getByDisplayValue("Maria Costa Andrade")).toBeDisabled()
    expect(screen.queryByText(/coordenador/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/outra pessoa/i)).not.toBeInTheDocument()
  })

  it("a saída que o aviso aponta existe: Pessoa Externa recebe o nome e o CPF", async () => {
    comSessaoSemCpf()
    renderizar(<Bloco />)
    await screen.findByText(AVISO)

    await userEvent.click(screen.getByRole("button", { name: /Pessoa Externa/ }))
    await userEvent.type(screen.getByPlaceholderText("Ex.: José Pereira"), "Maria Costa Andrade")
    await userEvent.type(screen.getByRole("textbox", { name: "CPF de quem elaborou" }), "52998224725")

    expect(screen.getByPlaceholderText("Ex.: José Pereira")).toHaveValue("Maria Costa Andrade")
    expect(screen.getByRole("textbox", { name: "CPF de quem elaborou" })).toHaveValue("529.982.247-25")
    // Com os dados digitados, o aviso do cadastro não tem mais o que dizer.
    expect(screen.queryByText(AVISO)).not.toBeInTheDocument()
  })

  it("cadastro com CPF: mostra o CPF mascarado, sem aviso", async () => {
    renderizar(<Bloco />)

    expect(await screen.findByDisplayValue("***.333.333-**")).toBeDisabled()
    expect(screen.queryByText(/Seu cadastro não tem CPF/)).not.toBeInTheDocument()
  })
})
