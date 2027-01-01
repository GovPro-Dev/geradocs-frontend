import { describe, expect, it } from "vitest"

import type { FontePublicada } from "@/lib/api/procurement-client"
import {
  enderecoDaPagina,
  FONTE_EM_BRANCO,
  fonteDaLista,
  fonteDoFormulario,
  type FormularioDaFonte,
  formularioDaFonte,
  mascaraDoMes,
  mesDigitado,
  problemaDaFontePublicada,
  tiposDaFonte,
  UFS_DA_TABELA,
  valeAHoraDoAcesso,
} from "@/lib/dominio/fonte-publicada"
import { ehFonteCanonica, FONTE_DE_MIDIA_OU_SITIO, FONTE_DE_TABELA } from "@/lib/dominio/fontes-de-preco"

/** O registro guiado do preço publicado (§176; ADR-161 do back-end). */
const HOJE = "2026-12-23"
const formulario = (extras: Partial<FormularioDaFonte>): FormularioDaFonte => ({ ...FONTE_EM_BRANCO, ...extras })
const SINAPI = formulario({ tipo: "SINAPI", codigo: "88309", uf: "ES", mes: "11/2026", encargos: "WITHOUT_RELIEF" })

describe("as opções de cada fonte", () => {
  it("a tabela oferece SINAPI, SICRO e outra; a pesquisa publicada, sítio e mídia; as demais, nada", () => {
    expect(tiposDaFonte(FONTE_DE_TABELA).map((opcao) => opcao.value)).toEqual(["SINAPI", "SICRO", "FEDERAL_TABLE"])
    expect(tiposDaFonte(FONTE_DE_MIDIA_OU_SITIO).map((opcao) => opcao.value)).toEqual(["WEBSITE", "MEDIA"])
    expect(tiposDaFonte("Base nacional de notas fiscais eletrônicas")).toEqual([])
    expect(tiposDaFonte("")).toEqual([])
  })

  it("cada tipo volta à fonte da lista de onde saiu, e a lista ainda a tem", () => {
    for (const fonte of [FONTE_DE_TABELA, FONTE_DE_MIDIA_OU_SITIO]) {
      expect(ehFonteCanonica(fonte)).toBe(true)
      for (const { value } of tiposDaFonte(fonte)) expect(fonteDaLista(value)).toBe(fonte)
    }
  })

  it("a lista de UFs pede uma, e não oferece o país todo", () => {
    expect(UFS_DA_TABELA[0]).toEqual({ value: "", label: "Selecione..." })
    expect(UFS_DA_TABELA).toHaveLength(28)
  })

  it("só o sítio e a mídia valem pela hora do acesso", () => {
    expect(valeAHoraDoAcesso({ tipo: "WEBSITE" })).toBe(true)
    expect(valeAHoraDoAcesso({ tipo: "MEDIA" })).toBe(true)
    expect(valeAHoraDoAcesso({ tipo: "SINAPI" })).toBe(false)
    expect(valeAHoraDoAcesso(undefined)).toBe(false)
  })
})

describe("o mês de referência", () => {
  it("a barra entra sozinha", () => {
    expect(mascaraDoMes("1")).toBe("1")
    expect(mascaraDoMes("11")).toBe("11")
    expect(mascaraDoMes("112")).toBe("11/2")
    expect(mascaraDoMes("11/20269")).toBe("11/2026")
  })

  it("só o mês que existe vira o do servidor", () => {
    expect(mesDigitado("11/2026")).toBe("2026-11")
    for (const errado of ["", "11", "13/2026", "00/2026", "11/0026", "11/202"]) expect(mesDigitado(errado)).toBeNull()
  })
})

describe("o endereço da página", () => {
  it("completa o https e escreve o que o endereço não admite", () => {
    expect(enderecoDaPagina(" www.loja.com.br/papel a4 ")).toBe("https://www.loja.com.br/papel%20a4")
    expect(enderecoDaPagina("http://loja.com.br/p?cor=a|b")).toBe("http://loja.com.br/p?cor=a%7Cb")
    expect(enderecoDaPagina("https://loja.com.br/p?f[0]=1")).toBe("https://loja.com.br/p?f%5B0%5D=1")
  })

  it("recusa o que não é página", () => {
    for (const errado of ["", "  ", "loja", "ftp://loja.com.br", "javascript:alert(1)", "https://", "https://a b.com",
      "https://eu:senha@loja.com.br", "https://eu@loja.com.br", "https://loja."]) {
      expect(enderecoDaPagina(errado)).toBeNull()
    }
  })
})

describe("o que falta na fonte", () => {
  const falta = (extras: Partial<FormularioDaFonte>, base = SINAPI) => problemaDaFontePublicada({ ...base, ...extras }, HOJE)

  it("SINAPI e SICRO pedem código, UF, mês e encargos", () => {
    expect(problemaDaFontePublicada(SINAPI, HOJE)).toBeNull()
    expect(falta({ tipo: "SICRO" })).toBeNull()
    expect(falta({ tipo: "" })).toBe("Diga de que tabela, sítio ou publicação é o preço.")
    expect(falta({ codigo: " " })).toBe("Informe o código da composição ou do insumo.")
    expect(falta({ codigo: "88 309" })).toBe("O código da tabela tem letra, número, ponto, barra ou hífen.")
    expect(falta({ uf: "" })).toBe("Informe o estado da tabela.")
    expect(falta({ mes: "13/2026" })).toBe("Informe o mês de referência da tabela, como 11/2026.")
    expect(falta({ encargos: "" })).toBe("Informe o regime dos encargos sociais.")
    // O endereço é opcional na tabela, mas o digitado precisa ser um.
    expect(falta({ endereco: "caixa" })).toContain("Informe o endereço completo da página")
  })

  it("o mês da tabela não passa do mês da coleta", () => {
    expect(falta({ mes: "12/2026" })).toBeNull()
    expect(falta({ mes: "01/2027" })).toBe("O mês de referência é posterior à data da coleta.")
  })

  it("a outra tabela pede o nome e o mês; código e UF ficam a critério", () => {
    const tabela = formulario({ tipo: "FEDERAL_TABLE", nome: "Tabela SUS", mes: "11/2026" })
    expect(problemaDaFontePublicada(tabela, HOJE)).toBeNull()
    expect(falta({ nome: " " }, tabela)).toBe("Informe o nome da tabela.")
    expect(falta({ mes: "" }, tabela)).toBe("Informe o mês de referência da tabela, como 11/2026.")
  })

  it("o sítio pede o endereço, até 500 caracteres; a mídia, o nome", () => {
    const sitio = formulario({ tipo: "WEBSITE", endereco: "https://loja.com.br/p" })
    expect(problemaDaFontePublicada(sitio, HOJE)).toBeNull()
    expect(falta({ endereco: "" }, sitio)).toContain("Informe o endereço completo da página")
    expect(falta({ endereco: `https://loja.com.br/p?${"x".repeat(500)}` }, sitio)).toContain("passa de 500 caracteres")
    const midia = formulario({ tipo: "MEDIA", nome: "Guia" })
    expect(problemaDaFontePublicada(midia, HOJE)).toBeNull()
    expect(falta({ nome: "" }, midia)).toBe("Informe o nome da publicação.")
  })
})

describe("ida e volta ao servidor", () => {
  it("cada fonte leva só os campos dela, mesmo com o resto digitado antes de trocar", () => {
    const cheio = { ...SINAPI, nome: " Nome ", endereco: "loja.com.br/p" }
    expect(fonteDoFormulario(cheio)).toEqual({
      tipo: "SINAPI", codigo: "88309", uf: "ES", mes: "2026-11", encargos: "WITHOUT_RELIEF",
      endereco: "https://loja.com.br/p",
    })
    expect(fonteDoFormulario({ ...cheio, tipo: "FEDERAL_TABLE" })).toEqual({
      tipo: "FEDERAL_TABLE", nome: "Nome", codigo: "88309", uf: "ES", mes: "2026-11", endereco: "https://loja.com.br/p",
    })
    expect(fonteDoFormulario({ ...cheio, tipo: "WEBSITE" })).toEqual({
      tipo: "WEBSITE", nome: "Nome", endereco: "https://loja.com.br/p",
    })
    expect(fonteDoFormulario(formulario({ tipo: "MEDIA", nome: "Guia" }))).toEqual({ tipo: "MEDIA", nome: "Guia" })
    expect(fonteDoFormulario(formulario({ tipo: "FEDERAL_TABLE" }))).toEqual({ tipo: "FEDERAL_TABLE" })
    expect(fonteDoFormulario(formulario({ tipo: "SICRO" }))).toEqual({ tipo: "SICRO" })
    expect(fonteDoFormulario(FONTE_EM_BRANCO)).toBeUndefined()
  })

  it("a fonte gravada reabre no formulário e volta igual", () => {
    const fontes: FontePublicada[] = [
      { tipo: "SINAPI", codigo: "88309", uf: "ES", mes: "2026-11", encargos: "EXCLUDED" },
      { tipo: "MEDIA", nome: "Guia" },
      { tipo: "WEBSITE", endereco: "https://loja.com.br/p" },
    ]
    for (const fonte of fontes) expect(fonteDoFormulario(formularioDaFonte(fonte))).toEqual(fonte)
    expect(formularioDaFonte(undefined)).toEqual(FONTE_EM_BRANCO)
  })
})
