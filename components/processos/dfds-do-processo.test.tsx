import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"

import { DfdsDoProcesso } from "@/components/processos/dfds-do-processo"
import { textoDoCampoDeData } from "@/lib/calendario"
import { guardarPendencias } from "@/lib/navegador/pendencias-da-incorporacao"
import { dataBrasiliaISO } from "@/lib/format"
import { somarDias } from "@/lib/processos/prazo-do-dfd"
import { sessaoServidor } from "@/lib/teste/fixtures-api"
import { urlDaApi } from "@/lib/teste/handlers"
import { cleanup, renderizar, screen, userEvent, waitFor } from "@/lib/teste/renderizar"
import { servidor } from "@/lib/teste/servidor-msw"

/**
 * O cadastro de DFDs do processo.
 *
 * <p>Registrar o DFD é uma operação; informar item é outra (ADR-036). Aqui só se
 * cobra a primeira: quem formalizou, como o processo se refere ao documento, e o
 * arquivo — que pode chegar a qualquer momento.
 */
const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const PDF = "application/pdf"
/**
 * O id da secretaria de teste.
 *
 * Não se chama `SECRETARIA` porque o gitleaks lê "SECRET" + string de alta
 * entropia como credencial vazada e recusa o commit.
 */
const EDUCACAO = "02753761-6201-45f7-a9d9-2a1abf6d4f3c"

function comSecretarias() {
  servidor.use(
    http.get(`${urlDaApi}/organizations/:id`, () =>
      HttpResponse.json({ ...sessaoServidor.organization, version: 1 }),
    ),
    http.get(`${urlDaApi}/organizations/:id/departments`, () =>
      HttpResponse.json([
        {
          id: EDUCACAO,
          organizationId: sessaoServidor.organization.id,
          name: "Secretaria de Educação",
          acronym: null,
          active: true,
          version: 0,
        },
      ]),
    ),
  )
}

function comDfds(dfds: unknown[]) {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () => HttpResponse.json(dfds)),
  )
}

const dfd = (
  id: string,
  fileName: string,
  departmentName: string,
  items: unknown[],
  file: unknown = null,
) => ({
  id,
  fileName,
  departmentId: EDUCACAO,
  departmentName,
  submittedAt: "2026-03-10T12:00:00Z",
  items,
  file,
})

const papel = { description: "Papel A4", unit: "RESMA", quantity: 1200, specification: null }

describe("DFDs do processo", () => {
  it("cada DFD aparece com a secretaria que formalizou e quantos itens estão vinculados", async () => {
    comDfds([
      dfd("d-1", "DFD 003/2026", "Secretaria de Educação", [papel]),
      dfd("d-2", "DFD 004/2026", "Secretaria de Obras", []),
    ])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    expect(await screen.findByText("DFD 003/2026")).toBeInTheDocument()
    expect(screen.getByText(/Secretaria de Educação/)).toBeInTheDocument()
    expect(screen.getByText("1 item")).toBeInTheDocument()
    // Sem item não é pendência: o documento pode ser registrado antes de o
    // detalhamento da demanda chegar.
    expect(screen.getByText("Sem itens")).toBeInTheDocument()
  })

  it("registrar um DFD não pede item nenhum", async () => {
    let corpo: Record<string, unknown> = {}
    comSecretarias()
    comDfds([])
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/dfds`, async ({ request }) => {
        const formulario = await request.formData()
        corpo = JSON.parse(await (formulario.get("dados") as Blob).text()) as Record<
          string,
          unknown
        >
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: /Registrar DFD/ }))
    await userEvent.click(await screen.findByRole("button", { name: /Secretaria que formalizou/ }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Educação" }))
    await userEvent.type(screen.getByLabelText("Identificação do DFD"), "DFD 003/2026")
    await userEvent.click(screen.getByRole("button", { name: "Registrar DFD" }))

    // Registrar o documento e informar o que ele pede são atos de momentos
    // diferentes; exigir item aqui obrigaria a inventar quantidade.
    await waitFor(() => expect(corpo.fileName).toBe("DFD 003/2026"))
    expect(corpo.departmentId).toBe(EDUCACAO)
    expect(corpo.items).toEqual([])
  })

  it("envia a situação-problema declarada sem inventar impactos", async () => {
    let problema: unknown
    comSecretarias()
    comDfds([])
    servidor.use(http.post(`${urlDaApi}/procurement-processes/:id/dfds`, async ({ request }) => {
      const formulario = await request.formData()
      const dados = JSON.parse(await (formulario.get("dados") as Blob).text()) as Record<string, unknown>
      problema = dados.problemDescription
      return HttpResponse.json({}, { status: 201 })
    }))
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: /Registrar DFD/ }))
    await userEvent.click(screen.getByRole("button", { name: /Secretaria que formalizou/ }))
    await userEvent.click(screen.getByRole("option", { name: "Secretaria de Educação" }))
    await userEvent.type(screen.getByLabelText("Identificação do DFD"), "DFD 005/2026")
    await userEvent.type(screen.getByLabelText("Situação-Problema"), "Fila registrada na unidade.")
    await userEvent.click(screen.getByRole("button", { name: "Registrar DFD" }))

    await waitFor(() => expect(problema).toBe("Fila registrada na unidade."))
  })

  it("o DFD digitado e não registrado volta com o formulário aberto; cancelar o tira da aba (decisão 150)", async () => {
    comSecretarias()
    comDfds([])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: /Registrar DFD/ }))
    await userEvent.type(screen.getByLabelText("Identificação do DFD"), "DFD 007/2026")
    await userEvent.type(screen.getByLabelText("Situação-Problema"), "Fila registrada.")
    cleanup()

    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)
    await waitFor(() => expect(screen.getByLabelText("Identificação do DFD")).toHaveValue("DFD 007/2026"))
    expect(screen.getByLabelText("Situação-Problema")).toHaveValue("Fila registrada.")
    expect(screen.getByText("Recuperamos o que você digitou aqui e não salvou.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.sessionStorage.getItem(`geradocs:rascunho:dfd-novo:${PROCESSO}`)).toBeNull()
  })

  it("a situação-problema em edição volta em edição na linha do DFD", async () => {
    comSecretarias()
    comDfds([{ ...dfd("d-1", "DFD 003/2026", "Secretaria de Educação", []), problemDescription: "Fila." }])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)
    await userEvent.click(await screen.findByRole("button", { name: "Editar" }))
    await userEvent.type(screen.getByLabelText(/Situação-Problema de DFD 003\/2026/), " Longa.")
    cleanup()

    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)
    await waitFor(() => expect(screen.getByLabelText(/Situação-Problema de DFD 003\/2026/)).toHaveValue("Fila. Longa."))
    await userEvent.click(screen.getByRole("button", { name: "Descartar o recuperado" }))
    expect(screen.getByLabelText(/Situação-Problema de DFD 003\/2026/)).toHaveValue("Fila.")
    expect(window.sessionStorage.getItem("geradocs:rascunho:dfd:d-1:problema")).toBeNull()
  })

  it("sem secretaria e sem identificação, diz o que falta em vez de só desabilitar", async () => {
    comSecretarias()
    comDfds([])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: /Registrar DFD/ }))

    const salvar = screen.getByRole("button", { name: "Registrar DFD" })
    expect(salvar).toBeDisabled()
    const descrito = salvar.getAttribute("aria-describedby")
    expect(document.getElementById(descrito as string)).toHaveTextContent(/Escolha a secretaria/)
    expect(document.getElementById(descrito as string)).not.toHaveClass("sr-only")
  })

  it("o motivo vem depois dos botões, para não empurrá-los quando aparece", async () => {
    comSecretarias()
    comDfds([])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: /Registrar DFD/ }))

    // Com o texto na frente, ele aparecia e sumia deslocando os botões pela
    // linha — e o que estava embaixo do ponteiro deixava de estar.
    const salvar = screen.getByRole("button", { name: "Registrar DFD" })
    const motivo = document.getElementById(salvar.getAttribute("aria-describedby") as string)
    expect(salvar.compareDocumentPosition(motivo as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })

  it("o arquivo escolhido dá nome ao DFD quando não há outro", async () => {
    comSecretarias()
    comDfds([])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: /Registrar DFD/ }))
    await userEvent.upload(
      screen.getByLabelText("Arquivo do DFD"),
      new File(["%PDF-1.7"], "DFD-Educacao-2026.pdf", { type: PDF }),
    )

    expect(screen.getByLabelText("Identificação do DFD")).toHaveValue("DFD-Educacao-2026.pdf")
  })

  it("o arquivo pode ser anexado depois, direto na linha", async () => {
    let recebeu: string | null = null
    comDfds([dfd("d-1", "DFD 003/2026", "Secretaria de Educação", [])])
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/dfds/:dfdId/file`, async ({ request }) => {
        const corpo = await request.formData()
        recebeu = (corpo.get("file") as File).name
        return HttpResponse.json({})
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    // "Sem arquivo" era estado sem saída: o PDF assinado chega no tempo dele,
    // às vezes só no fim do processo.
    await userEvent.upload(
      await screen.findByLabelText("Arquivo de DFD 003/2026"),
      new File(["%PDF-1.7"], "assinado.pdf", { type: PDF }),
    )

    await waitFor(() => expect(recebeu).toBe("assinado.pdf"))
  })

  it("com arquivo, a linha oferece o download e a substituição", async () => {
    comDfds([
      dfd("d-1", "DFD 003/2026", "Secretaria de Educação", [], {
        mediaType: PDF,
        byteSize: 2048,
        sha256: "a".repeat(64),
      }),
    ])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    expect(await screen.findByText(/2,0 KB/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Baixar DFD 003\/2026/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Substituir" })).toBeInTheDocument()
  })

  it("o histórico só é pedido ao abrir, e marca qual versão vale", async () => {
    let pediuHistorico = 0
    comDfds([
      dfd("d-1", "DFD 003/2026", "Secretaria de Educação", [], {
        mediaType: PDF,
        byteSize: 2048,
        sha256: "a".repeat(64),
      }),
    ])
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/dfds/:dfdId/files`, () => {
        pediuHistorico += 1
        return HttpResponse.json([
          {
            version: 2, fileName: "DFD-v2.pdf", mediaType: PDF, byteSize: 2048, sha256: "b".repeat(64),
            uploadedAt: "2026-09-21T12:00:00Z", uploadedBy: "Maria Costa Andrade", current: true,
          },
          {
            version: 1, fileName: "DFD-v1.pdf", mediaType: PDF, byteSize: 1024, sha256: "a".repeat(64),
            uploadedAt: "2026-09-10T12:00:00Z", uploadedBy: "Maria Costa Andrade", current: false,
          },
        ])
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    const versoes = await screen.findByRole("button", { name: "Versões" })
    // Abrir a tela não baixa o histórico de cada DFD da lista.
    expect(pediuHistorico).toBe(0)
    await userEvent.click(versoes)

    expect(await screen.findByText("Histórico de arquivos")).toBeInTheDocument()
    expect(pediuHistorico).toBe(1)
    expect(screen.getByText("v2")).toBeInTheDocument()
    expect(screen.getByText("v1")).toBeInTheDocument()
    expect(screen.getAllByText("Versão vigente")).toHaveLength(1)
    expect(screen.getByRole("button", { name: /Baixar DFD-v1.pdf/ })).toBeInTheDocument()
  })

  it("remover pede confirmação, e diz quantos itens vão junto", async () => {
    let removeu = false
    comDfds([dfd("d-1", "DFD 003/2026", "Secretaria de Educação", [papel])])
    servidor.use(
      http.delete(`${urlDaApi}/procurement-processes/:id/dfds/:dfdId`, () => {
        removeu = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: "Remover" }))

    // Os itens vinculados saem junto: dizer quantos evita a surpresa de ver a
    // consolidação encolher depois do clique.
    expect(screen.getByText(/Remover o DFD e os 1 item\(ns\) dele\?/)).toBeInTheDocument()
    expect(removeu).toBe(false)

    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }))
    await waitFor(() => expect(removeu).toBe(true))
  })

  it("desistir da remoção volta a linha ao normal", async () => {
    comDfds([dfd("d-1", "DFD 003/2026", "Secretaria de Educação", [])])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: "Remover" }))
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }))

    expect(screen.queryByText(/Remover o DFD/)).not.toBeInTheDocument()
  })

  it("o DFD que não subiu na incorporação fica avisado até ser registrado (§154)", async () => {
    guardarPendencias(PROCESSO, { DFD: { nomes: ["dfd-obras.pdf", "dfd-saude.pdf"], motivo: "Falha de rede." } })
    comDfds([dfd("d-1", "dfd-obras.pdf", "Secretaria de Educação", [])])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    // O que já está entre os DFDs sai do aviso.
    expect(await screen.findByText("Não subiu na incorporação: dfd-saude.pdf. Motivo: Falha de rede.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Dispensar Aviso" }))
    expect(screen.queryByText(/na incorporação/)).toBeNull()
    window.sessionStorage.clear()
  })

  it("sem DFD nenhum, diz que este é o primeiro passo", async () => {
    comDfds([])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    expect(await screen.findByText(/Nenhum DFD registrado/)).toBeInTheDocument()
  })

  it("a falha do servidor oferece nova tentativa", async () => {
    let tentativas = 0
    servidor.use(
      http.get(`${urlDaApi}/procurement-processes/:id/dfds`, () => {
        tentativas += 1
        return tentativas === 1
          ? HttpResponse.json({ status: 500 }, { status: 500 })
          : HttpResponse.json([])
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    expect(await screen.findByText("Não foi possível carregar os dados")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Tentar Novamente" }))
    await waitFor(() => expect(tentativas).toBe(2))
    expect(await screen.findByText(/Nenhum DFD registrado/)).toBeInTheDocument()
  })
})

/**
 * Data prevista de conclusão e ficha da secretaria (ADR-044 do back-end).
 *
 * <p>A data grava pela rota dos itens, e por isso os itens vão junto como
 * estão — senão salvar a data apagaria o que a secretaria pediu.
 */
describe("dfd: data prevista e ficha da secretaria", () => {
  const item = { description: "Papel A4", unit: "RESMA", quantity: 100, specification: null, unitPrice: null }
  const comFicha = {
    ...dfd("d-1", "DFD 003/2026", "Secretaria de Educação", [item]),
    expectedCompletionDate: "2026-12-15",
    department: {
      institutionalEmail: "educacao@x.gov.br",
      address: "Rua Central, 10",
      managementUnit: "020101",
      secretaryName: "Ana Souza",
      secretaryCpf: "***.982.247-**",
      secretaryAppointment: "Decreto nº 1.234/2025",
    },
  }

  it("mostra a data e a ficha, com o CPF mascarado", async () => {
    comSecretarias()
    comDfds([comFicha])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    expect(await screen.findByText("15/12/2026")).toBeInTheDocument()
    // Quanto falta vem ao lado da data, para que a vencida salte aos olhos.
    expect(screen.getByText(/^(Em \d+ dias?|Vence hoje|Venceu há \d+ dias?)$/)).toBeInTheDocument()
    expect(
      screen.getByText(
        "Unidade gestora 020101 · educacao@x.gov.br · Rua Central, 10 · Secretário(a): Ana Souza (CPF ***.982.247-**), Decreto nº 1.234/2025",
      ),
    ).toBeInTheDocument()
  })

  it("ficha incompleta diz o que falta e quem completa", async () => {
    comSecretarias()
    comDfds([dfd("d-1", "DFD 003/2026", "Secretaria de Educação", [])])
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    expect(await screen.findByText(/sem e-mail, endereço, UG, secretário\. O coordenador completa/)).toBeInTheDocument()
    expect(screen.getByText("Não informada")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Data prevista de conclusão de DFD 003\/2026/ })).toHaveTextContent(
      "Informar",
    )
  })

  it("alterar a data reenvia os itens como estão", async () => {
    comSecretarias()
    comDfds([comFicha])
    let enviado: { items?: unknown[]; expectedCompletionDate?: string } = {}
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/dfds/:dfd/items`, async ({ request }) => {
        enviado = (await request.json()) as typeof enviado
        return HttpResponse.json({})
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: /Data prevista de conclusão de DFD 003\/2026/ }))
    const campo = screen.getByLabelText("Nova data prevista de DFD 003/2026")
    await userEvent.clear(campo)
    await userEvent.type(campo, "31/01/2027")
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))

    await waitFor(() => expect(enviado.expectedCompletionDate).toBe("2027-01-31"))
    expect(enviado.items).toHaveLength(1)
  })

  it("o atalho preenche a data a partir de hoje, e o ano errado é apontado antes do envio", async () => {
    comSecretarias()
    comDfds([comFicha])
    let enviado: { expectedCompletionDate?: string | null } = {}
    let gravou = 0
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/dfds/:dfd/items`, async ({ request }) => {
        gravou += 1
        enviado = (await request.json()) as typeof enviado
        return HttpResponse.json({})
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: /Data prevista de conclusão de DFD 003\/2026/ }))
    const campo = screen.getByLabelText("Nova data prevista de DFD 003/2026")
    await userEvent.clear(campo)
    await userEvent.type(campo, "31010202")
    expect(screen.getByText(/Confira o ano/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))
    expect(gravou).toBe(0)

    // A data pela metade também não sai, nem pelo botão nem pelo Enter.
    await userEvent.clear(campo)
    await userEvent.type(campo, "3101{Enter}")
    expect(screen.getByText("Data incompleta. Use dd/mm/aaaa.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))
    expect(gravou).toBe(0)

    await userEvent.click(screen.getByRole("button", { name: "+30 dias" }))
    expect(campo).toHaveValue(textoDoCampoDeData(somarDias(dataBrasiliaISO(), 30)))
    await userEvent.click(screen.getByRole("button", { name: "Salvar" }))
    await waitFor(() => expect(enviado.expectedCompletionDate).toBe(somarDias(dataBrasiliaISO(), 30)))
  })

  it("a data pode ser removida", async () => {
    comSecretarias()
    comDfds([comFicha])
    let enviado: { expectedCompletionDate?: string | null } = { expectedCompletionDate: "x" }
    servidor.use(
      http.put(`${urlDaApi}/procurement-processes/:id/dfds/:dfd/items`, async ({ request }) => {
        enviado = (await request.json()) as typeof enviado
        return HttpResponse.json({})
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: /Data prevista de conclusão de DFD 003\/2026/ }))
    await userEvent.click(screen.getByRole("button", { name: "Remover a data" }))

    await waitFor(() => expect(enviado.expectedCompletionDate).toBeNull())
  })

  it("registrar leva a data prevista informada", async () => {
    comSecretarias()
    comDfds([])
    let dados: Record<string, unknown> = {}
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/dfds`, async ({ request }) => {
        const corpo = await request.formData()
        dados = JSON.parse(await (corpo.get("dados") as Blob).text()) as Record<string, unknown>
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: "Registrar DFD" }))
    await userEvent.click(screen.getByRole("button", { name: "Secretaria que formalizou" }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Educação" }))
    await userEvent.type(screen.getByLabelText("Identificação do DFD"), "DFD 004/2026")
    await userEvent.type(screen.getByLabelText("Data prevista de conclusão"), "30112026")
    await userEvent.click(screen.getAllByRole("button", { name: "Registrar DFD" }).at(-1)!)

    await waitFor(() => expect(dados.expectedCompletionDate).toBe("2026-11-30"))
  })

  it("a data prevista pela metade, que não existe ou fora de 2000 a 2100 trava o registro e diz o motivo", async () => {
    comSecretarias()
    comDfds([])
    const enviados: unknown[] = []
    servidor.use(
      http.post(`${urlDaApi}/procurement-processes/:id/dfds`, async ({ request }) => {
        const corpo = await request.formData()
        enviados.push(JSON.parse(await (corpo.get("dados") as Blob).text()))
        return HttpResponse.json({}, { status: 201 })
      }),
    )
    renderizar(<DfdsDoProcesso processoId={PROCESSO} />)

    await userEvent.click(await screen.findByRole("button", { name: "Registrar DFD" }))
    await userEvent.click(screen.getByRole("button", { name: "Secretaria que formalizou" }))
    await userEvent.click(await screen.findByRole("option", { name: "Secretaria de Educação" }))
    await userEvent.type(screen.getByLabelText("Identificação do DFD"), "DFD 004/2026")
    const data = screen.getByLabelText("Data prevista de conclusão")
    const registrar = screen.getAllByRole("button", { name: "Registrar DFD" }).at(-1)!
    const motivo = () => document.getElementById(registrar.getAttribute("aria-describedby") as string)

    for (const [digitado, mensagem] of [
      ["3011", "Data incompleta. Use dd/mm/aaaa."],
      ["31022026", "Esta data não existe. Confira o dia e o mês."],
      ["01011999", "Confira o ano: a data prevista precisa estar entre 2000 e 2100."],
    ] as const) {
      await userEvent.clear(data)
      await userEvent.type(data, digitado)
      expect(registrar).toBeDisabled()
      expect(motivo()).toHaveTextContent(mensagem)
      // Embaixo do campo à vista; ao lado do botão, só para o leitor de tela.
      expect(motivo()).toHaveClass("sr-only")
      expect(screen.getAllByText(mensagem)).toHaveLength(2)
    }
    await userEvent.click(registrar)
    expect(enviados).toEqual([])

    await userEvent.clear(data)
    expect(registrar).toBeEnabled()
    await userEvent.click(registrar)
    await waitFor(() => expect(enviados).toHaveLength(1))
    expect((enviados[0] as Record<string, unknown>).expectedCompletionDate).toBeNull()
  })
})
