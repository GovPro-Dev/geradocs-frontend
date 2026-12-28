import { describe, expect, it } from "vitest"

import { ROTULO_DO_DADO, rotuloDoMarcador, tipoDoDado } from "@/lib/dominio/dado-mascarado"

describe("os dados pessoais que a máscara cobre", () => {
  it.each([
    ["CPF", "CPF"], ["RG", "RG"], ["REGISTRATION", "Matrícula"], ["BANK_ACCOUNT", "Conta bancária"],
    ["EMAIL", "E-mail"], ["PHONE", "Telefone"], ["OAB", "OAB"], ["NOVO", "Dado pessoal"],
  ])("%s aparece como %s", (daApi, rotulo) => expect(ROTULO_DO_DADO[tipoDoDado(daApi)]).toBe(rotulo))

  it("o marcador vira o nome do dado, e o que a tela não conhece sai como veio", () => {
    expect(rotuloDoMarcador("[CONTA BANCÁRIA]")).toBe("Conta bancária")
    expect(rotuloDoMarcador("[E-MAIL]")).toBe("E-mail")
    expect(rotuloDoMarcador("[NOVO]")).toBe("[NOVO]")
  })
})
