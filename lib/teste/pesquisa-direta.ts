import { HttpResponse, http } from "msw"

import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** Os pedidos de cotação como o servidor da API os devolve (§174; ADR-159 do back-end). */
export const ROTA_DOS_PEDIDOS = `${urlDaApi}/procurement-processes/:id/price-research/supplier-requests`

export const PAPEL = { itemId: "item-papel", description: "Papel A4", unit: "RESMA", quantity: 1500 }
export const CANETA = { itemId: "item-caneta", description: "Caneta azul", quantity: 200 }

export const pedidoApi = (extras: Record<string, unknown> = {}) => ({
  id: "pedido-1",
  number: 1,
  status: "NOT_SENT",
  supplierName: "Alfa Papéis Ltda",
  supplierDocument: "11.222.333/0001-81",
  supplierEmail: "vendas@alfa.test",
  supplierPhone: "(27) 3333-0000",
  reasons: ["ACTIVE_IN_FIELD"],
  choiceNote: "Fornece na região.",
  choiceText: "Atua no ramo do objeto. Fornece na região.",
  responseDeadline: "2026-12-30",
  items: [PAPEL, CANETA],
  deliveryPlace: "Almoxarifado Central",
  deliveryDeadline: "10 dias",
  payment: "Até 30 dias",
  warranty: "12 meses",
  otherConditions: "Frete incluído",
  replyTo: "compras@orgao.test",
  signerName: "Servidor de Teste",
  issuedOn: "2026-12-20",
  quoteIds: [],
  files: [],
  ...extras,
})

export const ENVIO_API = { sentOn: "2026-12-21", channel: "EMAIL", channelLabel: "e-mail do órgão" }

export const enviadoApi = (extras: Record<string, unknown> = {}) =>
  pedidoApi({ status: "WAITING", sending: ENVIO_API, ...extras })

/** Faz a listagem responder o que o teste diz; a função é chamada a cada consulta. */
export function comPedidosDeCotacao(pedidos: object[] | (() => object[])) {
  servidor.use(
    http.get(ROTA_DOS_PEDIDOS, () => HttpResponse.json(typeof pedidos === "function" ? pedidos() : pedidos)),
  )
}
