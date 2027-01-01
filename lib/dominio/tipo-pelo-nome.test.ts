import { describe, expect, it } from "vitest"

import { tipoPeloNome } from "@/lib/dominio/tipo-pelo-nome"

/** O tipo proposto pelo nome do arquivo (§219). Errar o tipo é pior do que perguntar. */
describe("o tipo pelo nome do arquivo", () => {
  it.each([
    ["dfd.pdf", "DFD"],
    ["DFD-Saúde 2026.pdf", "DFD"],
    ["Documento de Formalização da Demanda.docx", "DFD"],
    ["ETP_v2.pdf", "ETP"],
    ["ETP2.pdf", "ETP"],
    ["Estudo Técnico Preliminar.pdf", "ETP"],
    ["tr-v1.pdf", "TR"],
    ["TRv2 retificado.pdf", "TR"],
    ["03 - Termo de Referência (assinado).pdf", "TR"],
    ["Projeto Básico.pdf", "TR"],
    ["cotação.pdf", "Cotação"],
    ["Pesquisa de Preços.pdf", "Cotação"],
    ["mapa comparativo.pdf", "Cotação"],
    ["Mapa de Riscos.pdf", "Mapa"],
    ["matriz_de_risco.pdf", "Mapa"],
    ["aviso de dispensa.pdf", "Aviso"],
    ["Edital PE 012-2026.pdf", "Edital"],
    ["edital-retificado.pdf", "Edital"],
    ["Minuta do Contrato.pdf", "Contrato"],
    ["Termo de Referência - Recursos Humanos.pdf", "TR"],
    ["ETP ata de registro de preços.pdf", "ETP"],
  ])("%s é %s", (nome, tipo) => expect(tipoPeloNome(nome)).toBe(tipo))

  it.each([
    "Parecer_juridico sobre o edital.pdf",
    "despacho aprova ETP.pdf",
    "Certidão FGTS.pdf",
    "extrato do contrato.pdf",
    "publicação do aviso no DOU.pdf",
    "Ata da sessão.pdf",
    "recurso da empresa.pdf",
    "contrato social da empresa.pdf",
  ])("a peça que fala de um documento é peça: %s", (nome) => expect(tipoPeloNome(nome)).toBe("Outras"))

  it.each(["digitalizado.pdf", "documento 1.pdf", "ETP e TR.pdf", "anexo I - minuta do contrato do edital.pdf", "mapa.pdf", "intr.pdf", ".pdf"])(
    "sem pista, ou com duas, pergunta: %s",
    (nome) => expect(tipoPeloNome(nome)).toBeNull(),
  )
})
