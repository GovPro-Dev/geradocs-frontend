import type { CompradorDoOrgao, ItemDaOrigem, OrigemDaAlternativa } from "@/lib/api/atas-client"
import type {
  AdesaoDasAtas,
  AtasDaCompra,
  AtaVigente,
  CandidatoDePreco,
  EscopoDaBusca,
  LeituraDasAtas,
} from "@/lib/api/busca-de-precos-client"
import { documentoDoFornecedorValido } from "@/lib/dominio/coleta-de-preco"
import { formatContagemBR, formatData } from "@/lib/format"

/**
 * As Atas vigentes e as compras do próprio órgão (§182): o que a tela diz delas.
 *
 * <p>Quem lê o PNCP, confere a vigência e escreve os avisos é o servidor da API. A tela nunca diz que o órgão
 * pode aderir, e não afirma o que não conhece.
 */

const TODAS = { value: "", label: "Todas" } as const
const RECORTES: { value: EscopoDaBusca; label: string }[] = [
  { value: "REGISTRY", label: "Com Ata Vigente" },
  { value: "OWN", label: "Do Meu Órgão" },
]

/** O que o campo "Compras Pesquisadas" oferece. No ETP a busca é só de Atas e de compras do órgão. */
export function comprasPesquisadas(soAtasEProprias: boolean): { value: EscopoDaBusca | ""; label: string }[] {
  return soAtasEProprias ? RECORTES : [TODAS, ...RECORTES]
}

/**
 * A busca pelo texto que não achou nada.
 *
 * @param cnpjs quantos CNPJs do órgão estão informados; indefinido quando não se sabe. Sem eles o servidor da API
 *   não procura nas compras do órgão, e a tela não afirma que elas não existem.
 */
export function vazioDaBusca(escopo: EscopoDaBusca | undefined, cnpjs?: number): string {
  if (escopo === "REGISTRY") return "Nenhuma Ata vigente com estas palavras. Troque as palavras ou a UF."
  if (escopo === "OWN") {
    if (cnpjs === undefined) return "Não deu para confirmar os CNPJs do órgão. Recarregue a página e busque de novo."
    if (cnpjs === 0) return fraseDosCnpjs(0)
    return "Nenhuma compra do órgão com estas palavras neste período. Troque as palavras ou o período. Tem o contrato? Registre o preço e anexe."
  }
  return "Nenhum preço com estas palavras e estes filtros. Troque as palavras, o período ou a UF."
}

/** O PNCP consultado na hora não respondeu tudo (§210): a tela não diz que não há preço, e mostra o caminho. */
export function semRespostaDoPncp(achados: number): string {
  return achados === 0
    ? "Os preços não vieram agora. Busque de novo em alguns minutos, tente pelo código do catálogo ou registre o preço."
    : "Pode haver mais preços no PNCP. Busque de novo em alguns minutos."
}

/** Como trazer menos preços, pelos campos que o recorte mostra. */
export function comoRestringir(escopo: EscopoDaBusca | undefined): string {
  if (escopo === "REGISTRY") return "restrinja por UF ou esfera"
  return escopo === "OWN" ? "use mais palavras ou um período menor" : "restrinja por UF, esfera ou período"
}

/** Até onde o servidor leu as Atas do PNCP. */
export function alcanceDasAtas(lidas: LeituraDasAtas | undefined): string {
  return lidas
    ? `Atas lidas do PNCP de ${formatData(lidas.de)} a ${formatData(lidas.ate)}.`
    : "As Atas do PNCP ainda estão sendo lidas. Pode faltar alguma."
}

const ROTULO_DA_ADESAO: Readonly<Record<AdesaoDasAtas, string>> = {
  ACCEPTED: "Aceita adesão",
  REFUSED: "Não aceita adesão",
  NOT_INFORMED: "Adesão não informada",
  MIXED: "Adesão varia por Ata",
}

type CompraComAta = Pick<CandidatoDePreco, "doOrgao" | "atas">

/**
 * As etiquetas da compra. Com várias Atas a data é a da que vence primeiro: até ela, todas valem, e o PNCP não
 * diz em qual delas está o item. Usar a Ata do próprio órgão não é adesão.
 */
export function etiquetasDasAtas({ doOrgao, atas }: CompraComAta): string[] {
  const etiquetas = doOrgao ? ["Do seu órgão"] : []
  if (!atas) return etiquetas
  const fim = formatData(atas.primeiroFim)
  etiquetas.push(atas.total === 1 ? `Ata vigente até ${fim}` : `${atas.total} Atas vigentes, até ${fim}`)
  if (!doOrgao && atas.adesao) etiquetas.push(ROTULO_DA_ADESAO[atas.adesao])
  return etiquetas
}

/** O servidor da API só aceita como alternativa a compra com Ata vigente ou do próprio órgão. */
export function podeVirarAlternativa({ doOrgao, atas }: CompraComAta): boolean {
  return doOrgao === true || atas !== undefined
}

/** Se o preço já é alternativa para o item, e se ainda falta dizer em qual Ata ele está. */
export function situacaoDaAlternativa(
  origens: readonly OrigemDaAlternativa[],
  candidato: Pick<CandidatoDePreco, "registro" | "atas">,
  itemId: string,
): { jaE: boolean; faltaAAta: boolean } {
  for (const origem of origens) {
    const item = origem.itens.find((um) => um.itemId === itemId && um.registro === candidato.registro)
    if (item) {
      const usaAta = candidato.atas !== undefined && origem.tipo !== "PREVIOUS_PURCHASE"
      return { jaE: true, faltaAAta: usaAta && item.ata === null }
    }
  }
  return { jaE: false, faltaAAta: false }
}

/** A resposta de "Qual Ata?" que abre o campo do número. */
export const OUTRA_ATA = "OUTRA"

/** As respostas de "Qual Ata?". A lista traz até 10 Atas: as outras são informadas pelo número. */
export function opcoesDeAta({ total, lista }: Pick<AtasDaCompra, "total" | "lista">): { value: string; label: string }[] {
  return [
    { value: "", label: "Ainda não sei" },
    ...lista.map((ata) => ({ value: ata.controle, label: `Ata ${ata.rotulo}, até ${formatData(ata.ate)}` })),
    ...(total > lista.length ? [{ value: OUTRA_ATA, label: "Outra, pelo número" }] : []),
  ]
}

/**
 * A Ata que o servidor informa pelo número dela na compra, com a página para ele conferir. Nula enquanto o número
 * não serve. Se ela é mesmo desta compra, quem diz é o servidor da API.
 */
export function ataPeloNumero(
  compra: string | null,
  numero: string,
): Pick<AtaVigente, "controle" | "rotulo" | "link"> | null {
  const partes = /^(\d{14})-\d-(\d{6})\/(\d{4})$/.exec(compra ?? "")
  if (!partes || !/^\d{1,6}$/.test(numero) || Number(numero) === 0) return null
  const [, cnpj, sequencial, ano] = partes
  const rotulo = numero.padStart(6, "0")
  return {
    controle: `${compra}-${rotulo}`,
    rotulo,
    link: `https://pncp.gov.br/app/atas/${cnpj}/${ano}/${Number(sequencial)}/${Number(numero)}`,
  }
}

const ROTULO_DA_ALTERNATIVA: ReadonlyMap<string, string> = new Map([
  ["ADHESION", "Adesão a Ata"],
  ["OWN_REGISTRY", "Ata do Próprio Órgão"],
  ["PREVIOUS_PURCHASE", "Contratação Anterior"],
])

/** O que a alternativa é. O tipo que a tela não conhece aparece só como compra. */
export function rotuloDaAlternativa(tipo: string): string {
  return ROTULO_DA_ALTERNATIVA.get(tipo) ?? "Compra no PNCP"
}

/** Como a Ata está hoje. A situação que a tela não conhece é para conferir. */
export function situacaoDaAta(ata: Pick<NonNullable<ItemDaOrigem["ata"]>, "situacao" | "ate">): string {
  switch (ata.situacao) {
    case "IN_FORCE":
      return `vigente até ${formatData(ata.ate)}`
    case "EXPIRED":
      return `vencida em ${formatData(ata.ate)}`
    case "CANCELLED":
      return "cancelada"
    case "NOT_LISTED":
      return "não aparece mais no PNCP"
    default:
      return "vigência a conferir"
  }
}

/**
 * O que conferir na compra, com o item de que cada aviso fala quando ela atende mais de um.
 *
 * <p>O aviso diz o item do processo, e não o registro da compra. Com dois lotes para o mesmo item não dá para saber
 * de qual ele fala: o aviso sai sem nome, uma vez só. O limite de adesão fica na linha de cada registro: o aviso com
 * o mesmo número não se repete aqui.
 */
export function linhasDosAvisos({ itens, avisos }: Pick<OrigemDaAlternativa, "itens" | "avisos">): string[] {
  const linhas = avisos
    .filter(({ lembrete, codigo, itemId }) => {
      const naLinha = codigo === "LIMIT" && itens.some((um) => um.itemId === itemId && um.limite !== null)
      return !lembrete && !naLinha
    })
    .map(({ itemId, texto }) => {
      const [item, outro] = itens.filter((um) => um.itemId === itemId)
      return itens.length > 1 && item && !outro ? `${nomeDoItem(item.descricao)}: ${texto}` : texto
    })
  return [...new Set(linhas)]
}

/** Onde o nome do item é cortado: a compra traz a especificação inteira, que o link mostra. */
const MAXIMO_DO_NOME = 80

/** O nome do item da compra numa linha: sem o ponto final e sem a especificação que vem depois. */
export function nomeDoItem(descricao: string): string {
  const nome = descricao.trim().replace(/[\s.;:,]+$/, "")
  if (nome.length <= MAXIMO_DO_NOME) return nome
  return `${nome.slice(0, MAXIMO_DO_NOME).replace(/[\s.;:,]+\S*$/, "")}...`
}

/** O que a busca nas compras do órgão usa, ou o que falta para ela. */
export function fraseDosCnpjs(quantos: number): string {
  if (quantos === 0) return "Informe os CNPJs do órgão para ver as compras dele."
  return `A busca é nas compras de ${quantos} ${quantos === 1 ? "CNPJ" : "CNPJs"} do órgão.`
}

/** Só os números do CNPJ, como o servidor da API os guarda. */
export const soNumeros = (texto: string) => texto.replace(/\D/g, "")

/** O que falta para o CNPJ digitado entrar na lista. Nulo quando nada falta. */
export function faltaNoCnpj(digitado: string, naLista: readonly string[]): string | null {
  const cnpj = soNumeros(digitado)
  if (cnpj.length !== 14) return "Informe os 14 números do CNPJ."
  if (!documentoDoFornecedorValido(cnpj)) return "CNPJ inválido: confira os 14 números."
  return naLista.includes(cnpj) ? "Este CNPJ já está na lista." : null
}

/** O nome e as compras de um CNPJ, como o índice do PNCP os conhece. */
export function linhaDoComprador({ nome, compras }: CompradorDoOrgao): string {
  if (!nome) return "Sem compra lida no PNCP"
  return `${nome} · ${formatContagemBR(compras)} ${compras === 1 ? "compra" : "compras"}`
}
