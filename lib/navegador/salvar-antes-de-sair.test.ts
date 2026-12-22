import { afterEach, describe, expect, it, vi } from "vitest"

import { ESPERA_MAXIMA, registrarSalvamento, salvarPendencias } from "@/lib/navegador/salvar-antes-de-sair"

describe("salvar antes de sair da conta", () => {
  afterEach(() => vi.useRealTimers())

  it("sem nada registrado, não espera", async () => {
    await expect(salvarPendencias()).resolves.toBeUndefined()
  })

  it("espera a gravação registrada terminar", async () => {
    let gravou = false
    const cancelar = registrarSalvamento(async () => {
      await Promise.resolve()
      gravou = true
    })
    await salvarPendencias()
    expect(gravou).toBe(true)
    cancelar()
  })

  it("quem cancelou o registro não é chamado", async () => {
    const salvar = vi.fn(() => Promise.resolve())
    registrarSalvamento(salvar)()
    await salvarPendencias()
    expect(salvar).not.toHaveBeenCalled()
  })

  it("gravação que falha não impede de sair", async () => {
    const cancelar = registrarSalvamento(() => Promise.reject(new Error("fora do ar")))
    await expect(salvarPendencias()).resolves.toBeUndefined()
    cancelar()
  })

  it("gravação que não responde só segura até o prazo", async () => {
    vi.useFakeTimers()
    const cancelar = registrarSalvamento(() => new Promise(() => {}))
    let saiu = false
    void salvarPendencias().then(() => (saiu = true))
    await vi.advanceTimersByTimeAsync(ESPERA_MAXIMA - 1)
    expect(saiu).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(saiu).toBe(true)
    cancelar()
  })
})
