/**
 * As frases do painel de prontidão do órgão (ADR-101 do back-end): o que cada
 * item diz, o que a falta tira e a tela onde se resolve.
 *
 * <p>O back-end decide a situação; aqui só se diz em português. Nada aqui
 * trava fluxo nenhum: o órgão abre processo com itens faltando (ADR-055).
 */

import type { CampoDaFicha, Prontidao, SituacaoDeProntidao } from "@/lib/api/implantation-client"
import { formatContagemBR, formatData } from "@/lib/format"

export interface TelaDoAtalho {
  href: string
  /** O nome da seção, como a tela que a guarda o mostra. */
  tela: string
}

export interface ItemDoPainel {
  chave: string
  titulo: string
  situacao: SituacaoDeProntidao
  /**
   * Se está feito: o pronto, e o opcional que o órgão já tem (ao menos um modelo
   * ou um acórdão). O opcional feito aparece na barra em cinza, sem contar.
   */
  feito: boolean
  /** Como está, numa frase. */
  frase: string
  /** O que a falta tira; só quando não está pronto. */
  consequencia: string | null
  detalhes: string[]
  /** Onde se resolve; nulo quando é a própria plataforma que mantém. */
  atalho: TelaDoAtalho | null
}

export const ROTULO_DA_SITUACAO: Record<SituacaoDeProntidao, string> = {
  pronto: "Pronto",
  atencao: "Atenção",
  falta: "Falta",
  opcional: "Opcional",
}

const NORMAS: TelaDoAtalho = { href: "/configuracoes/orgao#normas", tela: "Normas" }

const CAMPOS: Record<CampoDaFicha, string> = {
  email: "e-mail institucional",
  endereco: "endereço",
  ug: "UG",
  secretario: "secretário",
  ato_de_nomeacao: "ato de nomeação",
}

function contagem(quantidade: number, singular: string, plural: string): string {
  return `${formatContagemBR(quantidade)} ${quantidade === 1 ? singular : plural}`
}

/** "a", "a e b", "a, b e c". */
export function emLista(partes: string[]): string {
  if (partes.length <= 1) return partes.join("")
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`
}

function decreto(p: Prontidao["decreto"]): ItemDoPainel {
  const citacao = p.norma?.citacao ?? ""
  const frases: Record<typeof p.motivo, [string, string | null]> = {
    encontrado: [`${citacao}, vigente e com texto.`, null],
    sem_texto: [
      `${citacao} está digitalizado, sem texto.`,
      "A IA não lê o decreto digitalizado. Carregue a versão em PDF com texto ou Word.",
    ],
    revogado: [
      `${citacao} está revogado.`,
      "Sem o decreto vigente, a IA não cita a norma do município. Cadastre o decreto que o substituiu.",
    ],
    nao_encontrado: [
      "Nenhum decreto do acervo diz que regulamenta a Lei 14.133.",
      "Sem o decreto, a IA não cita a norma do município. Cadastre-o com a ementa no título " +
        "(\"Regulamenta a Lei nº 14.133...\").",
    ],
  }
  const [frase, consequencia] = frases[p.motivo]
  return {
    chave: "decreto",
    titulo: "Decreto que Regulamenta a Lei 14.133",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase,
    consequencia,
    detalhes: [],
    atalho: NORMAS,
  }
}

function normasSemTexto(p: Prontidao["normasSemTexto"]): ItemDoPainel {
  const vazia = p.normas.length === 0
  return {
    chave: "normas-sem-texto",
    titulo: "Normas com Texto",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase: vazia
      ? "Todas as normas vigentes têm texto."
      : `${contagem(p.normas.length, "norma vigente digitalizada", "normas vigentes digitalizadas")}, sem texto.`,
    consequencia: vazia ? null : "A IA não lê norma digitalizada. Carregue a versão em PDF com texto ou Word.",
    detalhes: p.normas.map((n) => n.citacao),
    atalho: NORMAS,
  }
}

function normasGerais(p: Prontidao["normasGerais"]): ItemDoPainel {
  return {
    chave: "normas-gerais",
    titulo: "Lei 14.133 e Decreto de Valores",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase:
      p.normas.length === 0
        ? "As normas gerais não estão disponíveis."
        : "Vêm com a plataforma e se atualizam sozinhas.",
    consequencia: null,
    detalhes: p.normas.map((n) => `${n.citacao}, redação ${n.redacao}, compilada em ${formatData(n.compiladaEm)}`),
    atalho: null,
  }
}

function valoresDeDispensa(p: Prontidao["valoresDeDispensa"]): ItemDoPainel {
  const fonte = p.fonte ? ` (${p.fonte})` : ""
  let frase: string
  let consequencia: string | null = null
  if (p.exercicioDosValores === null) {
    frase = "A plataforma não tem os valores de dispensa."
    consequencia = "Sem os valores, a conferência de dispensa não compara o valor do processo."
  } else if (p.exercicioDosValores === p.exercicio) {
    frase = `Valores de ${p.exercicio}${fonte}.`
  } else {
    frase = `A plataforma ainda não tem os valores de ${p.exercicio}.`
    consequencia = `A conferência de dispensa usa os de ${p.exercicioDosValores}${fonte}, com a ressalva.`
  }
  return {
    chave: "valores-de-dispensa",
    titulo: "Valores de Dispensa do Exercício",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase,
    consequencia,
    detalhes: [],
    atalho: null,
  }
}

function timbre(p: Prontidao["timbre"]): ItemDoPainel {
  const [frase, consequencia] = p.comBrasao
    ? ["Timbre com brasão.", null]
    : p.configurado
      ? ["Timbre sem brasão.", "Os documentos saem sem o brasão do órgão."]
      : ["Timbre não configurado.", "Os documentos saem sem o brasão, o cabeçalho e o rodapé do órgão."]
  return {
    chave: "timbre",
    titulo: "Timbre com Brasão",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase,
    consequencia,
    detalhes: [],
    atalho: { href: "/configuracoes/orgao#timbre", tela: "Timbre" },
  }
}

function secretarias(p: Prontidao["secretarias"]): ItemDoPainel {
  let frase: string
  let consequencia: string | null = null
  if (p.total === 0) {
    frase = "Nenhuma secretaria ativa."
    consequencia = "O processo precisa de uma secretaria requisitante."
  } else if (p.incompletas.length === 0) {
    frase = `${contagem(p.total, "secretaria", "secretarias")} com a ficha completa.`
  } else {
    frase = `${contagem(p.incompletas.length, "secretaria", "secretarias")} de ${formatContagemBR(p.total)} com a ficha incompleta.`
    consequencia = "Sem a ficha, o DFD sai com colchetes no lugar dos dados da secretaria."
  }
  return {
    chave: "secretarias",
    titulo: "Ficha das Secretarias",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase,
    consequencia,
    detalhes: p.incompletas.map((s) => `${s.nome}: falta ${emLista(s.faltam.map((campo) => CAMPOS[campo]))}`),
    atalho: { href: "/configuracoes/equipe#secretarias", tela: "Secretarias" },
  }
}

function pca(p: Prontidao["pca"]): ItemDoPainel {
  const pronto = p.situacao === "pronto"
  return {
    chave: "pca",
    titulo: "PCA do Exercício",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase: pronto ? `PCA de ${p.exercicio} importado.` : `PCA de ${p.exercicio} não importado.`,
    consequencia: pronto ? null : "Sem o PCA do exercício, a plataforma não confere se a contratação está no plano.",
    detalhes: [],
    atalho: { href: "/configuracoes/pca", tela: "PCA" },
  }
}

function pessoas(p: Prontidao["pessoas"]): ItemDoPainel {
  let frase: string
  let consequencia: string | null = null
  if (p.coordenadoresAtivos === 0) {
    if (p.coordenadoresPendentes > 0) {
      frase = "O coordenador ainda não ativou a conta."
    } else {
      frase = "Nenhum coordenador ativo."
    }
    consequencia = "Sem coordenador ativo, ninguém mantém as normas, os modelos e os cadastros do órgão."
  } else if (p.demaisServidores === 0) {
    frase = "Só o coordenador está cadastrado."
    consequencia = "Cadastre os servidores que vão elaborar os documentos."
  } else {
    frase = `${contagem(p.coordenadoresAtivos, "coordenador", "coordenadores")} e ${contagem(
      p.demaisServidores,
      "servidor",
      "servidores",
    )}.`
  }
  return {
    chave: "pessoas",
    titulo: "Coordenador e Servidores",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase,
    consequencia,
    detalhes: [
      `${formatContagemBR(p.vagasOcupadas)} de ${formatContagemBR(p.limiteDeUsuarios)} vagas de usuário ocupadas`,
    ],
    atalho: { href: "/configuracoes/equipe#usuarios", tela: "Usuários" },
  }
}

function dimensionamento(p: Prontidao["dimensionamento"]): ItemDoPainel {
  const pronto = p.situacao === "pronto"
  return {
    chave: "dimensionamento",
    titulo: "Servidores e Processos por Mês",
    situacao: p.situacao,
    feito: p.situacao === "pronto",
    frase: pronto
      ? "Número de servidores e média de processos por mês informados."
      : "Número de servidores e média de processos por mês não informados.",
    consequencia: pronto ? null : "É informação do órgão e não muda limite nenhum.",
    detalhes: [],
    atalho: { href: "/configuracoes/orgao#dados-do-orgao", tela: "Dados do Órgão" },
  }
}

function modelos(p: Prontidao["modelos"]): ItemDoPainel {
  return {
    chave: "modelos",
    titulo: "Modelos do Órgão",
    situacao: p.situacao,
    feito: p.quantidade > 0,
    frase:
      p.quantidade === 0
        ? "Nenhum modelo do órgão. Os documentos seguem as minutas da AGU."
        : `${contagem(p.quantidade, "modelo ativo", "modelos ativos")}.`,
    consequencia: null,
    detalhes: [],
    atalho: { href: "/configuracoes/orgao#modelos", tela: "Modelos" },
  }
}

function jurisprudencia(p: Prontidao["jurisprudencia"]): ItemDoPainel {
  return {
    chave: "jurisprudencia",
    titulo: "Jurisprudência",
    situacao: p.situacao,
    feito: p.quantidade > 0,
    frase:
      p.quantidade === 0
        ? "Nenhum acórdão ou parecer em consulta no acervo."
        : `${contagem(p.quantidade, "acórdão ou parecer vigente", "acórdãos ou pareceres vigentes")} no acervo.`,
    consequencia: null,
    detalhes: [],
    atalho: NORMAS,
  }
}

/** Os itens na ordem do painel: o que define o conteúdo, depois o cadastro, por fim os opcionais. */
export function itensDoPainel(p: Prontidao): ItemDoPainel[] {
  return [
    decreto(p.decreto),
    normasSemTexto(p.normasSemTexto),
    normasGerais(p.normasGerais),
    valoresDeDispensa(p.valoresDeDispensa),
    timbre(p.timbre),
    secretarias(p.secretarias),
    pca(p.pca),
    pessoas(p.pessoas),
    dimensionamento(p.dimensionamento),
    modelos(p.modelos),
    jurisprudencia(p.jurisprudencia),
  ]
}

/** "8 de 9 itens prontos": os opcionais não contam. */
export function resumoDoPainel(itens: ItemDoPainel[]): string {
  const contados = itens.filter((item) => item.situacao !== "opcional")
  const prontos = contados.filter((item) => item.situacao === "pronto").length
  return prontos === contados.length
    ? "Todos os itens prontos."
    : `${formatContagemBR(prontos)} de ${formatContagemBR(contados.length)} itens prontos.`
}

/**
 * Um segmento por item, na ordem do painel: os que contam em azul, os opcionais
 * em cinza (ADR-139 do back-end, aplicada à implantação).
 */
export function segmentosDoPainel(itens: ItemDoPainel[]): { rotulo: string; obrigatorio: boolean; feito: boolean }[] {
  return itens.map((item) => ({ rotulo: item.titulo, obrigatorio: item.situacao !== "opcional", feito: item.feito }))
}
