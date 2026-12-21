import { afterEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/lib/api/auth-client"
import {
  CIENCIA_PENDENTE,
  CIENCIA_RECUSADA,
  comCienciaDaBase,
  ehPedidoDeCiencia,
  registrarPedidoDeCiencia,
} from "@/lib/api/ciencia-da-base"

/** A ciência da base documental (§159): a redação recusada por falta dela pergunta uma vez e refaz o pedido. */

const PROCESSO = "3f2b1a00-1111-4222-8333-444455556666"
const pedeCiencia = () => new ApiError("Dê ciência dos documentos.", 409, CIENCIA_PENDENTE)

let retirar: () => void = () => {}
afterEach(() => retirar())

describe("ehPedidoDeCiencia", () => {
  it("só reconhece o 409 com o código da ciência", () => {
    expect(ehPedidoDeCiencia(pedeCiencia())).toBe(true)
    expect(ehPedidoDeCiencia(new ApiError("Outro conflito", 409, "OUTRO"))).toBe(false)
    expect(ehPedidoDeCiencia(new Error("rede"))).toBe(false)
  })
})

describe("comCienciaDaBase", () => {
  it("sem pedido de ciência, o trabalho passa direto e a pergunta não aparece", async () => {
    const perguntar = vi.fn()
    retirar = registrarPedidoDeCiencia(perguntar)
    await expect(comCienciaDaBase(PROCESSO, () => Promise.resolve("texto"))).resolves.toBe("texto")
    expect(perguntar).not.toHaveBeenCalled()
  })

  it("outro erro segue para quem chamou, sem perguntar", async () => {
    const perguntar = vi.fn()
    retirar = registrarPedidoDeCiencia(perguntar)
    await expect(comCienciaDaBase(PROCESSO, () => Promise.reject(new Error("limite")))).rejects.toThrow("limite")
    expect(perguntar).not.toHaveBeenCalled()
  })

  it("sem quem pergunte (fora do aplicativo), o 409 segue como veio", async () => {
    await expect(comCienciaDaBase(PROCESSO, () => Promise.reject(pedeCiencia()))).rejects.toMatchObject({
      code: CIENCIA_PENDENTE,
    })
  })

  it("com a ciência dada, refaz o trabalho uma vez e entrega o resultado", async () => {
    const perguntar = vi.fn().mockResolvedValue(true)
    retirar = registrarPedidoDeCiencia(perguntar)
    const trabalho = vi.fn().mockRejectedValueOnce(pedeCiencia()).mockResolvedValueOnce("texto")

    await expect(comCienciaDaBase(PROCESSO, trabalho)).resolves.toBe("texto")
    expect(perguntar).toHaveBeenCalledWith(PROCESSO)
    expect(trabalho).toHaveBeenCalledTimes(2)
  })

  it("sem a ciência, a redação para com o motivo e não refaz", async () => {
    retirar = registrarPedidoDeCiencia(() => Promise.resolve(false))
    const trabalho = vi.fn().mockRejectedValue(pedeCiencia())

    await expect(comCienciaDaBase(PROCESSO, trabalho)).rejects.toMatchObject({
      message: "Sem a ciência dos documentos incorporados, a IA não redige esta seção.",
      status: 409,
      code: CIENCIA_RECUSADA,
    })
    expect(trabalho).toHaveBeenCalledTimes(1)
  })

  it("pedidos ao mesmo tempo no mesmo processo esperam a mesma pergunta", async () => {
    let responder: (deu: boolean) => void = () => {}
    const perguntar = vi.fn(() => new Promise<boolean>((r) => (responder = r)))
    retirar = registrarPedidoDeCiencia(perguntar)
    const um = vi.fn().mockRejectedValueOnce(pedeCiencia()).mockResolvedValueOnce(1)
    const dois = vi.fn().mockRejectedValueOnce(pedeCiencia()).mockResolvedValueOnce(2)

    const pedidos = Promise.all([comCienciaDaBase(PROCESSO, um), comCienciaDaBase(PROCESSO, dois)])
    await vi.waitFor(() => expect(perguntar).toHaveBeenCalledTimes(1))
    responder(true)

    await expect(pedidos).resolves.toEqual([1, 2])
    expect(perguntar).toHaveBeenCalledTimes(1)
  })

  it("depois da resposta, uma nova recusa pergunta de novo", async () => {
    const perguntar = vi.fn().mockResolvedValue(true)
    retirar = registrarPedidoDeCiencia(perguntar)
    for (let i = 0; i < 2; i++) {
      const trabalho = vi.fn().mockRejectedValueOnce(pedeCiencia()).mockResolvedValueOnce(i)
      await comCienciaDaBase(PROCESSO, trabalho)
    }
    expect(perguntar).toHaveBeenCalledTimes(2)
  })

  it("retirado quem pergunta com a pergunta aberta, o pedido seguinte pergunta a quem vier, sem ficar preso", async () => {
    const saiu = registrarPedidoDeCiencia(() => new Promise<boolean>(() => {}))
    void comCienciaDaBase(PROCESSO, () => Promise.reject(pedeCiencia()))
    await Promise.resolve()
    saiu()
    const novo = vi.fn().mockResolvedValue(true)
    retirar = registrarPedidoDeCiencia(novo)
    const trabalho = vi.fn().mockRejectedValueOnce(pedeCiencia()).mockResolvedValueOnce("ok")

    await expect(comCienciaDaBase(PROCESSO, trabalho)).resolves.toBe("ok")
    expect(novo).toHaveBeenCalledWith(PROCESSO)
  })

  it("retirar um registro antigo não apaga o atual", async () => {
    const antigo = registrarPedidoDeCiencia(vi.fn())
    const atual = vi.fn().mockResolvedValue(true)
    retirar = registrarPedidoDeCiencia(atual)
    antigo()
    const trabalho = vi.fn().mockRejectedValueOnce(pedeCiencia()).mockResolvedValueOnce("ok")
    await expect(comCienciaDaBase(PROCESSO, trabalho)).resolves.toBe("ok")
    expect(atual).toHaveBeenCalled()
  })
})
