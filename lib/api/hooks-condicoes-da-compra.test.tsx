import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { expect, it, vi } from "vitest"

import { lerCondicoesDaCompra } from "@/lib/api/condicoes-da-compra-client"
import { useCondicoesDaCompra } from "@/lib/api/hooks"

vi.mock("@/lib/api/condicoes-da-compra-client", () => ({ lerCondicoesDaCompra: vi.fn().mockResolvedValue([]) }))

/** As condições da compra (§180): só o primeiro pedido pergunta. */
it("pergunta só com processo e ligada", async () => {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={cliente}>{children}</QueryClientProvider>
  )
  const { rerender } = renderHook(({ processo, ligada }) => useCondicoesDaCompra(processo, ligada), {
    wrapper,
    initialProps: { processo: "", ligada: true },
  })
  rerender({ processo: "p1", ligada: false })
  expect(lerCondicoesDaCompra).not.toHaveBeenCalled()

  rerender({ processo: "p1", ligada: true })
  await waitFor(() => expect(lerCondicoesDaCompra).toHaveBeenCalledWith("p1"))
})
