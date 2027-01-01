import { HttpResponse, http } from "msw"
import { describe, expect, it, vi } from "vitest"

import NovoProcesso from "@/app/(app)/processos/novo/page"
import { processoApi, sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, fireEvent, renderizar, screen, userEvent, waitFor, within } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

const avisos = vi.hoisted(() => vi.fn())
vi.mock("@/components/shared/providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/shared/providers")>()),
  useToast: () => avisos,
}))

/**
 * Abertura de processo de contratação.
 *
 * Um servidor tentou abrir processo num órgão sem secretaria cadastrada. O
 * seletor tinha só o texto de instrução, "Continuar" ficava desabilitado, e a
 * tela não dizia por quê nem quem resolve — um beco. O servidor **exige** a
 * secretaria (é dela que sai a lotação do processo), então a saída não é
 * liberar o passo: é dizer de quem é a próxima ação.
 */
const push = vi.hoisted(() => vi.fn())
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))

const ORGANIZACAO = sessaoServidor.organization.id

function comSecretarias(secretarias: Array<{ id: string; name: string }>) {
  servidor.use(
    http.get(`${urlDaApi}/organizations/:id`, () =>
      HttpResponse.json({ ...sessaoServidor.organization, version: 1 }),
    ),
    http.get(`${urlDaApi}/organizations/:id/departments`, () =>
      HttpResponse.json(
        secretarias.map((s) => ({
          ...s,
          organizationId: ORGANIZACAO,
          acronym: null,
          active: true,
          version: 0,
        })),
      ),
    ),
  )
}

/** Quem já sabe o caminho escolhe na lista de sempre, sem a análise da necessidade (decisão 206). */
async function jaSeiOCaminho(caminho: RegExp) {
  await userEvent.click(await screen.findByRole("button", { name: "Já Sei o Caminho" }))
  await userEvent.click(screen.getByRole("button", { name: caminho }))
}

async function irParaIdentificacao() {
  await jaSeiOCaminho(/Pregão Eletrônico/)
  await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
}

describe("novo processo: a secretaria requisitante", () => {
  it("sem secretaria no órgão, diz o que falta e de quem é a ação", async () => {
    comSecretarias([])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()

    expect(await screen.findByText(/Nenhuma secretaria cadastrada/)).toBeInTheDocument()
    // Um servidor não cadastra secretaria: mandá-lo a Configurações sozinho
    // seria mandá-lo a uma tela que ele não acessa.
    expect(screen.getByText(/Peça ao coordenador/)).toBeInTheDocument()
    expect(screen.queryByText(/Selecione a secretaria requisitante para continuar/))
      .not.toBeInTheDocument()
  })

  it("o coordenador recebe o caminho, e não o recado de pedir a alguém", async () => {
    comSecretarias([])
    servidor.use(
      http.get(`${urlDaApi}/me`, () =>
        HttpResponse.json({
          ...sessaoServidor,
          user: { ...sessaoServidor.user, profileAccess: "COORDENADOR" },
        }),
      ),
    )
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()

    const link = await screen.findByRole("link", { name: "Equipe" })
    expect(link).toHaveAttribute("href", "/configuracoes/equipe#secretarias")
    expect(screen.queryByText(/Peça ao coordenador/)).not.toBeInTheDocument()
  })

  it("com secretaria cadastrada, ela aparece para escolher", async () => {
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()

    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))

    expect(
      await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Nenhuma secretaria cadastrada/)).not.toBeInTheDocument()
  })

  it("escolhida a secretaria, o resumo lateral deixa de dizer 'Não definido'", async () => {
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()

    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))

    // Duas ocorrências: o próprio seletor e o resumo ao lado.
    expect(await screen.findAllByText("Secretaria de Meio Ambiente")).toHaveLength(2)
  })
})

describe("novo processo: o número", () => {
  it("não é apresentado como se já existisse", async () => {
    comSecretarias([])
    renderizar(<NovoProcesso />)

    // "Será definido pelo servidor" era ambíguo — nesta plataforma "servidor" é
    // a pessoa — e vinha em monoespaçada destacada, a formatação reservada a
    // identificador de verdade.
    const numero = await screen.findByText("Gerado na criação")
    expect(numero.className).not.toMatch(/font-mono/)
    expect(numero.className).not.toMatch(/text-royal/)
  })
})

/**
 * A minuta de contrato consta obrigatoriamente como anexo do edital (Art. 18,
 * VI). Listada como mais um documento solto, ela parecia peça à parte — e vinha
 * desmarcada até no Pregão, em que o contrato é a regra.
 */
describe("novo processo: a minuta de contrato como anexo do edital", () => {
  async function irParaDocumentos(modalidade: RegExp, forma?: RegExp) {
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await jaSeiOCaminho(modalidade)
    if (forma) await userEvent.click(screen.getByRole("button", { name: forma }))
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Aquisição de computadores")
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "150 desktops")
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
  }

  it("no Pregão, vem sob o Edital, já marcada", async () => {
    await irParaDocumentos(/Pregão Eletrônico/)

    const minuta = await screen.findByRole("button", { name: /Minuta de Contrato/ })
    expect(minuta).toHaveAttribute("aria-pressed", "true")
    expect(minuta).toHaveTextContent("Anexo do Edital")
    expect(minuta).toHaveTextContent("Art. 18, VI, Lei 14.133/21")
    // Numerada como subitem do Edital, e não como o sexto documento.
    const edital = screen.getByRole("button", { name: /Edital de Licitação/ })
    expect(edital).toHaveTextContent("5.")
    expect(minuta).toHaveTextContent("5.1")
  })

  it("continua opcional: dá para desmarcar", async () => {
    await irParaDocumentos(/Pregão Eletrônico/)

    const minuta = await screen.findByRole("button", { name: /Minuta de Contrato/ })
    await userEvent.click(minuta)
    expect(minuta).toHaveAttribute("aria-pressed", "false")
  })

  it("na Dispensa, sem edital, fica solta — e marcada, porque o contrato é a regra (Art. 95)", async () => {
    await irParaDocumentos(/Dispensa de Licitação/, /^Dispensa Direta/)

    const minuta = await screen.findByRole("button", { name: /Minuta de Contrato/ })
    expect(minuta).toHaveAttribute("aria-pressed", "true")
    expect(minuta).toHaveTextContent("Recomendado")
    expect(minuta).not.toHaveTextContent("Anexo do Edital")
  })
})

/**
 * Na dispensa por valor, a contratação é "preferencialmente precedida" de aviso
 * com prazo mínimo de 3 dias úteis (Art. 75, § 3º). Só os incisos I e II.
 */
/**
 * A dispensa é direta ou com disputa (ADR-046 do back-end), e cada forma tem os
 * seus documentos: a com disputa, as opções do pregão com o Aviso no lugar do
 * edital; a direta, sem aviso nem edital.
 */
describe("novo processo: as duas formas da dispensa", () => {
  async function irParaDocumentosDaDispensa(forma: RegExp, inciso?: RegExp) {
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await jaSeiOCaminho(/Dispensa de Licitação/)
    await userEvent.click(screen.getByRole("button", { name: forma }))
    if (inciso) {
      await userEvent.click(screen.getByRole("button", { name: "Fundamento da Dispensa" }))
      await userEvent.click(await screen.findByRole("option", { name: inciso }))
    }
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Aquisição de toner")
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Toner")
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
  }

  it("sem escolher a forma, não segue — é ela que decide os documentos", async () => {
    comSecretarias([])
    renderizar(<NovoProcesso />)
    await jaSeiOCaminho(/Dispensa de Licitação/)

    expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: /^Dispensa com Disputa/ }))
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeEnabled()
  })

  it("com disputa: as opções do pregão, com o aviso obrigatório no lugar do edital", async () => {
    await irParaDocumentosDaDispensa(/^Dispensa com Disputa/, /Art\. 75, II/)

    const aviso = await screen.findByRole("button", { name: /Aviso de Contratação Direta/ })
    expect(aviso).toHaveAttribute("aria-pressed", "true")
    expect(aviso).toHaveTextContent("Obrigatório")
    expect(screen.getByRole("button", { name: /Estudo Técnico Preliminar/ })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: /Minuta de Contrato/ })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: /Mapa de Riscos/ })).toHaveAttribute("aria-pressed", "false")
    expect(screen.queryByRole("button", { name: /Edital de Licitação/ })).not.toBeInTheDocument()
    expect(screen.getByText(/faz o papel do edital/)).toBeInTheDocument()
    // O resumo diz a forma, e não só "Dispensa de Licitação".
    expect(screen.getAllByText("Dispensa com Disputa").length).toBeGreaterThan(0)
  })

  it("direta: sem aviso, com a cotação marcada — e na dispensa por valor lembra o aviso", async () => {
    await irParaDocumentosDaDispensa(/^Dispensa Direta/, /Art\. 75, II/)

    await screen.findByRole("button", { name: /Termo de Referência/ })
    expect(screen.queryByRole("button", { name: /Aviso de Contratação Direta/ })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Cotação de Mercado/ })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: /Estudo Técnico Preliminar/ })).toHaveAttribute("aria-pressed", "false")
    expect(screen.getByText(/precedida de aviso \(Art\. 75, § 3º\)/)).toBeInTheDocument()
  })

  it("a forma vai ao servidor com o processo", async () => {
    let dados: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        const corpo = await request.formData()
        dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
        return HttpResponse.json({}, { status: 500 })
      }),
    )
    await irParaDocumentosDaDispensa(/^Dispensa com Disputa/)
    await userEvent.click(await screen.findByRole("button", { name: /Criar Processo/ }))

    await waitFor(() => expect(dados.dispensationForm).toBe("DISPUTE"))
    expect(dados.documents).toEqual(expect.arrayContaining(["TR", "AVISO", "ETP", "CONTRATO"]))
  })
})

describe("novo processo: a inexigibilidade", () => {
  it("cita o Art. 74 na escolha e na explicação dos documentos", async () => {
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: "Já Sei o Caminho" }))
    const card = screen.getByRole("button", { name: /Inexigibilidade/ })
    expect(card).toHaveTextContent("Art. 74 da Lei 14.133/21")
  })
})

/** A natureza do objeto escolhe a minuta da AGU do TR e do Contrato (ADR-053). */
describe("novo processo: a natureza do objeto", () => {
  it("é opcional e, escolhida, vai ao servidor com o processo", async () => {
    let dados: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        const corpo = await request.formData()
        dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
        return HttpResponse.json({}, { status: 500 })
      }),
    )
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()
    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Reforma da escola")
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Reforma")

    // Em pílulas, como os contextos: nada vem marcado além de "Não informar agora".
    const naturezas = screen.getByRole("radiogroup", { name: "Natureza do Objeto" })
    expect(within(naturezas).getByRole("radio", { checked: true })).toHaveTextContent("Não informar agora")
    const obra = within(naturezas).getByRole("radio", { name: "Obras e serviços de engenharia" })
    expect(obra).toHaveAttribute("title", expect.stringContaining("minutas de obras da AGU"))
    await userEvent.click(obra)
    expect(obra).toHaveAttribute("aria-checked", "true")
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    await userEvent.click(await screen.findByRole("button", { name: /Criar Processo/ }))

    await waitFor(() => expect(dados.objectNature).toBe("WORKS_AND_ENGINEERING"))
  })
})


/** O número do processo no sistema do órgão (ADR-096 do back-end). */
describe("novo processo: o número no órgão", () => {
  async function preencherIdentificacao() {
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()
    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Reforma da escola")
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Reforma")
  }

  function capturarCriacao() {
    const capturado: { dados: Record<string, unknown> | null } = { dados: null }
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        const corpo = await request.formData()
        capturado.dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
        return HttpResponse.json({}, { status: 500 })
      }),
    )
    return capturado
  }

  it("é opcional: sem ele o processo nasce como sempre", async () => {
    const capturado = capturarCriacao()
    await preencherIdentificacao()
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    await userEvent.click(await screen.findByRole("button", { name: /Criar Processo/ }))

    await waitFor(() => expect(capturado.dados).not.toBeNull())
    expect(capturado.dados?.externalProtocolNumber).toBeNull()
  })

  it("informado, vai aparado ao servidor e aparece no resumo", async () => {
    const capturado = capturarCriacao()
    await preencherIdentificacao()
    await userEvent.type(screen.getByLabelText("Número do Processo no Órgão"), "  004321/2025 ")
    expect(screen.getByText("Número no órgão").nextElementSibling).toHaveTextContent("004321/2025")
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    await userEvent.click(await screen.findByRole("button", { name: /Criar Processo/ }))

    await waitFor(() => expect(capturado.dados?.externalProtocolNumber).toBe("004321/2025"))
  })

  it("acima de 60 caracteres, diz o limite e não segue", async () => {
    await preencherIdentificacao()
    await userEvent.type(screen.getByLabelText("Número do Processo no Órgão"), "9".repeat(61))
    await userEvent.tab()

    expect(screen.getByText("O número do processo no órgão tem até 60 caracteres.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled()
    await userEvent.type(screen.getByLabelText("Número do Processo no Órgão"), "{Backspace}")
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeEnabled()
  })
})

/**
 * O duplo clique em Criar Processo (auditoria do plano de processos externos):
 * os dois cliques chegam na mesma tarefa, antes de o botão ficar desligado, e o
 * servidor gravava dois processos.
 */
describe("novo processo: o digitado e não criado (decisão 150)", () => {
  const CHAVE = "geradocs:rascunho:abertura:novo"

  it("volta no primeiro passo depois de atualizar; criar o processo o apaga", async () => {
    let criado: Record<string, unknown> | null = null
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, async ({ request }) => {
        const corpo = await request.formData()
        criado = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
        return HttpResponse.json(processoApi, { status: 201 })
      }),
    )
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()
    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Reforma da escola")
    await userEvent.type(screen.getByLabelText("Número do Processo no Órgão"), "004321/2025")
    cleanup()

    renderizar(<NovoProcesso />)
    expect(await screen.findByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    // No primeiro passo, com a modalidade já escolhida: segue sem escolher de novo.
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    expect(await screen.findByLabelText("Número do Processo no Órgão")).toHaveValue("004321/2025")
    expect(screen.getByPlaceholderText(/Modernização dos laboratórios/)).toHaveValue("Reforma da escola")
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Reforma")
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    await userEvent.click(await screen.findByRole("button", { name: /Criar Processo/ }))

    await waitFor(() => expect(criado).not.toBeNull())
    expect(criado).toMatchObject({ externalProtocolNumber: "004321/2025" })
    await waitFor(() => expect(window.sessionStorage.getItem(CHAVE)).toBeNull())
  })

  it("descartar volta ao formulário em branco", async () => {
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Reforma da escola")
    cleanup()

    renderizar(<NovoProcesso />)
    await userEvent.click(await screen.findByRole("button", { name: "Descartar o recuperado" }))
    expect(screen.queryByText("Recuperamos o que você digitou aqui e não salvou.")).not.toBeInTheDocument()
    // Sem necessidade escrita nem caminho, só há o que escrever e o que analisar.
    expect(screen.queryByRole("button", { name: /Continuar/ })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ver o Caminho" })).toBeDisabled()
    expect(window.sessionStorage.getItem(CHAVE)).toBeNull()
  })
})

describe("novo processo: o duplo clique", () => {
  it("manda um pedido só; a recusa vira aviso, e o clique seguinte manda de novo", async () => {
    let pedidos = 0
    const RECUSA = "Outro pedido gravou o mesmo registro ao mesmo tempo. Recarregue a página e confira antes de tentar de novo."
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes`, () => {
        pedidos++
        return HttpResponse.json({ status: 409, code: "CONCURRENT_WRITE", detail: RECUSA }, { status: 409 })
      }),
    )
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()
    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Reforma da escola")
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Reforma")
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    const criar = await screen.findByRole("button", { name: /Criar Processo/ })

    fireEvent.click(criar)
    fireEvent.click(criar)
    // A recusa chega como aviso, com o texto do servidor, e o botão volta.
    await waitFor(() => expect(avisos).toHaveBeenCalledWith(RECUSA))
    await waitFor(() => expect(criar).toBeEnabled())
    expect(pedidos).toBe(1)

    fireEvent.click(criar)
    await waitFor(() => expect(pedidos).toBe(2))
  })
})

describe("novo processo: a tela não abre com erro", () => {
  const secretaria = { id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }
  const descricao = () => screen.getByPlaceholderText(/Modernização dos laboratórios/)

  it("ao chegar, nada em vermelho: uma linha diz o que falta preencher", async () => {
    // Com uma só, a secretaria já viria escolhida (decisão 214).
    comSecretarias([secretaria, { id: "02753761-6201-45f7-a9d9-2a1abf6d4f3d", name: "Secretaria de Obras" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()

    expect(screen.queryByText(/para continuar\.$/)).not.toBeInTheDocument()
    expect(
      screen.getByText("Falta preencher: Secretaria Requisitante, Descrição do Processo e DFD ou Objeto da Demanda."),
    ).toBeVisible()
    expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled()
  })

  it("o campo deixado em branco avisa só depois que a pessoa sai dele", async () => {
    comSecretarias([secretaria])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()

    await userEvent.click(descricao())
    expect(screen.queryByText("Informe a descrição do processo para continuar.")).not.toBeInTheDocument()
    await userEvent.tab()
    expect(screen.getByText("Informe a descrição do processo para continuar.")).toBeInTheDocument()
    await userEvent.type(descricao(), "Mesas para a sede")
    expect(screen.queryByText("Informe a descrição do processo para continuar.")).not.toBeInTheDocument()
  })

  it("o resumo mostra só o que já foi preenchido", async () => {
    comSecretarias([secretaria])
    renderizar(<NovoProcesso />)
    await screen.findByText("Gerado na criação")
    expect(screen.queryByText("Não definido")).not.toBeInTheDocument()
    expect(screen.queryByText("Descrição", { selector: "dt" })).not.toBeInTheDocument()

    await irParaIdentificacao()
    await userEvent.type(descricao(), "Mesas para a sede")
    expect(screen.getByText("Descrição", { selector: "dt" }).nextElementSibling).toHaveTextContent("Mesas para a sede")
  })
})

describe("novo processo: depois de criar", () => {
  it("a pessoa cai dentro do processo criado, e não na lista", async () => {
    servidor.use(http.post(`${urlDaApi}/procurement-processes`, () => HttpResponse.json(processoApi, { status: 201 })))
    comSecretarias([{ id: "02753761-6201-45f7-a9d9-2a1abf6d4f3c", name: "Secretaria de Meio Ambiente" }])
    renderizar(<NovoProcesso />)
    await irParaIdentificacao()
    await userEvent.click(screen.getByRole("button", { name: /Secretaria requisitante/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Meio Ambiente" }))
    await userEvent.type(screen.getByPlaceholderText(/Modernização dos laboratórios/), "Reforma da escola")
    await userEvent.type(screen.getByPlaceholderText(/Aquisição de 150 microcomputadores/), "Reforma")
    await userEvent.click(screen.getByRole("button", { name: /Continuar/ }))
    push.mockClear()
    await userEvent.click(await screen.findByRole("button", { name: /Criar Processo/ }))
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/processos/detalhe?id=${processoApi.id}`))
  })
})
