import type {
  CanalDoEnvio,
  DadosDoPedido,
  MotivoDaEscolha,
  PedidoDeCotacao,
  SituacaoDoPedido,
} from "@/lib/api/pesquisa-direta-client"
import { problemaNaDataDigitada, somarDias } from "@/lib/calendario"
import { documentoDoFornecedorValido, PRECO_UNITARIO_MAXIMO } from "@/lib/dominio/coleta-de-preco"
import { formatContagemBR, formatData, parseValorBR } from "@/lib/format"

/**
 * O que a tela diz e confere da pesquisa direta com fornecedores (§174; ADR-159 do back-end).
 *
 * <p>As regras são do servidor da API. Aqui só há frase e a conferência que evita a ida e volta: cada motivo
 * aparece ao lado do botão, na ordem dos campos.
 */

export const MOTIVOS_DA_ESCOLHA: readonly { valor: MotivoDaEscolha; rotulo: string }[] = [
  { valor: "ACTIVE_IN_FIELD", rotulo: "Atua no ramo do objeto" },
  { valor: "PRIOR_SUPPLIER", rotulo: "Já forneceu à Administração Pública" },
  { valor: "SERVES_CITY", rotulo: "Atende o município" },
  { valor: "REGISTERED", rotulo: "Tem cadastro no órgão" },
]

export const CANAIS_DO_ENVIO: { value: CanalDoEnvio; label: string }[] = [
  { value: "EMAIL", label: "E-mail do órgão" },
  { value: "PROTOCOL", label: "Protocolo do órgão" },
  { value: "IN_PERSON", label: "Entrega em mãos" },
  { value: "OTHER", label: "Outro meio" },
]

const ETIQUETAS: Record<SituacaoDoPedido, { rotulo: string; tom: "info" | "warning" | "success" | "neutral" }> = {
  NOT_SENT: { rotulo: "Não Enviado", tom: "warning" },
  WAITING: { rotulo: "Aguardando Resposta", tom: "info" },
  ANSWERED: { rotulo: "Respondeu", tom: "success" },
  NO_ANSWER: { rotulo: "Não Respondeu", tom: "neutral" },
  DECLINED: { rotulo: "Declinou", tom: "neutral" },
}

export const etiquetaDoPedido = (pedido: PedidoDeCotacao) => ETIQUETAS[pedido.situacao]

/** O prazo passou e o pedido segue sem desfecho: a tela avisa, e não trava nada. */
export const prazoVencido = (pedido: PedidoDeCotacao, hoje: string) =>
  pedido.situacao === "WAITING" && pedido.prazoDeResposta < hoje

/** Quantos itens cabem num pedido, o mesmo limite do servidor. */
export const MAXIMO_DE_ITENS = 200

/** Dias corridos que o pedido novo sugere para a resposta. O servidor do órgão troca à vontade. */
const DIAS_PARA_RESPONDER = 7

export type CampoDaCondicao = "localDeEntrega" | "prazoDeEntrega" | "pagamento" | "garantia"

/** Uma condição da compra que um documento do processo já diz (§180). */
export interface CondicaoDaCompra {
  campo: CampoDaCondicao
  texto: string
  /** De onde veio, pronto para a tela: `Do TR, "Requisitos da Contratação". Confira.` */
  origem: string
}

/**
 * O pedido novo. As condições são as do último pedido: a mesma compra pede as mesmas a todos, para as propostas
 * serem comparáveis. No primeiro, são as que os documentos do processo já dizem (§180). O fornecedor e o motivo da
 * escolha são de cada um.
 */
export function pedidoNovo(
  pedidos: PedidoDeCotacao[],
  hoje: string,
  condicoes: CondicaoDaCompra[] = [],
): DadosDoPedido {
  const ultimo = pedidos.at(-1)
  const dita = (campo: CampoDaCondicao) => condicoes.find((condicao) => condicao.campo === campo)?.texto ?? ""
  return {
    fornecedor: "",
    documento: "",
    email: "",
    telefone: "",
    motivos: [],
    motivoLivre: "",
    prazoDeResposta:
      ultimo && ultimo.prazoDeResposta > hoje ? ultimo.prazoDeResposta : somarDias(hoje, DIAS_PARA_RESPONDER),
    itens: ultimo?.itens.map((item) => item.itemId) ?? [],
    localDeEntrega: ultimo?.localDeEntrega ?? dita("localDeEntrega"),
    prazoDeEntrega: ultimo?.prazoDeEntrega ?? dita("prazoDeEntrega"),
    pagamento: ultimo?.pagamento ?? dita("pagamento"),
    garantia: ultimo?.garantia ?? dita("garantia"),
    outrasCondicoes: ultimo?.outrasCondicoes ?? "",
    responderPara: ultimo?.responderPara ?? "",
  }
}

/** O pedido gravado, como o formulário de correção o abre. */
export function dadosDoPedido(pedido: PedidoDeCotacao): DadosDoPedido {
  return {
    fornecedor: pedido.fornecedor,
    documento: pedido.documento,
    email: pedido.email,
    telefone: pedido.telefone,
    motivos: pedido.motivos,
    motivoLivre: pedido.motivoLivre,
    prazoDeResposta: pedido.prazoDeResposta,
    itens: pedido.itens.map((item) => item.itemId),
    localDeEntrega: pedido.localDeEntrega,
    prazoDeEntrega: pedido.prazoDeEntrega,
    pagamento: pedido.pagamento,
    garantia: pedido.garantia,
    outrasCondicoes: pedido.outrasCondicoes,
    responderPara: pedido.responderPara,
  }
}

const vazio = (texto: string) => texto.trim() === ""
const DOCUMENTO_INVALIDO = "O CNPJ ou CPF do fornecedor é inválido. Confira os dígitos."

/** O primeiro texto que passa do limite do servidor, dito pelo nome do campo. */
function passouDoLimite(campos: [string, string, number][]): string | null {
  const longo = campos.find(([, texto, limite]) => texto.trim().length > limite)
  return longo ? `${longo[0]}: use até ${formatContagemBR(longo[2])} caracteres.` : null
}

/** O que falta no pedido, ou `null` quando ele pode ser gerado. */
export function problemaDoPedido(dados: DadosDoPedido, hoje: string): string | null {
  if (vazio(dados.fornecedor)) return "Informe o nome do fornecedor."
  if (!vazio(dados.documento) && !documentoDoFornecedorValido(dados.documento)) return DOCUMENTO_INVALIDO
  if (!vazio(dados.email) && !dados.email.includes("@")) return "O e-mail do fornecedor é inválido."
  if (dados.motivos.length === 0 && vazio(dados.motivoLivre)) return "Diga por que este fornecedor foi escolhido."
  if (dados.itens.length === 0) return "Marque pelo menos um item."
  if (dados.itens.length > MAXIMO_DE_ITENS) return `Marque até ${MAXIMO_DE_ITENS} itens por pedido.`
  if (dados.prazoDeResposta === "") return "Informe o prazo de resposta."
  const data = problemaNaDataDigitada(dados.prazoDeResposta)
  if (data) return data
  if (dados.prazoDeResposta < hoje) return "O prazo de resposta já passou."
  if (vazio(dados.responderPara)) return "Informe por onde o fornecedor responde."
  if (vazio(dados.localDeEntrega)) return "Informe o local de entrega ou de execução."
  if (vazio(dados.prazoDeEntrega)) return "Informe o prazo de entrega ou de execução."
  if (vazio(dados.pagamento)) return "Informe a forma e o prazo de pagamento."
  return passouDoLimite([
    ["Fornecedor", dados.fornecedor, 255],
    ["E-mail", dados.email, 255],
    ["Telefone", dados.telefone, 40],
    ["Motivo da escolha", dados.motivoLivre, 1000],
    ["Por onde responder", dados.responderPara, 500],
    ["Local de entrega", dados.localDeEntrega, 500],
    ["Prazo de entrega", dados.prazoDeEntrega, 500],
    ["Pagamento", dados.pagamento, 500],
    ["Garantia", dados.garantia, 500],
    ["Outras condições", dados.outrasCondicoes, 1000],
  ])
}

/** A data de um registro: obrigatória, existente e entre o começo e hoje. */
export function problemaDaData(data: string, desde: string, hoje: string): string | null {
  if (data === "") return "Informe a data."
  return (
    problemaNaDataDigitada(data)
    ?? (data < desde || data > hoje ? `A data fica entre ${formatData(desde)} e hoje.` : null)
  )
}

/** O que o formulário da proposta guarda enquanto se digita. O preço vazio é o item que não foi cotado. */
export interface FormularioDaProposta {
  emitidaEm: string
  assina: string
  documento: string
  validaAte: string
  precos: Record<string, string>
  observacao: string
}

export const propostaNova = (pedido: PedidoDeCotacao): FormularioDaProposta => ({
  emitidaEm: "",
  assina: "",
  documento: pedido.documento,
  validaAte: "",
  precos: {},
  observacao: "",
})

/** Os preços informados, na ordem dos itens do pedido. */
export const precosDaProposta = (pedido: PedidoDeCotacao, proposta: FormularioDaProposta) =>
  pedido.itens
    .map((item) => ({ itemId: item.itemId, valor: parseValorBR(proposta.precos[item.itemId] ?? "") }))
    .filter((preco) => preco.valor > 0)

/** O que falta na proposta, ou `null` quando ela pode ser registrada. */
export function problemaDaProposta(
  pedido: PedidoDeCotacao,
  proposta: FormularioDaProposta,
  temArquivo: boolean,
  hoje: string,
): string | null {
  const precos = precosDaProposta(pedido, proposta)
  if (precos.length === 0) return "Informe o preço de pelo menos um item."
  if (precos.some((preco) => preco.valor > PRECO_UNITARIO_MAXIMO)) {
    return "O preço passa de R$ 999.999.999,99. Confira as casas decimais."
  }
  const data = problemaDaData(proposta.emitidaEm, pedido.envio?.em ?? pedido.emitidoEm, hoje)
  if (data) return data
  if (vazio(proposta.assina)) return "Informe quem assina a proposta."
  if (vazio(proposta.documento)) return "Informe o CNPJ ou CPF que consta da proposta."
  if (!documentoDoFornecedorValido(proposta.documento)) return DOCUMENTO_INVALIDO
  const validade = problemaNaDataDigitada(proposta.validaAte)
  if (validade) return validade
  if (proposta.validaAte !== "" && proposta.validaAte < proposta.emitidaEm) {
    return "A validade da proposta é anterior à data dela."
  }
  if (!temArquivo) return "Anexe o arquivo da proposta."
  return passouDoLimite([
    ["Quem assina", proposta.assina, 255],
    ["Observação", proposta.observacao, 1000],
  ])
}

/** O andamento do pedido numa linha: o envio, o prazo e o desfecho. */
export function andamentoDoPedido(pedido: PedidoDeCotacao): string {
  const prazo = `resposta até ${formatData(pedido.prazoDeResposta)}`
  if (!pedido.envio) return `Gerado em ${formatData(pedido.emitidoEm)}, ${prazo}.`
  const enviado = `Enviado em ${formatData(pedido.envio.em)} por ${pedido.envio.canal}, ${prazo}.`
  if (!pedido.desfecho) return enviado
  const em = formatData(pedido.desfecho.em)
  switch (pedido.situacao) {
    case "ANSWERED":
      return `${enviado} Proposta de ${em}.`
    case "DECLINED":
      return `${enviado} Declinou em ${em}.`
    default:
      return `${enviado} Sem resposta até ${em}.`
  }
}

/** O CNPJ que o PNCP entrega só com os caracteres, como se escreve. */
export const cnpjFormatado = (documento: string) =>
  documento.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\w{2})$/, "$1.$2.$3/$4-$5")

/** Os pedidos enviados, para o texto das fontes consultadas. O pedido só gerado não consultou ninguém. */
export function linhasDaPesquisaDireta(pedidos: PedidoDeCotacao[]): string[] {
  const enviados = pedidos.filter((pedido) => pedido.envio !== null)
  if (enviados.length === 0) return []
  const semProposta = enviados.filter((pedido) => pedido.situacao !== "ANSWERED").map((pedido) => pedido.fornecedor)
  return [
    "Na pesquisa direta com fornecedores (Art. 23, § 1º, IV), foram enviados os seguintes pedidos de cotação:\n"
      + enviados
        .map(
          (pedido) =>
            `- Pedido nº ${pedido.numero}, ${pedido.fornecedor}. ${andamentoDoPedido(pedido)}`
            + ` Motivo da escolha: ${pedido.escolha}`,
        )
        .join("\n"),
    ...(semProposta.length > 0 ? [`Consultados que não enviaram proposta: ${semProposta.join("; ")}.`] : []),
  ]
}
