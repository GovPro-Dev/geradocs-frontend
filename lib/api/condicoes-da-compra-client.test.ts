import { HttpResponse, http } from "msw"
import { expect, it } from "vitest"

import { lerCondicoesDaCompra } from "@/lib/api/condicoes-da-compra-client"
import { urlDaApi } from "@/lib/teste/handlers"
import { servidor } from "@/lib/teste/servidor-msw"

/** As condições da compra que os documentos já dizem (§180). */
it("lê cada condição com o campo do pedido e de onde ela veio", async () => {
  servidor.use(
    http.get(`${urlDaApi}/procurement-processes/p1/purchase-conditions`, () =>
      HttpResponse.json([
        { field: "DELIVERY_PLACE", value: "No almoxarifado.", documentType: "TR", sectionCode: "5", sectionTitle: "Execução" },
        { field: "DELIVERY_DEADLINE", value: "30 dias" },
        { field: "PAYMENT", value: "Em até 10 dias.", documentType: "ETP" },
        { field: "WARRANTY", value: "12 meses.", documentType: "TR", sectionCode: "4", sectionTitle: "Requisitos" },
      ]),
    ),
  )

  expect(await lerCondicoesDaCompra("p1")).toEqual([
    { campo: "localDeEntrega", texto: "No almoxarifado.", origem: 'Do TR, "Execução". Confira.' },
    { campo: "prazoDeEntrega", texto: "30 dias", origem: "Do DFD. Confira." },
    { campo: "pagamento", texto: "Em até 10 dias.", origem: "Do ETP. Confira." },
    { campo: "garantia", texto: "12 meses.", origem: 'Do TR, "Requisitos". Confira.' },
  ])
})
