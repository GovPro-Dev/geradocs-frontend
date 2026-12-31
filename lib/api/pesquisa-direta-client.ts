import "client-only";
import { baixarProtegido, requisicaoProtegida } from "@/lib/api/auth-client";
import type { Proximidade } from "@/lib/api/busca-de-precos-client";
import type { components } from "@/lib/api/gerado/v1";

/**
 * A pesquisa direta com fornecedores (§174; ADR-159 do back-end).
 *
 * <p>O servidor da API gera o ofício de cada pedido de cotação e guarda o envio e o desfecho que o servidor do
 * órgão registra. Nenhuma mensagem sai da plataforma: quem envia é o órgão, pelo e-mail ou protocolo dele.
 */

type PedidoApi = components["schemas"]["SupplierRequestResponse"];
type SugestoesApi = components["schemas"]["SupplierSuggestionsResponse"];

export type MotivoDaEscolha = "ACTIVE_IN_FIELD" | "PRIOR_SUPPLIER" | "SERVES_CITY" | "REGISTERED";
export type SituacaoDoPedido = "NOT_SENT" | "WAITING" | "ANSWERED" | "NO_ANSWER" | "DECLINED";
export type CanalDoEnvio = "EMAIL" | "PROTOCOL" | "IN_PERSON" | "OTHER";
export type FormatoDoOficio = "PDF" | "DOCX";

export interface ItemDoPedido {
  itemId: string;
  descricao: string;
  unidade: string | null;
  quantidade: number;
}

/** O que o servidor do órgão preenche no pedido. */
export interface DadosDoPedido {
  fornecedor: string;
  documento: string;
  email: string;
  telefone: string;
  motivos: MotivoDaEscolha[];
  motivoLivre: string;
  /** AAAA-MM-DD. */
  prazoDeResposta: string;
  itens: string[];
  localDeEntrega: string;
  prazoDeEntrega: string;
  pagamento: string;
  garantia: string;
  outrasCondicoes: string;
  responderPara: string;
}

export interface PedidoDeCotacao extends Omit<DadosDoPedido, "itens"> {
  id: string;
  numero: number;
  situacao: SituacaoDoPedido;
  /** O motivo da escolha por extenso, como sai no relatório. */
  escolha: string;
  itens: ItemDoPedido[];
  assina: string;
  emitidoEm: string;
  envio: { em: string; canal: string; observacao: string | null } | null;
  desfecho: { em: string; observacao: string | null; assina: string | null } | null;
  /** As coletas que nasceram da proposta e ainda estão na pesquisa. */
  coletas: string[];
}

export interface FornecedorSugerido {
  nome: string;
  documento: string;
  vitorias: number;
  ultimaVitoria: string;
  orgao: string;
  /** "Vitória/ES", quando a compra diz o município. */
  local: string | null;
  proximidade: Proximidade | null;
  /** Já recebeu pedido de cotação neste processo. */
  jaPedido: boolean;
  /** Já há preço dele nesta pesquisa (§199). */
  jaDeuPreco: boolean;
}

export interface SugestoesDeFornecedores {
  fornecedores: FornecedorSugerido[];
  /** O índice do PNCP ainda não foi carregado neste ambiente. */
  indiceVazio: boolean;
  /** O PNCP ainda está respondendo: a mesma pergunta, daqui a pouco, traz o resto (§210). */
  pendente: boolean;
  perto: string | null;
}

export interface PropostaDoFornecedor {
  /** AAAA-MM-DD. */
  emitidaEm: string;
  assina: string;
  documento: string;
  validaAte: string;
  precos: { itemId: string; valor: number }[];
  observacao: string;
  arquivo: File;
}

const MOTIVOS: readonly MotivoDaEscolha[] = ["ACTIVE_IN_FIELD", "PRIOR_SUPPLIER", "SERVES_CITY", "REGISTERED"];
const PROXIMIDADES: readonly string[] = ["CITY", "STATE", "REGION", "COUNTRY"];

function pedidoDaApi(pedido: PedidoApi): PedidoDeCotacao {
  return {
    id: pedido.id,
    numero: pedido.number,
    situacao: pedido.status as SituacaoDoPedido,
    fornecedor: pedido.supplierName,
    documento: pedido.supplierDocument ?? "",
    email: pedido.supplierEmail ?? "",
    telefone: pedido.supplierPhone ?? "",
    motivos: MOTIVOS.filter((motivo) => pedido.reasons.includes(motivo)),
    motivoLivre: pedido.choiceNote ?? "",
    escolha: pedido.choiceText,
    prazoDeResposta: pedido.responseDeadline,
    itens: pedido.items.map((item) => ({
      itemId: item.itemId,
      descricao: item.description,
      unidade: item.unit ?? null,
      quantidade: item.quantity,
    })),
    localDeEntrega: pedido.deliveryPlace,
    prazoDeEntrega: pedido.deliveryDeadline,
    pagamento: pedido.payment,
    garantia: pedido.warranty ?? "",
    outrasCondicoes: pedido.otherConditions ?? "",
    responderPara: pedido.replyTo,
    assina: pedido.signerName,
    emitidoEm: pedido.issuedOn,
    envio: pedido.sending
      ? { em: pedido.sending.sentOn, canal: pedido.sending.channelLabel, observacao: pedido.sending.note ?? null }
      : null,
    desfecho: pedido.outcome
      ? {
          em: pedido.outcome.on,
          observacao: pedido.outcome.note ?? null,
          assina: pedido.outcome.proposalSigner ?? null,
        }
      : null,
    coletas: pedido.quoteIds,
  };
}

const semVazio = (texto: string) => texto.trim() || null;

const pedidoParaApi = (dados: DadosDoPedido) =>
  JSON.stringify({
    supplierName: dados.fornecedor.trim(),
    supplierDocument: semVazio(dados.documento),
    supplierEmail: semVazio(dados.email),
    supplierPhone: semVazio(dados.telefone),
    reasons: dados.motivos,
    choiceNote: semVazio(dados.motivoLivre),
    responseDeadline: dados.prazoDeResposta,
    itemIds: dados.itens,
    deliveryPlace: dados.localDeEntrega.trim(),
    deliveryDeadline: dados.prazoDeEntrega.trim(),
    payment: dados.pagamento.trim(),
    warranty: semVazio(dados.garantia),
    otherConditions: semVazio(dados.outrasCondicoes),
    replyTo: dados.responderPara.trim(),
  });

const rotaDaPesquisa = (processoId: string) =>
  `/procurement-processes/${encodeURIComponent(processoId)}/price-research`;
const rotaDosPedidos = (processoId: string) => `${rotaDaPesquisa(processoId)}/supplier-requests`;
const rotaDoPedido = (processoId: string, pedidoId: string) =>
  `${rotaDosPedidos(processoId)}/${encodeURIComponent(pedidoId)}`;

const gravar = async (rota: string, method: "POST" | "PUT" | "DELETE", body?: string | FormData) =>
  pedidoDaApi(await requisicaoProtegida<PedidoApi>(rota, { method, ...(body === undefined ? {} : { body }) }));

/** Os pedidos de cotação do processo, na ordem do número. */
export async function listarPedidosDeCotacao(processoId: string): Promise<PedidoDeCotacao[]> {
  return (await requisicaoProtegida<PedidoApi[]>(rotaDosPedidos(processoId))).map(pedidoDaApi);
}

/** Gera o pedido e o ofício dele, em PDF e DOCX. */
const gerarPedidoDeCotacao = (processoId: string, dados: DadosDoPedido) =>
  gravar(rotaDosPedidos(processoId), "POST", pedidoParaApi(dados));

/** Corrige o pedido ainda não enviado: o ofício sai de novo, com o mesmo número. */
const corrigirPedidoDeCotacao = (processoId: string, pedidoId: string, dados: DadosDoPedido) =>
  gravar(rotaDoPedido(processoId, pedidoId), "PUT", pedidoParaApi(dados));

async function excluirPedidoDeCotacao(processoId: string, pedidoId: string): Promise<void> {
  await requisicaoProtegida<unknown>(rotaDoPedido(processoId, pedidoId), { method: "DELETE" });
}

/** Os bytes do ofício. O download vai à trilha do processo. */
export const baixarOficioDoPedido = (processoId: string, pedidoId: string, formato: FormatoDoOficio) =>
  baixarProtegido(`${rotaDoPedido(processoId, pedidoId)}/letter?format=${formato}`);

/** Registra o envio que o servidor do órgão fez. Nada é enviado daqui. */
const registrarEnvioDoPedido = (
  processoId: string,
  pedidoId: string,
  envio: { em: string; canal: CanalDoEnvio; observacao: string },
) =>
  gravar(
    `${rotaDoPedido(processoId, pedidoId)}/sending`,
    "PUT",
    JSON.stringify({ sentOn: envio.em, channel: envio.canal, note: semVazio(envio.observacao) }),
  );

const desfazerEnvioDoPedido = (processoId: string, pedidoId: string) =>
  gravar(`${rotaDoPedido(processoId, pedidoId)}/sending`, "DELETE");

/** Registra que o fornecedor não respondeu, ou que declinou. O servidor do órgão decide quando. */
const registrarSemResposta = (
  processoId: string,
  pedidoId: string,
  desfecho: { tipo: "NO_ANSWER" | "DECLINED"; em: string; observacao: string },
) =>
  gravar(
    `${rotaDoPedido(processoId, pedidoId)}/no-response`,
    "PUT",
    JSON.stringify({ kind: desfecho.tipo, on: desfecho.em, note: semVazio(desfecho.observacao) }),
  );

const desfazerDesfechoDoPedido = (processoId: string, pedidoId: string) =>
  gravar(`${rotaDoPedido(processoId, pedidoId)}/outcome`, "DELETE");

/**
 * Registra a proposta: cada preço vira um preço coletado do item, com o arquivo dela.
 *
 * <p>Os dados vão na parte `dados`, como JSON com o tipo declarado: sem o `Content-Type` da parte, o servidor
 * recusa a requisição inteira.
 */
function registrarPropostaDoFornecedor(processoId: string, pedidoId: string, proposta: PropostaDoFornecedor) {
  const corpo = new FormData();
  corpo.append("file", proposta.arquivo);
  corpo.append(
    "dados",
    new Blob(
      [
        JSON.stringify({
          proposalDate: proposta.emitidaEm,
          signer: proposta.assina.trim(),
          supplierDocument: proposta.documento.trim(),
          validUntil: semVazio(proposta.validaAte),
          prices: proposta.precos.map((preco) => ({ itemId: preco.itemId, unitPrice: preco.valor })),
          note: semVazio(proposta.observacao),
        }),
      ],
      { type: "application/json" },
    ),
  );
  return gravar(`${rotaDoPedido(processoId, pedidoId)}/response`, "POST", corpo);
}

/** Quem venceu compras parecidas com o item no PNCP. É só sugestão: quem escolhe é o servidor do órgão. */
export async function sugerirFornecedores(processoId: string, itemId: string): Promise<SugestoesDeFornecedores> {
  const sugestoes = await requisicaoProtegida<SugestoesApi>(
    `${rotaDaPesquisa(processoId)}/supplier-suggestions?itemId=${encodeURIComponent(itemId)}`,
  );
  return {
    indiceVazio: sugestoes.indexEmpty,
    pendente: sugestoes.pending === true,
    perto: sugestoes.nearCity ?? null,
    fornecedores: sugestoes.suppliers.map((fornecedor) => ({
      nome: fornecedor.name,
      documento: fornecedor.document,
      vitorias: fornecedor.wins,
      ultimaVitoria: fornecedor.lastWin,
      orgao: fornecedor.lastBuyer,
      local: fornecedor.lastCity
        ? [fornecedor.lastCity, fornecedor.lastUf].filter(Boolean).join("/")
        : (fornecedor.lastUf ?? null),
      // A proximidade que a tela não conhece fica sem marca: nada é presumido.
      proximidade: PROXIMIDADES.includes(String(fornecedor.proximity)) ? (fornecedor.proximity as Proximidade) : null,
      jaPedido: fornecedor.alreadyRequested,
      // O servidor da API anterior não manda a marca.
      jaDeuPreco: fornecedor.alreadyQuoted === true,
    })),
  };
}

/** O que a tela grava num pedido de cotação. */
export type GravacaoDoPedido =
  | { acao: "gerar"; dados: DadosDoPedido }
  | { acao: "corrigir"; pedidoId: string; dados: DadosDoPedido }
  | { acao: "excluir"; pedidoId: string }
  | { acao: "enviar"; pedidoId: string; envio: { em: string; canal: CanalDoEnvio; observacao: string } }
  | { acao: "desfazer-envio"; pedidoId: string }
  | { acao: "sem-resposta"; pedidoId: string; desfecho: { tipo: "NO_ANSWER" | "DECLINED"; em: string; observacao: string } }
  | { acao: "responder"; pedidoId: string; proposta: PropostaDoFornecedor }
  | { acao: "desfazer-desfecho"; pedidoId: string };

export function gravarPedidoDeCotacao(processoId: string, gravacao: GravacaoDoPedido): Promise<unknown> {
  switch (gravacao.acao) {
    case "gerar":
      return gerarPedidoDeCotacao(processoId, gravacao.dados);
    case "corrigir":
      return corrigirPedidoDeCotacao(processoId, gravacao.pedidoId, gravacao.dados);
    case "excluir":
      return excluirPedidoDeCotacao(processoId, gravacao.pedidoId);
    case "enviar":
      return registrarEnvioDoPedido(processoId, gravacao.pedidoId, gravacao.envio);
    case "desfazer-envio":
      return desfazerEnvioDoPedido(processoId, gravacao.pedidoId);
    case "sem-resposta":
      return registrarSemResposta(processoId, gravacao.pedidoId, gravacao.desfecho);
    case "responder":
      return registrarPropostaDoFornecedor(processoId, gravacao.pedidoId, gravacao.proposta);
    case "desfazer-desfecho":
      return desfazerDesfechoDoPedido(processoId, gravacao.pedidoId);
  }
}
