import { describe, expect, it } from "vitest"

import { mapearProntidao, type Prontidao } from "@/lib/api/implantation-client"
import {
  avisosDaPlataforma,
  emLista,
  painelDeProntidao,
  resumoDoGrupo,
  rotuloDaSituacao,
  segmentosDoGrupo,
  type ItemDoPainel,
} from "@/lib/implantacao/prontidao"
import { prontidaoCompletaApi, prontidaoRecemCriadaApi } from "@/lib/teste/prontidao"

const completa = () => mapearProntidao(prontidaoCompletaApi as never)
const recemCriada = () => mapearProntidao(prontidaoRecemCriadaApi as never)

const todos = (p: Prontidao): ItemDoPainel[] => {
  const painel = painelDeProntidao(p)
  return [...painel.obrigatorios, ...painel.opcionais]
}

function item(p: Prontidao, chave: string): ItemDoPainel {
  return todos(p).find((i) => i.chave === chave) as ItemDoPainel
}

describe("painel de prontidão: o mapeamento do contrato", () => {
  it("traduz situações, motivos e campos da ficha", () => {
    const p = recemCriada()
    expect(p.decreto).toEqual({ situacao: "falta", motivo: "nao_encontrado", norma: null })
    expect(p.normasSemTexto.situacao).toBe("atencao")
    expect(p.secretarias.incompletas[0]?.faltam).toEqual(["email", "endereco", "ug", "secretario", "ato_de_nomeacao"])
    expect(p.modelos).toEqual({ situacao: "opcional", quantidade: 0 })
    expect(completa().decreto).toEqual({
      situacao: "pronto",
      motivo: "encontrado",
      norma: { id: "d1", citacao: "Decreto nº 10.210, de 02/01/2025" },
    })
    expect(completa().normasGerais.normas[0]).toEqual({
      codigo: "LEI-14133-2021",
      citacao: "Lei nº 14.133/2021",
      redacao: 3,
      compiladaEm: "2026-12-07",
    })
    const semValores = mapearProntidao({
      ...prontidaoRecemCriadaApi,
      dispensationLimits: { status: "MISSING", currentYear: 2026 },
    } as never)
    expect(semValores.valoresDeDispensa).toEqual({
      situacao: "falta",
      exercicio: 2026,
      exercicioDosValores: null,
      fonte: null,
    })
  })
})

describe("painel de prontidão: as frases", () => {
  it("órgão pronto: tudo pronto, nenhuma consequência e nenhum aviso", () => {
    const itens = todos(completa())
    expect(itens.map((i) => i.chave)).toEqual([
      "decreto",
      "normas-sem-texto",
      "timbre",
      "secretarias",
      "pca",
      "pessoas",
      "modelos",
      "jurisprudencia",
      "dimensionamento",
    ])
    expect(avisosDaPlataforma(completa())).toEqual([])
    expect(itens.filter((i) => i.consequencia !== null)).toEqual([])
    expect(resumoDoGrupo(painelDeProntidao(completa()).obrigatorios)).toBe("Tudo pronto.")
    expect(item(completa(), "decreto").frase).toBe("Decreto nº 10.210, de 02/01/2025, vigente e com texto.")
    expect(item(completa(), "normas-sem-texto").frase).toBe("Todas as normas vigentes têm texto.")
    expect(item(completa(), "timbre").frase).toBe("Com o brasão do órgão.")
    expect(item(completa(), "secretarias").frase).toBe("3 secretarias com a ficha completa.")
    expect(item(completa(), "pca").frase).toBe("PCA de 2026 importado.")
    expect(item(completa(), "pessoas").frase).toBe("1 coordenador e 4 servidores. 5 de 10 vagas ocupadas.")
    expect(item(completa(), "dimensionamento").frase).toBe(
      "Número de servidores e média de processos por mês informados.",
    )
    expect(item(completa(), "modelos").frase).toBe("2 modelos ativos.")
    expect(item(completa(), "jurisprudencia").frase).toBe("1 acórdão ou parecer vigente no acervo.")
  })

  it("órgão recém-criado: diz o que falta, o que a falta tira e onde se resolve", () => {
    const p = recemCriada()
    expect(resumoDoGrupo(painelDeProntidao(p).obrigatorios)).toBe("0 de 6 prontos.")
    const decreto = item(p, "decreto")
    expect(decreto.frase).toBe("Nenhum decreto do acervo diz que regulamenta a Lei 14.133.")
    expect(decreto.consequencia).toContain("a IA não cita a norma do município")
    expect(decreto.atalho).toEqual({ href: "/configuracoes/orgao#normas", tela: "Normas" })
    expect(item(p, "normas-sem-texto").frase).toBe("1 norma vigente digitalizada, sem texto.")
    expect(item(p, "normas-sem-texto").detalhes).toEqual(["Lei nº 100, de 05/03/2020"])
    expect(item(p, "normas-sem-texto").consequencia).toBe(
      "A IA não lê norma digitalizada. Carregue a versão em PDF com texto ou Word.",
    )
    expect(item(p, "timbre").frase).toBe("Não configurado.")
    expect(item(p, "timbre").atalho).toEqual({ href: "/configuracoes/orgao#timbre", tela: "Timbre" })
    const secretarias = item(p, "secretarias")
    expect(secretarias.frase).toBe("1 secretaria de 2 com a ficha incompleta.")
    expect(secretarias.detalhes).toEqual([
      "Secretaria de Obras: falta e-mail institucional, endereço, UG, secretário e ato de nomeação",
    ])
    expect(secretarias.consequencia).toBe("Sem a ficha, o DFD sai com colchetes no lugar dos dados da secretaria.")
    expect(item(p, "pca").frase).toBe("PCA de 2027 não importado.")
    expect(item(p, "pca").consequencia).toContain("não confere se a contratação está no plano")
    expect(item(p, "pessoas").frase).toBe("Só o coordenador está cadastrado. 1 de 10 vagas ocupadas.")
    expect(item(p, "dimensionamento").frase).toBe(
      "Número de servidores e média de processos por mês não informados.",
    )
    expect(item(p, "dimensionamento").consequencia).toBeNull()
    expect(item(p, "dimensionamento").atalho.href).toBe("/configuracoes/orgao#dados-do-orgao")
    expect(item(p, "modelos").frase).toBe("Nenhum modelo do órgão. Os documentos seguem as minutas da AGU.")
    expect(item(p, "jurisprudencia").frase).toBe("Nenhum acórdão ou parecer em consulta no acervo.")
  })

  it("decreto digitalizado e decreto revogado", () => {
    const base = completa()
    const semTexto: Prontidao = {
      ...base,
      decreto: { situacao: "atencao", motivo: "sem_texto", norma: { id: "d", citacao: "Decreto nº 1" } },
    }
    expect(item(semTexto, "decreto").frase).toBe("Decreto nº 1 está digitalizado, sem texto.")
    expect(item(semTexto, "decreto").consequencia).toContain("Carregue a versão em PDF com texto ou Word")
    const revogado: Prontidao = {
      ...base,
      decreto: { situacao: "falta", motivo: "revogado", norma: { id: "d", citacao: "Decreto nº 1" } },
    }
    expect(item(revogado, "decreto").frase).toBe("Decreto nº 1 está revogado.")
    expect(item(revogado, "decreto").consequencia).toContain("Cadastre o decreto que o substituiu")
  })

  it("plurais", () => {
    const base = completa()
    const p: Prontidao = {
      ...base,
      normasSemTexto: {
        situacao: "atencao",
        normas: [
          { id: "a", citacao: "Lei nº 1" },
          { id: "b", citacao: "Lei nº 2" },
        ],
      },
      secretarias: { situacao: "pronto", total: 1, incompletas: [] },
      modelos: { situacao: "opcional", quantidade: 1 },
      jurisprudencia: { situacao: "opcional", quantidade: 3 },
    }
    expect(item(p, "normas-sem-texto").frase).toBe("2 normas vigentes digitalizadas, sem texto.")
    expect(item(p, "secretarias").frase).toBe("1 secretaria com a ficha completa.")
    expect(item(p, "modelos").frase).toBe("1 modelo ativo.")
    expect(item(p, "jurisprudencia").frase).toBe("3 acórdãos ou pareceres vigentes no acervo.")
  })

  it("timbre sem brasão e secretaria nenhuma", () => {
    const base = completa()
    const p: Prontidao = {
      ...base,
      timbre: { situacao: "atencao", configurado: true, comBrasao: false },
      secretarias: { situacao: "falta", total: 0, incompletas: [] },
    }
    expect(item(p, "timbre").frase).toBe("Configurado, mas sem brasão.")
    expect(item(p, "timbre").consequencia).toBe("Os documentos saem sem o brasão do órgão.")
    expect(item(p, "secretarias").frase).toBe("Nenhuma secretaria ativa.")
    expect(item(p, "secretarias").consequencia).toBe("O processo precisa de uma secretaria requisitante.")
  })

  it("quem usa: sem coordenador, coordenador pendente e plurais", () => {
    const base = completa()
    const pessoas = (mudanca: Partial<Prontidao["pessoas"]>) =>
      item({ ...base, pessoas: { ...base.pessoas, ...mudanca } }, "pessoas")
    expect(pessoas({ situacao: "falta", coordenadoresAtivos: 0 }).frase).toBe(
      "Nenhum coordenador ativo. 5 de 10 vagas ocupadas.",
    )
    expect(pessoas({ situacao: "falta", coordenadoresAtivos: 0 }).consequencia).toContain("ninguém mantém")
    expect(pessoas({ situacao: "atencao", coordenadoresAtivos: 0, coordenadoresPendentes: 1 }).frase).toBe(
      "O coordenador ainda não ativou a conta. 5 de 10 vagas ocupadas.",
    )
    expect(pessoas({ coordenadoresAtivos: 2, demaisServidores: 1 }).frase).toBe(
      "2 coordenadores e 1 servidor. 5 de 10 vagas ocupadas.",
    )
    expect(pessoas({ vagasOcupadas: 1200, limiteDeUsuarios: 2000 }).frase).toContain("1.200 de 2.000 vagas ocupadas.")
  })

  it("junta a lista em português", () => {
    expect(emLista([])).toBe("")
    expect(emLista(["UG"])).toBe("UG")
    expect(emLista(["UG", "endereço"])).toBe("UG e endereço")
    expect(emLista(["a", "b", "c"])).toBe("a, b e c")
  })
})

describe("painel de prontidão: obrigatório ou opcional, e pronto ou pendente", () => {
  it("são duas perguntas: o grupo responde uma, o selo a outra", () => {
    const vazio = painelDeProntidao(recemCriada())
    expect(vazio.obrigatorios.map(rotuloDaSituacao)).toEqual(Array(6).fill("Pendente"))
    // O opcional que o órgão não usa não é pendência.
    expect(vazio.opcionais.map(rotuloDaSituacao)).toEqual(Array(3).fill("Sem cadastro"))
    // E, cadastrado, está pronto como qualquer outro.
    const cheio = painelDeProntidao(completa())
    expect([...cheio.obrigatorios, ...cheio.opcionais].map(rotuloDaSituacao)).toEqual(Array(9).fill("Pronto"))
  })

  it("o pendente vem antes do pronto, e a barra enche da esquerda", () => {
    const { obrigatorios } = painelDeProntidao({ ...completa(), pca: { situacao: "falta", exercicio: 2026 } })
    expect(obrigatorios.map((i) => i.chave)).toEqual([
      "pca",
      "decreto",
      "normas-sem-texto",
      "timbre",
      "secretarias",
      "pessoas",
    ])
    expect(resumoDoGrupo(obrigatorios)).toBe("5 de 6 prontos.")
    const segmentos = segmentosDoGrupo(obrigatorios)
    expect(segmentos.map((s) => s.feito)).toEqual([true, true, true, true, true, false])
    expect(segmentos.at(-1)).toEqual({ rotulo: "PCA do Exercício", obrigatorio: true, feito: false })
  })

  it("os opcionais têm a própria barra, que não muda a dos obrigatórios", () => {
    const { opcionais } = painelDeProntidao({ ...completa(), modelos: { situacao: "opcional", quantidade: 0 } })
    expect(resumoDoGrupo(opcionais)).toBe("2 de 3 prontos.")
    expect(segmentosDoGrupo(opcionais)).toEqual([
      { rotulo: "Jurisprudência", obrigatorio: false, feito: true },
      { rotulo: "Servidores e Processos por Mês", obrigatorio: false, feito: true },
      { rotulo: "Modelos do Órgão", obrigatorio: false, feito: false },
    ])
  })
})

describe("painel de prontidão: o que é da plataforma", () => {
  const valores = (exercicioDosValores: number | null, fonte: string | null): Prontidao => ({
    ...completa(),
    valoresDeDispensa: { situacao: "atencao", exercicio: 2027, exercicioDosValores, fonte },
  })

  it("não é item: a lei e os valores de dispensa o GeraDocs mantém", () => {
    expect(todos(recemCriada()).map((i) => i.titulo).filter((t) => /Lei 14\.133 e|Dispensa/.test(t))).toEqual([])
  })

  it("avisa quando os valores do ano ainda não entraram, com e sem a fonte", () => {
    expect(avisosDaPlataforma(valores(2026, "Decreto nº 12.807/2025"))).toEqual([
      "Os valores de dispensa de 2027 ainda não entraram. Até lá, a conferência usa os de 2026 (Decreto nº 12.807/2025), com a ressalva.",
    ])
    expect(avisosDaPlataforma(valores(2026, null))[0]).toContain("usa os de 2026, com a ressalva")
  })

  it("avisa quando faltam os valores ou as normas gerais", () => {
    expect(avisosDaPlataforma({ ...valores(null, null), normasGerais: { situacao: "falta", normas: [] } })).toEqual([
      "A Lei 14.133 e o decreto de valores não estão disponíveis agora.",
      "Faltam os valores de dispensa: a conferência não compara o valor do processo.",
    ])
  })
})
