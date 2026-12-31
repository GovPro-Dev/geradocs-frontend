import { describe, expect, it } from "vitest"

import { dadosDoForm, formDosDados, textoComMemoria } from "@/lib/documentos/quantidade"

describe("formulário do cálculo da quantidade (decisão 203)", () => {
  it("começa com o método sugerido e um local em branco", () => {
    expect(formDosDados(undefined, "VEHICLES")).toEqual({
      metodo: "VEHICLES", unidade: "", fontes: {}, locais: [{ chave: 0, nome: "", valores: {} }], margem: "",
      motivoDaMargem: "",
    })
    expect(formDosDados({ metodo: "SOFTWARE", fontes: {}, locais: [] }, "VEHICLES").locais).toHaveLength(1)
  })

  it("o que foi gravado volta à tela e vai de novo igual", () => {
    const dados = {
      metodo: "COMPUTERS" as const, unidade: "kits", fontes: { activeUsers: "lotação, 12/2026" },
      locais: [{ nome: "Escola", valores: { activeUsers: 1200, reusable: 0 } }], margem: 5, motivoDaMargem: "turmas",
    }
    const form = formDosDados(dados, "VEHICLES")
    expect(form.locais[0]?.valores).toEqual({ activeUsers: "1.200,00", reusable: "0,00" })
    expect(dadosDoForm(form)).toEqual(dados)
  })

  it("o campo em branco não vira zero, e o local sem nome ganha um", () => {
    expect(
      dadosDoForm({
        metodo: "COMPUTERS", unidade: " ", fontes: { activeUsers: " ", reusable: " inventário " },
        locais: [{ chave: 3, nome: " ", valores: { activeUsers: "", reusable: "0" } }], margem: "", motivoDaMargem: "",
      }),
    ).toEqual({
      metodo: "COMPUTERS", unidade: undefined, fontes: { reusable: "inventário" },
      locais: [{ nome: "Local 1", valores: { reusable: 0 } }], margem: undefined, motivoDaMargem: undefined,
    })
  })
})

describe("a memória no texto da seção", () => {
  const memoria = (total: string) =>
    `A quantidade foi calculada pela fórmula: x.\nMemória de cálculo:\n- Escola: 1.\nQuantidade estimada: ${total}.`

  it("entra no fim, e a nova troca a anterior sem mexer no resto", () => {
    expect(textoComMemoria(" ", memoria("3 veículos"))).toBe(memoria("3 veículos"))
    const primeira = textoComMemoria("Introdução.\n", memoria("3 veículos"))
    expect(primeira).toBe(`Introdução.\n\n${memoria("3 veículos")}`)
    expect(textoComMemoria(`${primeira}\nFim.`, memoria("R$& 4"))).toBe(`Introdução.\n\n${memoria("R$& 4")}\nFim.`)
  })
})
