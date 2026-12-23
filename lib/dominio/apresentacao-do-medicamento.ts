/**
 * Quantas unidades a apresentação da CMED diz que há na embalagem, na unidade em que o item é pedido (§183).
 *
 * <p>A apresentação vai de fora para dentro: "CX COM 10 CARTUCHOS X 5 BL X 10 COM" são 10 cartuchos, 50 cartelas ou
 * 500 comprimidos, conforme a unidade do item. O texto que não diz a quantidade, ou que diz duas coisas, não dá número:
 * vale o que o servidor informou.
 */

type Classe =
  | "caixa" | "cartucho" | "embalagem" | "pacote" | "estojo"
  | "frasco" | "ampola" | "seringa" | "caneta" | "carpule" | "bisnaga" | "tubo" | "envelope" | "pote" | "cartela"
  | "dose" | "unidade"

const PALAVRAS: Record<Classe, string> = {
  caixa: "CX CXS CAIXA CAIXAS",
  cartucho: "CT CARTUCHO CARTUCHOS",
  embalagem: "EMB EMBALAGEM EMBALAGENS",
  pacote: "PCT PCTS PACOTE PACOTES",
  estojo: "EST ESTOJO ESTOJOS",
  frasco: "FR FRS FA FRASCO FRASCOS",
  ampola: "AMP AMPOLA AMPOLAS",
  seringa: "SER SERINGA SERINGAS",
  caneta: "CAN CANETA CANETAS",
  carpule: "CAR CARPULE CARPULES",
  bisnaga: "BG BISNAGA BISNAGAS",
  tubo: "TB TUBO TUBOS",
  envelope: "ENV ENVELOPE ENVELOPES SACH SACHE SACHES",
  pote: "POT POTE POTES",
  cartela: "BL BLISTER BLISTERS STR STRIP STRIPS CARTELA CARTELAS",
  dose:
    "COM COMP COMPRIMIDO COMPRIMIDOS CP CPR CAP CAPS CAPSULA CAPSULAS DRG DRAGEA DRAGEAS PILULA PILULAS SUP"
    + " SUPOSITORIO SUPOSITORIOS OVULO OVULOS PASTILHA PASTILHAS",
  unidade: "UN UND UNID UNIDADE UNIDADES",
}
const EMBALAGENS: readonly Classe[] = ["caixa", "cartucho", "embalagem", "pacote", "estojo"]
const CONTADAS: readonly Classe[] = ["dose", "unidade"]
/** Vêm uma a uma: no "CX AMP X 50", o fim conta as próprias. No frasco e na cartela, conta o que há dentro. */
const UMA_A_UMA: readonly Classe[] = ["ampola", "seringa", "caneta", "carpule"]

/** As medidas que podem ser a unidade do item, e as que só descrevem o conteúdo. */
const MEDIDAS: Record<string, string> = {
  ml: "ML MILILITRO MILILITROS",
  g: "G GR GRAMA GRAMAS",
  doses: "DOSE DOSES",
  outra: "MG MCG KG L LITRO LITROS U UI MEQ MMOL CM MM M H JATO JATOS ACIONAMENTO ACIONAMENTOS GOTA GOTAS PUFF PUFFS",
}
const porPalavra = <T extends string>(palavras: Record<T, string>) =>
  new Map((Object.keys(palavras) as T[]).flatMap((chave) => palavras[chave].split(" ").map((palavra) => [palavra, chave])))
const CLASSE_DA = porPalavra(PALAVRAS)
const MEDIDA_DA = porPalavra(MEDIDAS)
/** O que liga a quantidade ao que veio antes: "X 30", "caixa com 30", "C/ 30". */
const LIGACOES: readonly string[] = ["X", "COM", "C"]

/** "50 MG/ML", "100 UNIDADES/ML", "875/125 MG": a concentração não conta nada. */
const CONCENTRACAO = /\d+(?:[.,]\d+)?\s*[A-Z%]*(?:\s*\/\s*(?:\d+(?:[.,]\d+)?)?\s*[A-Z]+|\s*\/\s*\d+(?:[.,]\d+)?)+/g
const PONTO_DE_MILHAR = /(?<=\d)\.(?=\d{3}(?!\d))/g

interface Nivel {
  classe: Classe
  quantos: number
  /** Se o número está escrito: o recipiente citado sem número é um só. */
  escrito: boolean
  /** O que se conta um a um fecha a descrição: o que vem depois a repete de outro jeito. */
  fim: boolean
}

interface Leitura {
  /** O mesmo conteúdo pode estar descrito mais de uma vez: "30 comprimidos (3 blisters com 10)". */
  descricoes: Nivel[][]
  conteudos: { medida: string; quantos: number }[]
  /** O texto fala de comprimido ou parecido: contar os recipientes não diz quantos há. */
  solido: boolean
  duvida: boolean
}

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase()

function lerParte(parte: string): Leitura {
  const lida: Leitura = { descricoes: [], conteudos: [], solido: false, duvida: false }
  const acrescentar = (nivel: Nivel) => {
    const atual = lida.descricoes.at(-1)
    if (atual === undefined || atual.at(-1)?.fim) lida.descricoes.push([nivel])
    else atual.push(nivel)
  }
  const palavras = parte.match(/\d+(?:[.,]\d+)?|[A-Z]+|[(),;]/g) ?? []
  palavras.forEach((palavra, i) => {
    const antes = palavras[i - 1] ?? ""
    const depois = palavras[i + 1] ?? ""
    if (!/^\d/.test(palavra)) {
      const classe = CLASSE_DA.get(palavra)
      // O número já levou a palavra que o segue, e o "com" antes de número só liga.
      if (classe === undefined || /^\d/.test(antes) || (palavra === "COM" && /^\d/.test(depois))) return
      if (classe === "dose") lida.solido = true
      else if (classe !== "unidade") acrescentar({ classe, quantos: 1, escrito: false, fim: false })
      return
    }
    const quantos = Number(palavra.replace(",", "."))
    const liga = LIGACOES.includes(antes) || CLASSE_DA.has(antes)
    const medida = MEDIDA_DA.get(depois)
    if (medida !== undefined) {
      if (liga) lida.conteudos.push({ medida, quantos })
      return
    }
    const classe = CLASSE_DA.get(depois)
    if (classe !== undefined) {
      if (classe === "dose") lida.solido = true
      acrescentar({ classe, quantos, escrito: true, fim: CONTADAS.includes(classe) })
      return
    }
    if (!liga && depois !== "X") return
    // "50 X 30" sem dizer 50 o quê, ou "X 120" de algo que não se conhece: não dá para saber.
    if (!liga || (/^[A-Z]/.test(depois) && !LIGACOES.includes(depois))) lida.duvida = true
    acrescentar({ classe: "unidade", quantos, escrito: true, fim: false })
  })
  return lida
}

/** Nula quando a apresentação junta dois produtos ("1 FA + 1 AMP DIL") ou deixa dúvida. */
function ler(texto: string): Leitura | null {
  const partes = semAcento(texto)
    .replace(PONTO_DE_MILHAR, "")
    .replace(CONCENTRACAO, " ")
    .split("+")
    .map(lerParte)
    .filter((parte) => parte.descricoes.length > 0)
  const [lida] = partes
  return lida === undefined || partes.length > 1 || partes.some((parte) => parte.duvida) ? null : lida
}

const produto = (niveis: readonly Nivel[]) => niveis.reduce((total, nivel) => total * nivel.quantos, 1)

/** O número que todas as descrições dizem; nulo quando nenhuma diz, ou quando discordam. */
function unanime(ditos: readonly (number | null | undefined)[]): number | null {
  const [primeiro, ...outros] = ditos.filter((dito) => dito !== undefined)
  return primeiro !== undefined && outros.every((dito) => dito === primeiro) ? primeiro : null
}

/** Quantas unidades contadas uma a uma há na embalagem; nulo quando só o recipiente está contado. */
function totalDe({ descricoes, solido }: Leitura, soDoses: boolean): number | null {
  return unanime(
    descricoes.map((descricao) => {
      const ultimo = descricao.findLast((nivel) => nivel.escrito)
      if (ultimo === undefined) return undefined
      const conta = CONTADAS.includes(ultimo.classe) || !(soDoses || solido || ultimo.classe === "cartela")
      return conta ? produto(descricao) : null
    }),
  )
}

/** Quantos recipientes ou embalagens da classe há na embalagem vendida. */
function quantosDaClasse({ descricoes }: Leitura, classe: Classe, soEscritos: boolean): number | null {
  return unanime(
    descricoes.map((descricao) => {
      const onde = descricao.findLastIndex((nivel) => nivel.classe === classe && (nivel.escrito || !soEscritos))
      if (onde < 0) return undefined
      return produto(UMA_A_UMA.includes(classe) ? descricao : descricao.slice(0, onde + 1))
    }),
  )
}

function quantosDaMedida({ descricoes, conteudos, solido }: Leitura, medida: string): number | null {
  const [conteudo] = conteudos
  const [descricao, outra] = descricoes
  if (conteudo?.medida !== medida || conteudos.length > 1 || descricao === undefined || outra || solido) return null
  return produto(descricao) * conteudo.quantos
}

export type UnidadesNaEmbalagem =
  /** A apresentação diz quantas há, na unidade do item. */
  | { tipo: "diz"; quantas: number; porRecipiente: boolean }
  /** O item é uma embalagem com tantas unidades, e a da lista tem outras tantas. */
  | { tipo: "outra-embalagem"; naLista: number }

/**
 * O que a apresentação diz da embalagem na unidade do item, ou nulo quando não dá para saber.
 *
 * @param informadas as unidades que o servidor informou: o recipiente que a apresentação não cita só se sabe errado
 *   quando elas são os comprimidos de dentro
 */
export function unidadesNaEmbalagem(
  apresentacao: string,
  unidadeDoItem: string,
  informadas: number,
): UnidadesNaEmbalagem | null {
  const palavra = /[A-Z]+/.exec(semAcento(unidadeDoItem))?.[0] ?? ""
  const classe = CLASSE_DA.get(palavra)
  const lida = ler(apresentacao)
  if (classe !== undefined && EMBALAGENS.includes(classe)) {
    const quantas = (lida && quantosDaClasse(lida, classe, true)) ?? 1
    const naLista = lida && totalDe(lida, false)
    const noItem = ler(unidadeDoItem.replaceAll("/", " "))
    const pedidas = noItem && totalDe(noItem, false)
    return informadas === 1 && naLista !== null && pedidas !== null && naLista !== pedidas
      ? { tipo: "outra-embalagem", naLista }
      : { tipo: "diz", quantas, porRecipiente: true }
  }
  if (lida === null) return null
  const diz = (quantas: number | null, porRecipiente: boolean): UnidadesNaEmbalagem | null =>
    quantas === null ? null : { tipo: "diz", quantas, porRecipiente }
  if (classe === undefined) {
    const medida = MEDIDA_DA.get(palavra)
    return medida === undefined || medida === "outra" ? null : diz(quantosDaMedida(lida, medida), false)
  }
  if (CONTADAS.includes(classe)) return diz(totalDe(lida, classe === "dose"), false)
  const saoOsDeDentro = lida.solido && informadas > 1 && totalDe(lida, true) === informadas
  return diz(quantosDaClasse(lida, classe, false) ?? (saoOsDeDentro ? 1 : null), true)
}
