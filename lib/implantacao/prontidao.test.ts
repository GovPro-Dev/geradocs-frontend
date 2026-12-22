import { describe, expect, it } from "vitest"

import { mapearProntidao, type Prontidao } from "@/lib/api/implantation-client"
import {
  emLista,
  itensDoPainel,
  resumoDoPainel,
  segmentosDoPainel,
  type ItemDoPainel,
} from "@/lib/implantacao/prontidao"
import { prontidaoCompletaApi, prontidaoRecemCriadaApi } from "@/lib/teste/prontidao"

const completa = () => mapearProntidao(prontidaoCompletaApi as never)
const recemCriada = () => mapearProntidao(prontidaoRecemCriadaApi as never)

function item(p: Prontidao, chave: string): ItemDoPainel {
  return itensDoPainel(p).find((i) => i.chave === chave) as ItemDoPainel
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
  it("órgão pronto: todos os itens prontos e nenhuma consequência", () => {
    const itens = itensDoPainel(completa())
    expect(itens.map((i) => i.chave)).toEqual([
      "decreto",
      "normas-sem-texto",
      "normas-gerais",
      "valores-de-dispensa",
      "timbre",
      "secretarias",
      "pca",
      "pessoas",
      "dimensionamento",
      "modelos",
      "jurisprudencia",
    ])
    expect(itens.filter((i) => i.consequencia !== null)).toEqual([])
    expect(resumoDoPainel(itens)).toBe("Todos os itens prontos.")
    expect(item(completa(), "decreto").frase).toBe("Decreto nº 10.210, de 02/01/2025, vigente e com texto.")
    expect(item(completa(), "normas-sem-texto").frase).toBe("Todas as normas vigentes têm texto.")
    expect(item(completa(), "normas-gerais").detalhes).toEqual([
      "Lei nº 14.133/2021, redação 3, compilada em 07/12/2026",
      "Decreto nº 12.807/2025, redação 1, compilada em 02/01/2026",
    ])
    expect(item(completa(), "normas-gerais").atalho).toBeNull()
    expect(item(completa(), "valores-de-dispensa").frase).toBe("Valores de 2026 (Decreto nº 12.807/2025).")
    expect(item(completa(), "timbre").frase).toBe("Timbre com brasão.")
    expect(item(completa(), "secretarias").frase).toBe("3 secretarias com a ficha completa.")
    expect(item(completa(), "pca").frase).toBe("PCA de 2026 importado.")
    expect(item(completa(), "pessoas").frase).toBe("1 coordenador e 4 servidores.")
    expect(item(completa(), "pessoas").detalhes).toEqual(["5 de 10 vagas de usuário ocupadas"])
    expect(item(completa(), "dimensionamento").frase).toBe(
      "Número de servidores e média de processos por mês informados.",
    )
    expect(item(completa(), "modelos").frase).toBe("2 modelos ativos.")
    expect(item(completa(), "jurisprudencia").frase).toBe("1 acórdão ou parecer vigente no acervo.")
  })

  it("órgão recém-criado: diz o que falta, o que a falta tira e onde se resolve", () => {
    const p = recemCriada()
    const itens = itensDoPainel(p)
    expect(resumoDoPainel(itens)).toBe("1 de 9 itens prontos.")
    const decreto = item(p, "decreto")
    expect(decreto.frase).toBe("Nenhum decreto do acervo diz que regulamenta a Lei 14.133.")
    expect(decreto.consequencia).toContain("a IA não cita a norma do município")
    expect(decreto.atalho).toEqual({ href: "/configuracoes/orgao#normas", tela: "Normas" })
    expect(item(p, "normas-sem-texto").frase).toBe("1 norma vigente digitalizada, sem texto.")
    expect(item(p, "normas-sem-texto").detalhes).toEqual(["Lei nº 100, de 05/03/2020"])
    expect(item(p, "normas-sem-texto").consequencia).toBe(
      "A IA não lê norma digitalizada. Carregue a versão em PDF com texto ou Word.",
    )
    expect(item(p, "valores-de-dispensa").frase).toBe("A plataforma ainda não tem os valores de 2027.")
    expect(item(p, "valores-de-dispensa").consequencia).toBe(
      "A conferência de dispensa usa os de 2026 (Decreto nº 12.807/2025), com a ressalva.",
    )
    expect(item(p, "timbre").frase).toBe("Timbre não configurado.")
    expect(item(p, "timbre").atalho).toEqual({ href: "/configuracoes/orgao#timbre", tela: "Timbre" })
    const secretarias = item(p, "secretarias")
    expect(secretarias.frase).toBe("1 secretaria de 2 com a ficha incompleta.")
    expect(secretarias.detalhes).toEqual([
      "Secretaria de Obras: falta e-mail institucional, endereço, UG, secretário e ato de nomeação",
    ])
    expect(secretarias.consequencia).toBe("Sem a ficha, o DFD sai com colchetes no lugar dos dados da secretaria.")
    expect(item(p, "pca").frase).toBe("PCA de 2027 não importado.")
    expect(item(p, "pca").consequencia).toContain("não confere se a contratação está no plano")
    expect(item(p, "pessoas").frase).toBe("Só o coordenador está cadastrado.")
    expect(item(p, "pessoas").detalhes).toEqual(["1 de 10 vagas de usuário ocupadas"])
    expect(item(p, "dimensionamento").frase).toBe(
      "Número de servidores e média de processos por mês não informados.",
    )
    expect(item(p, "dimensionamento").atalho?.href).toBe("/configuracoes/orgao#dados-do-orgao")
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

  it("plurais, normas gerais ausentes e valores sem fonte", () => {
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
      normasGerais: { situacao: "falta", normas: [] },
      valoresDeDispensa: { situacao: "falta", exercicio: 2026, exercicioDosValores: null, fonte: null },
      secretarias: { situacao: "pronto", total: 1, incompletas: [] },
      modelos: { situacao: "opcional", quantidade: 1 },
      jurisprudencia: { situacao: "opcional", quantidade: 3 },
    }
    expect(item(p, "normas-sem-texto").frase).toBe("2 normas vigentes digitalizadas, sem texto.")
    expect(item(p, "normas-gerais").frase).toBe("As normas gerais não estão disponíveis.")
    expect(item(p, "valores-de-dispensa").frase).toBe("A plataforma não tem os valores de dispensa.")
    expect(item(p, "valores-de-dispensa").consequencia).toBe(
      "Sem os valores, a conferência de dispensa não compara o valor do processo.",
    )
    expect(item(p, "secretarias").frase).toBe("1 secretaria com a ficha completa.")
    expect(item(p, "modelos").frase).toBe("1 modelo ativo.")
    expect(item(p, "jurisprudencia").frase).toBe("3 acórdãos ou pareceres vigentes no acervo.")
    const anterior: Prontidao = {
      ...base,
      valoresDeDispensa: { situacao: "atencao", exercicio: 2027, exercicioDosValores: 2026, fonte: null },
    }
    expect(item(anterior, "valores-de-dispensa").consequencia).toBe(
      "A conferência de dispensa usa os de 2026, com a ressalva.",
    )
  })

  it("timbre sem brasão e secretaria nenhuma", () => {
    const base = completa()
    const p: Prontidao = {
      ...base,
      timbre: { situacao: "atencao", configurado: true, comBrasao: false },
      secretarias: { situacao: "falta", total: 0, incompletas: [] },
    }
    expect(item(p, "timbre").frase).toBe("Timbre sem brasão.")
    expect(item(p, "timbre").consequencia).toBe("Os documentos saem sem o brasão do órgão.")
    expect(item(p, "secretarias").frase).toBe("Nenhuma secretaria ativa.")
    expect(item(p, "secretarias").consequencia).toBe("O processo precisa de uma secretaria requisitante.")
  })

  it("quem usa: sem coordenador, coordenador pendente e plurais", () => {
    const base = completa()
    const pessoas = (mudanca: Partial<Prontidao["pessoas"]>) =>
      item({ ...base, pessoas: { ...base.pessoas, ...mudanca } }, "pessoas")
    expect(pessoas({ situacao: "falta", coordenadoresAtivos: 0 }).frase).toBe("Nenhum coordenador ativo.")
    expect(pessoas({ situacao: "falta", coordenadoresAtivos: 0 }).consequencia).toContain("ninguém mantém")
    expect(pessoas({ situacao: "atencao", coordenadoresAtivos: 0, coordenadoresPendentes: 1 }).frase).toBe(
      "O coordenador ainda não ativou a conta.",
    )
    expect(pessoas({ coordenadoresAtivos: 2, demaisServidores: 1 }).frase).toBe("2 coordenadores e 1 servidor.")
    expect(pessoas({ vagasOcupadas: 1200, limiteDeUsuarios: 2000 }).detalhes).toEqual([
      "1.200 de 2.000 vagas de usuário ocupadas",
    ])
  })

  it("junta a lista em português", () => {
    expect(emLista([])).toBe("")
    expect(emLista(["UG"])).toBe("UG")
    expect(emLista(["UG", "endereço"])).toBe("UG e endereço")
    expect(emLista(["a", "b", "c"])).toBe("a, b e c")
  })
})

describe("painel de prontidão: a barra", () => {
  it("um segmento por item; o opcional é feito quando o órgão já tem algum", () => {
    const vazio = segmentosDoPainel(itensDoPainel(recemCriada()))
    expect(vazio).toHaveLength(11)
    expect(vazio.filter((s) => !s.obrigatorio)).toEqual([
      { rotulo: "Modelos do Órgão", obrigatorio: false, feito: false },
      { rotulo: "Jurisprudência", obrigatorio: false, feito: false },
    ])
    expect(vazio.filter((s) => s.obrigatorio && s.feito)).toHaveLength(1)

    const cheio = segmentosDoPainel(itensDoPainel(completa()))
    expect(cheio.every((s) => s.feito)).toBe(true)
    expect(cheio.filter((s) => !s.obrigatorio)).toHaveLength(2)
  })

  it("atenção não é feito", () => {
    const itens = itensDoPainel(recemCriada()).map((i) => ({ ...i, situacao: "atencao" as const, feito: false }))
    expect(segmentosDoPainel(itens).some((s) => s.feito)).toBe(false)
  })
})
