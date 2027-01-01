import { expect, type Page, test } from "@playwright/test"

import { comSessao, processo, rota, sessaoServidor } from "./api"

/**
 * A leitura dos documentos na incorporação (ADR-142 do back-end, §158): cada
 * arquivo é lido ao chegar, sem nada gravado, e os Dados do Processo vêm
 * preenchidos com a origem e o trecho, para conferir. A leitura nunca escreve
 * por cima do que a pessoa digitou, e nada trava: o arquivo sem texto, o que
 * parece de outro tipo e a modalidade citada diferente são avisos.
 */
const API = "**/api/v1"

const ADMINISTRACAO = "8a7b6c5d-4e3f-4a2b-9c8d-7e6f5a4b3c2d"
const SAUDE = "1b2c3d4e-5f60-4718-9a0b-c1d2e3f4a5b6"

const incorporado = {
  ...processo,
  processNumber: "PROC-2026-000009",
  externalProtocolNumber: "6178/2025",
  origin: "IMPORTED",
  externalOpenedOn: "2025-03-10",
  importedAt: "2026-12-20T12:00:00Z",
}

const PDF = (nome: string) => ({ name: nome, mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.7 ${nome}\n%%EOF`) })
const DOCX = (nome: string) => ({
  name: nome,
  mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  buffer: Buffer.from(`PK ${nome}`),
})

const achado = (value: unknown, page: number | undefined, excerpt: string) => ({ value, page, excerpt })

/** O TR da inexigibilidade, como a leitura por regras o devolve. */
const trLido = {
  fileName: "tr.pdf",
  format: "PDF",
  pageCount: 3,
  textAvailable: true,
  text: "TERMO DE REFERÊNCIA",
  recognizedType: "TR",
  documentDate: achado("2025-03-23", 3, "Vitória/ES, 23 de março de 2025"),
  processNumber: achado("6178/2025", 1, "Processo nº 6178/2025"),
  description: achado("Contratação de buffet para eventos da Saúde", 1, "OBJETO: Contratação de buffet para eventos da Saúde"),
  demandObject: achado(
    "Contratação de empresa especializada em serviços de buffet.",
    2,
    "Constitui objeto do presente Termo de Referência a contratação de empresa especializada em serviços de buffet.",
  ),
  department: achado({ id: SAUDE, name: "Secretaria Municipal de Saúde" }, 1, "Requerente: SEMUS"),
  nature: achado("SERVICES", 2, "prestação de serviços"),
  estimatedValue: achado(119803.78, 2, "valor total estimado de R$ 119.803,78"),
  legalBasis: achado("Art. 74, I, Lei 14.133/21", 2, "art. 74, I, da Lei nº 14.133/2021"),
  citedModality: achado("SOLE_SOURCE", 2, "inexigibilidade de licitação"),
}

const vazio = (fileName: string) => ({ fileName, format: "PDF", pageCount: 1, textAvailable: true, text: "" })

/** O nome do arquivo de um envio multipart. */
function nomeDoArquivo(corpo: string) {
  return /name="file"; filename="([^"]+)"/.exec(corpo)?.[1] ?? ""
}

/**
 * O assistente com duas secretarias e o servidor da leitura: `leituras` diz o
 * que cada arquivo devolve, por nome; um número é o status do erro.
 */
async function noAssistente(page: Page, leituras: Record<string, unknown>) {
  await comSessao(page)
  await page.route(`${API}/organizations/*`, (r) => r.fulfill({ json: { ...sessaoServidor.organization, version: 1 } }))
  const secretaria = (id: string, name: string) => ({
    id,
    name,
    organizationId: sessaoServidor.organization.id,
    acronym: null,
    active: true,
    version: 0,
  })
  await page.route(`${API}/organizations/*/departments`, (r) =>
    r.fulfill({
      json: [secretaria(ADMINISTRACAO, "Secretaria de Administração"), secretaria(SAUDE, "Secretaria Municipal de Saúde")],
    }),
  )
  const lidos: string[] = []
  await page.route(`${API}/external-readings`, async (r) => {
    const nome = nomeDoArquivo(r.request().postDataBuffer()?.toString("latin1") ?? "")
    lidos.push(nome)
    const resposta = leituras[nome] ?? vazio(nome)
    if (typeof resposta === "number") {
      await r.fulfill({ status: resposta, json: { detail: "O servidor não conseguiu ler o arquivo." } })
      return
    }
    await r.fulfill({ json: resposta })
  })
  const gravados: string[] = []
  await page.route(`${API}/procurement-processes**`, async (r) => {
    if (r.request().method() === "POST") {
      gravados.push(r.request().url())
      await r.fulfill({ status: 201, json: r.request().url().endsWith("/procurement-processes") ? incorporado : {} })
      return
    }
    await r.fulfill({ json: { content: [], totalElements: 0, number: 0, totalPages: 1 } })
  })
  return { lidos, gravados }
}

async function nosDocumentos(page: Page, modalidade: RegExp) {
  await page.goto(rota("/processos/incorporar"))
  await page.getByRole("button", { name: modalidade }).click()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Documentos do Processo" })).toBeVisible()
}

const linha = (page: Page, rotulo: string) => page.getByRole("listitem", { name: rotulo, exact: true })

test("só com o TR na inexigibilidade: os dados vêm lidos, com origem e trecho, e nada é gravado antes de criar", async ({
  page,
}) => {
  const { lidos, gravados } = await noAssistente(page, { "tr.pdf": trLido })
  await nosDocumentos(page, /Inexigibilidade/)

  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("tr.pdf"))
  const tr = linha(page, "TR, versão 1 de 1: tr.pdf")
  // A data lida vai para a linha sem data; a modalidade citada é a vigente, então não há aviso.
  await expect(tr.getByText("De 23/03/2025")).toBeVisible()
  await tr.getByRole("button", { name: /Informar Data, Autor e Nº/ }).click()
  await expect(tr.getByLabel("Data do Documento")).toHaveValue("23/03/2025")
  await expect(tr.getByText(/O texto cita/)).toHaveCount(0)
  await expect(tr.getByText(/Parece/)).toHaveCount(0)
  expect(lidos).toEqual(["tr.pdf"])

  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Dados do Processo" })).toBeVisible()
  await expect(page.getByText("Os campos marcados com Confira vieram da leitura dos documentos.", { exact: false })).toBeVisible()
  await expect(page.getByRole("button", { name: /Secretaria requisitante/ })).toContainText("Secretaria Municipal de Saúde")
  await expect(page.getByPlaceholder(/Modernização dos laboratórios/)).toHaveValue("Contratação de buffet para eventos da Saúde")
  await expect(page.getByRole("textbox", { name: /Número do Processo no Órgão/ })).toHaveValue("6178/2025")
  await expect(page.getByPlaceholder(/Aquisição de 150 microcomputadores/)).toHaveValue(
    "Contratação de empresa especializada em serviços de buffet.",
  )
  await expect(
    page.getByRole("radiogroup", { name: "Natureza do Objeto" }).getByRole("radio", {
      name: "Serviços sem dedicação exclusiva de mão de obra",
    }),
  ).toHaveAttribute("aria-checked", "true")
  await expect(page.getByRole("textbox", { name: /Valor de Referência Estimado/ })).toHaveValue("119.803,78")
  await expect(page.getByPlaceholder("Ex: Art. 75, II, Lei 14.133/21")).toHaveValue("Art. 74, I, Lei 14.133/21")

  // Cada valor lido diz de onde veio, com o trecho, para conferir.
  const secretaria = page.getByLabel("Lido para Secretaria Requisitante")
  await expect(secretaria).toContainText("Confira")
  await expect(secretaria).toContainText("Lido do TR, p. 1")
  await expect(secretaria).toContainText("Requerente: SEMUS")
  await expect(page.getByLabel("Lido para Valor de Referência Estimado")).toContainText("Lido do TR, p. 2")

  // A data de abertura no órgão fica com a pessoa.
  await expect(page.getByText("Falta preencher: Data de Abertura no Órgão.")).toBeVisible()
  await page.getByLabel(/Data de Abertura no Órgão/).fill("2025-03-10")

  // A secretaria lida pode estar errada: a pessoa troca, e a leitura não volta a escrever.
  await page.getByRole("button", { name: /Secretaria requisitante/ }).click()
  await page.getByRole("option", { name: "Secretaria de Administração" }).click()
  await expect(secretaria).toContainText("Lido: Secretaria Municipal de Saúde")
  await expect(secretaria.getByRole("button", { name: "Usar" })).toBeVisible()

  // Nada foi gravado até aqui: a leitura não cria nem guarda.
  expect(gravados).toEqual([])
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Revisão" })).toBeVisible()
  expect(gravados).toEqual([])
})

test("modalidade diferente, arquivo no lugar errado, divergência e nunca escrever por cima", async ({ page }) => {
  const etpLido = {
    ...vazio("etp.pdf"),
    recognizedType: "ETP",
    description: achado("Buffet para os eventos", 1, "OBJETO: Buffet para os eventos"),
    processNumber: achado("6178/2025", 1, "Processo nº 6178/2025"),
  }
  const trNovo = {
    ...trLido,
    fileName: "tr-v2.pdf",
    citedModality: achado("ELECTRONIC_AUCTION", 1, "pregão eletrônico"),
    description: achado("Buffet, retificado", 1, "OBJETO: Buffet, retificado"),
    processNumber: achado("6178/2025-A", 1, "Processo nº 6178/2025-A"),
    documentDate: undefined,
  }
  await noAssistente(page, {
    "etp-antigo.pdf": { ...trLido, citedModality: achado("ELECTRONIC_AUCTION", 1, "pregão eletrônico") },
    "etp.pdf": etpLido,
    "tr-v2.pdf": trNovo,
  })
  await nosDocumentos(page, /Concorrência/)

  // O TR com nome de ETP: aviso com o botão de mover, e a modalidade citada que difere.
  await page.getByLabel("Arquivos do processo").setInputFiles([PDF("etp-antigo.pdf"), PDF("etp.pdf")])
  const noEtp = linha(page, "ETP, versão 1 de 2: etp-antigo.pdf")
  await expect(noEtp.getByText("Parece um TR.")).toBeVisible()
  await expect(
    noEtp.getByText("O texto cita Pregão Eletrônico, e a modalidade vigente é Concorrência.", { exact: false }),
  ).toBeVisible()
  await noEtp.getByRole("button", { name: "Mover para TR" }).click()
  const noTr = linha(page, "TR, versão 1 de 1: etp-antigo.pdf")
  await expect(noTr).toBeVisible()
  await expect(noTr.getByText("Parece um TR.")).toHaveCount(0)
  // O aviso da modalidade não trava o passo.
  await expect(noTr.getByText(/O texto cita Pregão Eletrônico/)).toBeVisible()
  await expect(linha(page, "ETP, versão 1 de 1: etp.pdf")).toBeVisible()

  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByRole("heading", { name: "Dados do Processo" })).toBeVisible()
  // Vale o TR; o valor do ETP fica embaixo, com a origem, para usar no lugar.
  const descricao = page.getByPlaceholder(/Modernização dos laboratórios/)
  await expect(descricao).toHaveValue("Contratação de buffet para eventos da Saúde")
  const lidoNaDescricao = page.getByLabel("Lido para Descrição do Processo")
  await expect(lidoNaDescricao).toContainText("Lido do TR, p. 1")
  await expect(lidoNaDescricao).toContainText("Lido: Buffet para os eventos")
  await expect(lidoNaDescricao).toContainText("Lido do ETP, p. 1")
  await lidoNaDescricao.getByRole("button", { name: "Usar Este" }).click()
  await expect(descricao).toHaveValue("Buffet para os eventos")

  // A pessoa digita a descrição: a leitura não escreve por cima, nem quando chega uma retificação do TR.
  await descricao.fill("Minha descrição do processo")
  await expect(lidoNaDescricao).toContainText("Lido: Contratação de buffet para eventos da Saúde")
  await page.getByRole("button", { name: /Voltar/ }).click()
  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("tr-v2.pdf"))
  await expect(linha(page, "TR, versão 2 de 2: tr-v2.pdf").getByText(/O texto cita Pregão Eletrônico/)).toBeVisible()
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(descricao).toHaveValue("Minha descrição do processo")
  await expect(lidoNaDescricao).toContainText("Lido: Buffet, retificado")
  await expect(lidoNaDescricao).toContainText("Lido do TR vigente, p. 1")
  // O número, escrito pela leitura, acompanha a versão vigente.
  await expect(page.getByRole("textbox", { name: /Número do Processo no Órgão/ })).toHaveValue("6178/2025-A")
  await expect(page.getByLabel("Lido para Número do Processo no Órgão")).toContainText("Lido do TR vigente, p. 1")
})

test("sem texto, falha com nova tentativa, DOCX sem página e a peça com espécie e data do texto", async ({ page }) => {
  let falhas = 0
  await noAssistente(page, {
    "digitalizado.pdf": { ...vazio("digitalizado.pdf"), pageCount: 2, textAvailable: false },
    "documento.pdf": {
      ...vazio("documento.pdf"),
      pieceKind: "OPINION",
      documentDate: achado("2025-04-02", 1, "Vitória, 2 de abril de 2025"),
    },
    "tr.docx": {
      ...vazio("tr.docx"),
      format: "DOCX",
      pageCount: undefined,
      recognizedType: "TR",
      description: achado("Aquisição de mobiliário escolar", undefined, "OBJETO: Aquisição de mobiliário escolar"),
    },
  })
  // O primeiro pedido do ETP falha; o segundo devolve a leitura.
  await page.route(`${API}/external-readings`, async (r) => {
    const nome = nomeDoArquivo(r.request().postDataBuffer()?.toString("latin1") ?? "")
    if (nome !== "etp.pdf") return r.fallback()
    falhas += 1
    if (falhas === 1) return r.fulfill({ status: 500, json: { detail: "Falha temporária." } })
    return r.fulfill({ json: { ...vazio("etp.pdf"), recognizedType: "ETP" } })
  })
  await nosDocumentos(page, /Pregão Eletrônico/)

  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("digitalizado.pdf"))
  // Nem o nome nem o título dizem o tipo: a pessoa escolhe, e só então o passo segue.
  await expect(page.getByRole("listitem", { name: "Sem tipo: digitalizado.pdf" })).toBeVisible()
  await expect(page.getByRole("button", { name: /Continuar/ })).toBeDisabled()
  await page.getByRole("button", { name: /^Tipo de digitalizado\.pdf/ }).click()
  await page.getByRole("option", { name: "Documento de Formalização de Demanda (DFD)" }).click()
  await expect(page.getByText(/Sem texto para ler, como num PDF digitalizado/)).toBeVisible()

  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("etp.pdf"))
  const etp = linha(page, "ETP, versão 1 de 1: etp.pdf")
  await expect(etp.getByText(/Não foi possível ler este arquivo/)).toBeVisible()
  await etp.getByRole("button", { name: "Ler de Novo" }).click()
  await expect(etp.getByText(/Não foi possível ler este arquivo/)).toHaveCount(0)
  expect(falhas).toBe(2)

  // A peça: o nome do arquivo não diz a espécie, o texto diz; a data vem do fecho.
  await page.getByLabel("Arquivos do processo").setInputFiles(PDF("documento.pdf"))
  const peca = page.getByRole("listitem", { name: "Peça: documento.pdf" })
  await expect(peca.getByRole("button", { name: /Espécie/ })).toContainText("Parecer")
  await peca.getByRole("button", { name: /Informar Data e Nº/ }).click()
  await expect(peca.getByLabel("Data da Peça")).toHaveValue("02/04/2025")

  await page.getByLabel("Arquivos do processo").setInputFiles(DOCX("tr.docx"))
  await page.getByRole("button", { name: /Continuar/ }).click()
  await expect(page.getByPlaceholder(/Modernização dos laboratórios/)).toHaveValue("Aquisição de mobiliário escolar")
  // No DOCX não há página: a origem diz só o documento.
  await expect(page.getByLabel("Lido para Descrição do Processo")).toContainText("Lido do TR")
  await expect(page.getByLabel("Lido para Descrição do Processo")).not.toContainText("p.")
})
