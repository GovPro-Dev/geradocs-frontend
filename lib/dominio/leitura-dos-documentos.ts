import { doTipo, ordenar } from "@/lib/documentos"
import { problemaNoArquivoExterno } from "@/lib/dominio/documento-externo"
import { pecaDoArquivo, type PecaNoAssistente } from "@/lib/dominio/outras-pecas"
import { problemaNaDescricao, problemaNoNumeroNoOrgao, problemaNoObjetoDaDemanda } from "@/lib/dominio/processo"
import { tipoPeloNome } from "@/lib/dominio/tipo-pelo-nome"
import { arquivoJaNaLista, type VersaoNoAssistente, type VersoesPorTipo } from "@/lib/dominio/versoes-de-fora"
import { formatBRL, formatNumeroBR } from "@/lib/format"
import {
  NATUREZA_DO_OBJETO,
  type EspecieDaPeca,
  type Modalidade,
  type NaturezaDoObjeto,
  type TipoDocumento,
} from "@/lib/types"

/**
 * A leitura dos documentos de fora antes de o processo existir (ADR-142 do
 * back-end, §158): cada arquivo é lido por regras ao chegar, e o que foi
 * achado vira sugestão, com a origem e o trecho, para a pessoa conferir.
 * Nada aqui grava; a tela junta as leituras e nunca escreve por cima do que a
 * pessoa digitou.
 */

/** O que a leitura achou, com a página (no PDF) e o trecho de onde saiu. */
export interface Achado<T> {
  valor: T
  pagina: number | null
  trecho: string
}

/** O título do documento: um tipo da plataforma ou o DFD. */
export type TipoLido = TipoDocumento | "DFD"

/** A leitura de um arquivo, como a tela a usa. */
export interface LeituraDoDocumento {
  /** Falso no PDF digitalizado: nada foi lido, e os campos ficam com a pessoa. */
  textoDisponivel: boolean
  /** O texto lido, para o "Completar com IA" (§161); vazio sem texto. */
  texto: string
  tipo: TipoLido | null
  /** A espécie de outra peça, quando o título não é de documento da plataforma. */
  especie: EspecieDaPeca | null
  data: Achado<string> | null
  numero: Achado<string> | null
  descricao: Achado<string> | null
  objetoDaDemanda: Achado<string> | null
  secretaria: Achado<{ id: string; nome: string }> | null
  natureza: Achado<NaturezaDoObjeto> | null
  valor: Achado<number> | null
  fundamento: Achado<string> | null
  modalidade: Achado<Modalidade> | null
}

/** Onde está o arquivo lido, entre o que a pessoa anexou. */
export type LugarDoArquivo =
  | { lista: "Tipo"; tipo: TipoDocumento; versao: number; de: number }
  | { lista: "DFD"; nome: string; deVarios: boolean }
  | { lista: "Outras"; nome: string }

/** Um arquivo já lido, no lugar em que está. */
export interface FonteLida {
  id: string
  lugar: LugarDoArquivo
  leitura: LeituraDoDocumento
}

/** Os campos dos Dados do Processo que a leitura preenche; a Data de Abertura fica com a pessoa. */
export type CampoLido =
  | "secretaria"
  | "objeto"
  | "objetoDemanda"
  | "numeroNoOrgao"
  | "naturezaDoObjeto"
  | "valorRef"
  | "fundamento"

export const CAMPOS_LIDOS: CampoLido[] = [
  "secretaria",
  "objeto",
  "numeroNoOrgao",
  "objetoDemanda",
  "naturezaDoObjeto",
  "valorRef",
  "fundamento",
]

/** Um valor lido para um campo: como o campo o guarda, como aparece, e de onde veio. */
export interface OpcaoLida {
  valor: string
  exibicao: string
  origem: string
  trecho: string
  /** Sugerida pela IA (§161), e não achada pela leitura por regras. */
  ia?: boolean
}

export type SugestoesDosDados = Partial<Record<CampoLido, OpcaoLida[]>>

/** O que a tela sabe da leitura de cada arquivo, pelo id da linha. */
export type EstadoDaLeitura =
  | { estado: "lendo" }
  | { estado: "lido"; leitura: LeituraDoDocumento }
  | { estado: "falhou"; mensagem: string }
  /** Só PDF e DOCX de até 20 MB são lidos; o arquivo fora disso tem o aviso dele. */
  | { estado: "fora" }

/** Lê o arquivo só se ele passa nas regras do envio: o resto o servidor recusaria. */
export function arquivoLegivel(arquivo: { name: string; size: number }): boolean {
  return problemaNoArquivoExterno(arquivo) === null
}

/**
 * Os arquivos lidos, da fonte que mais vale para a que menos vale: o TR, o ETP,
 * os DFDs, na ordem da lista, os outros tipos, na ordem do fluxo, e as outras
 * peças por último. De cada tipo conta só a versão vigente, a última da lista: o
 * que só a versão antiga diz pode ter sido mudado de propósito (decisão 190).
 */
export function fontesLidas(
  versoes: VersoesPorTipo,
  dfds: Array<{ id: string; arquivo: { name: string } }>,
  outras: Array<{ id: string; arquivo: { name: string } }>,
  leituras: Record<string, EstadoDaLeitura | undefined>,
): FonteLida[] {
  const lida = (id: string) => {
    const estado = leituras[id]
    return estado?.estado === "lido" ? estado.leitura : null
  }
  const daLista = (tipo: TipoDocumento): FonteLida[] => {
    const lista = versoes[tipo] ?? []
    const vigente = lista.at(-1)
    const leitura = vigente && lida(vigente.id)
    return leitura
      ? [{ id: vigente.id, lugar: { lista: "Tipo", tipo, versao: lista.length, de: lista.length }, leitura }]
      : []
  }
  const outrosTipos = ordenar(Object.keys(versoes) as TipoDocumento[]).filter((tipo) => tipo !== "TR" && tipo !== "ETP")
  return [
    ...daLista("TR"),
    ...daLista("ETP"),
    ...dfds.flatMap((dfd) => {
      const leitura = lida(dfd.id)
      return leitura
        ? [{ id: dfd.id, lugar: { lista: "DFD" as const, nome: dfd.arquivo.name, deVarios: dfds.length > 1 }, leitura }]
        : []
    }),
    ...outrosTipos.flatMap(daLista),
    ...outras.flatMap((peca) => {
      const leitura = lida(peca.id)
      return leitura ? [{ id: peca.id, lugar: { lista: "Outras" as const, nome: peca.arquivo.name }, leitura }] : []
    }),
  ]
}

/** "Lido do TR vigente, p. 2", "Lido do DFD, p. 1", "Lido de parecer.pdf". */
export function origemDoAchado(lugar: LugarDoArquivo, pagina: number | null): string {
  const pag = pagina === null ? "" : `, p. ${pagina}`
  switch (lugar.lista) {
    case "Tipo": {
      const qual =
        lugar.de === 1
          ? doTipo(lugar.tipo)
          : lugar.versao === lugar.de
            ? `${doTipo(lugar.tipo)} vigente`
            : `${doTipo(lugar.tipo)}, versão ${lugar.versao} de ${lugar.de}`
      return `Lido ${qual}${pag}`
    }
    case "DFD":
      return `Lido do DFD${lugar.deVarios ? ` ${lugar.nome}` : ""}${pag}`
    case "Outras":
      return `Lido de ${lugar.nome}${pag}`
  }
}

/** A chave que iguala dois valores lidos: sem caixa, sem espaços a mais e sem o ponto final. */
function chave(valor: string): string {
  return valor.trim().replace(/\s+/g, " ").replace(/\.$/, "").toLowerCase()
}

/** O achado de cada campo, já como o campo o guarda; o que o campo recusaria não é sugerido. */
function opcaoDo(campo: CampoLido, leitura: LeituraDoDocumento): { achado: Achado<unknown>; valor: string; exibicao: string } | null {
  switch (campo) {
    case "secretaria":
      return leitura.secretaria
        ? { achado: leitura.secretaria, valor: leitura.secretaria.valor.id, exibicao: leitura.secretaria.valor.nome }
        : null
    case "objeto":
      return leitura.descricao && problemaNaDescricao(leitura.descricao.valor) === null
        ? { achado: leitura.descricao, valor: leitura.descricao.valor.trim(), exibicao: leitura.descricao.valor.trim() }
        : null
    case "objetoDemanda":
      return leitura.objetoDaDemanda && problemaNoObjetoDaDemanda(leitura.objetoDaDemanda.valor) === null
        ? {
            achado: leitura.objetoDaDemanda,
            valor: leitura.objetoDaDemanda.valor.trim(),
            exibicao: leitura.objetoDaDemanda.valor.trim(),
          }
        : null
    case "numeroNoOrgao":
      return leitura.numero && problemaNoNumeroNoOrgao(leitura.numero.valor) === null
        ? { achado: leitura.numero, valor: leitura.numero.valor.trim(), exibicao: leitura.numero.valor.trim() }
        : null
    case "naturezaDoObjeto":
      return leitura.natureza
        ? { achado: leitura.natureza, valor: leitura.natureza.valor, exibicao: NATUREZA_DO_OBJETO[leitura.natureza.valor] }
        : null
    case "valorRef":
      return leitura.valor && leitura.valor.valor > 0
        ? { achado: leitura.valor, valor: formatNumeroBR(leitura.valor.valor), exibicao: formatBRL(leitura.valor.valor) }
        : null
    case "fundamento":
      return leitura.fundamento
        ? { achado: leitura.fundamento, valor: leitura.fundamento.valor.trim(), exibicao: leitura.fundamento.valor.trim() }
        : null
  }
}

/**
 * Os valores lidos de cada campo, sem repetir: o primeiro é o da fonte que mais
 * vale, e os outros ficam embaixo do campo, cada um com a sua origem.
 */
export function sugestoesDosDados(fontes: FonteLida[]): SugestoesDosDados {
  const sugestoes: SugestoesDosDados = {}
  for (const campo of CAMPOS_LIDOS) {
    const opcoes: OpcaoLida[] = []
    for (const fonte of fontes) {
      const opcao = opcaoDo(campo, fonte.leitura)
      if (!opcao || opcoes.some((ja) => chave(ja.valor) === chave(opcao.valor))) continue
      opcoes.push({
        valor: opcao.valor,
        exibicao: opcao.exibicao,
        origem: origemDoAchado(fonte.lugar, opcao.achado.pagina),
        trecho: opcao.achado.trecho,
      })
    }
    if (opcoes.length > 0) sugestoes[campo] = opcoes
  }
  return sugestoes
}

export type ValoresDosCampos = Record<CampoLido, string>

/**
 * Leva as sugestões aos campos sem escrever por cima da pessoa: o campo vazio,
 * ou o que a própria leitura preencheu, recebe o primeiro valor lido; o que a
 * pessoa digitou ou escolheu fica. O campo da leitura cuja fonte saiu volta a
 * ficar vazio: o valor não tem mais de onde ter vindo.
 *
 * @param automaticos o que a leitura escreveu em cada campo, da última vez
 * @return só os campos que mudam, e o que a leitura passa a ter escrito
 */
export function aplicarSugestoes(
  atuais: ValoresDosCampos,
  automaticos: Partial<ValoresDosCampos>,
  sugestoes: SugestoesDosDados,
): { mudancas: Partial<ValoresDosCampos>; automaticos: Partial<ValoresDosCampos> } {
  const mudancas: Partial<ValoresDosCampos> = {}
  const escritos: Partial<ValoresDosCampos> = {}
  for (const campo of CAMPOS_LIDOS) {
    const atual = atuais[campo]
    const daLeitura = automaticos[campo] !== undefined && atual === automaticos[campo]
    const livre = atual.trim() === "" || daLeitura
    const melhor = sugestoes[campo]?.[0]
    if (!livre) continue
    if (melhor) {
      if (atual !== melhor.valor) mudancas[campo] = melhor.valor
      escritos[campo] = melhor.valor
    } else if (daLeitura && atual !== "") {
      mudancas[campo] = ""
    }
  }
  return { mudancas, automaticos: escritos }
}

/**
 * O que mostrar embaixo do campo: o valor lido que está nele, com a origem, e
 * os outros valores lidos, para usar no lugar.
 */
export function estadoDoCampo(atual: string, opcoes: OpcaoLida[] = []): { usado: OpcaoLida | null; outras: OpcaoLida[] } {
  const usado = atual.trim() === "" ? undefined : opcoes.find((opcao) => chave(opcao.valor) === chave(atual))
  return { usado: usado ?? null, outras: opcoes.filter((opcao) => opcao !== usado) }
}

const ARTIGO: Record<TipoLido | EspecieDaPeca, "um" | "uma"> = {
  DFD: "um",
  "Cotação": "uma",
  ETP: "um",
  Mapa: "um",
  TR: "um",
  Edital: "um",
  Aviso: "um",
  Contrato: "um",
  Parecer: "um",
  Despacho: "um",
  "Certidão": "uma",
  "Publicação": "uma",
  Outra: "uma",
}

/** Para onde o arquivo pode ir: a lista de um tipo, a dos DFDs ou a das outras peças. */
export type DestinoDoArquivo = TipoLido | "Outras"

/** Os avisos de um arquivo lido, no passo dos documentos. */
export interface AvisosDoArquivo {
  semTexto: boolean
  /** O título diz outro tipo, ou uma peça que não é documento da plataforma. */
  pareceOutro: { rotulo: string; destino: DestinoDoArquivo; botao: string } | null
  /** A modalidade citada no texto, quando não é a vigente. */
  modalidadeCitada: Modalidade | null
}

/**
 * @param onde a lista em que o arquivo está
 * @param vigente a modalidade escolhida no primeiro passo
 */
export function avisosDoArquivo(
  leitura: LeituraDoDocumento,
  onde: DestinoDoArquivo,
  vigente: Modalidade | undefined,
): AvisosDoArquivo {
  let pareceOutro: AvisosDoArquivo["pareceOutro"] = null
  if (leitura.tipo !== null && leitura.tipo !== onde) {
    pareceOutro = {
      rotulo: `Parece ${ARTIGO[leitura.tipo]} ${leitura.tipo}.`,
      destino: leitura.tipo,
      botao: `Mover para ${leitura.tipo}`,
    }
  } else if (leitura.tipo === null && leitura.especie !== null && onde !== "Outras") {
    pareceOutro = {
      rotulo:
        leitura.especie === "Outra"
          ? "Parece uma peça dos autos, e não um documento da plataforma."
          : `Parece ${ARTIGO[leitura.especie]} ${leitura.especie.toLowerCase()}.`,
      destino: "Outras",
      botao: "Mover para Outras Peças",
    }
  }
  const modalidade = leitura.modalidade?.valor ?? null
  return {
    semTexto: !leitura.textoDisponivel,
    pareceOutro,
    modalidadeCitada: modalidade !== null && vigente !== undefined && modalidade !== vigente ? modalidade : null,
  }
}

/** O arquivo que ainda não tem tipo: nem o nome nem o título disseram, e a pessoa escolhe (§219). */
export interface ArquivoSemTipo<A extends { name: string; size: number } = { name: string; size: number }> {
  id: string
  arquivo: A
}

/** Os arquivos anexados no assistente, nas três listas, e os que ainda não têm tipo. */
export interface ArquivosDoAssistente<A extends { name: string; size: number }> {
  versoes: VersoesPorTipo<A>
  dfds: Array<{ id: string; arquivo: A }>
  outras: Array<PecaNoAssistente<A>>
  semTipo: Array<ArquivoSemTipo<A>>
}

/** Todos os arquivos anexados, cada um com a lista em que está. */
export function arquivosAnexados<A extends { name: string; size: number }>(
  arquivos: ArquivosDoAssistente<A>,
): Array<{ id: string; arquivo: A; onde: DestinoDoArquivo | null }> {
  return [
    ...arquivos.semTipo.map(({ id, arquivo }) => ({ id, arquivo, onde: null })),
    ...arquivos.dfds.map(({ id, arquivo }) => ({ id, arquivo, onde: "DFD" as const })),
    ...(Object.entries(arquivos.versoes) as Array<[TipoDocumento, VersaoNoAssistente<A>[]]>).flatMap(([tipo, lista]) =>
      lista.map(({ id, arquivo }) => ({ id, arquivo, onde: tipo })),
    ),
    ...arquivos.outras.map(({ id, arquivo }) => ({ id, arquivo, onde: "Outras" as const })),
  ]
}

/** As listas em que o arquivo cabe: todas, menos as que já têm outra cópia dele. */
export function destinosPossiveis<A extends { name: string; size: number }>(
  arquivos: ArquivosDoAssistente<A>,
  id: string,
  destinos: DestinoDoArquivo[],
): DestinoDoArquivo[] {
  const todos = arquivosAnexados(arquivos)
  const este = todos.find((item) => item.id === id)
  if (!este) return destinos
  const ocupados = new Set(
    todos.filter((item) => item.id !== id && arquivoJaNaLista([item], este.arquivo)).map((item) => item.onde),
  )
  return destinos.filter((destino) => !ocupados.has(destino))
}

/**
 * Leva o arquivo de uma lista a outra, com o mesmo id, e por isso com a mesma
 * leitura. O autor, a data e o número da peça vão junto; numa lista de versões
 * ele entra por último, como vigente, e a pessoa acerta a ordem. O arquivo que
 * já está no destino fica onde está.
 */
export function moverArquivo<A extends { name: string; size: number }>(
  arquivos: ArquivosDoAssistente<A>,
  id: string,
  destino: DestinoDoArquivo,
  leitura?: LeituraDoDocumento,
): ArquivosDoAssistente<A> {
  const achado = arquivosAnexados(arquivos).find((item) => item.id === id)
  if (!achado || achado.onde === destino || !destinosPossiveis(arquivos, id, [destino]).includes(destino)) return arquivos
  const { arquivo } = achado
  const versao = Object.values(arquivos.versoes)
    .flat()
    .find((item) => item.id === id)
  const peca = arquivos.outras.find((item) => item.id === id)
  const autor = versao?.autor ?? ""
  const numero = versao?.peca ?? peca?.peca ?? ""
  const data = (versao?.datadoEm ?? peca?.datadaEm ?? "") || (leitura?.data?.valor ?? "")

  const versoes: VersoesPorTipo<A> = {}
  for (const [tipo, lista] of Object.entries(arquivos.versoes) as Array<[TipoDocumento, VersaoNoAssistente<A>[]]>) {
    versoes[tipo] = lista.filter((item) => item.id !== id)
  }
  let dfds = arquivos.dfds.filter((item) => item.id !== id)
  let outras = arquivos.outras.filter((item) => item.id !== id)
  const semTipo = arquivos.semTipo.filter((item) => item.id !== id)
  if (destino === "DFD") {
    dfds = [...dfds, { id, arquivo }]
  } else if (destino === "Outras") {
    const nova = pecaDoArquivo(id, arquivo)
    outras = [...outras, { ...nova, especie: leitura?.especie ?? nova.especie, datadaEm: data, peca: numero }]
  } else {
    versoes[destino] = [...(versoes[destino] ?? []), { id, arquivo, autor, datadoEm: data, peca: numero }]
  }
  return { versoes, dfds, outras, semTipo }
}

/**
 * Recebe os arquivos da área única (§219): cada um vai para a lista que o nome
 * diz, e o que o nome não diz espera a leitura do título ou a pessoa. O que já
 * está anexado não entra de novo.
 */
export function receberArquivos<A extends { name: string; size: number }>(
  arquivos: ArquivosDoAssistente<A>,
  novos: Array<ArquivoSemTipo<A>>,
): { arquivos: ArquivosDoAssistente<A>; repetidos: A[] } {
  let atual = arquivos
  const repetidos: A[] = []
  for (const novo of novos) {
    if (arquivoJaNaLista(arquivosAnexados(atual), novo.arquivo)) {
      repetidos.push(novo.arquivo)
      continue
    }
    atual = { ...atual, semTipo: [...atual.semTipo, novo] }
    const destino = tipoPeloNome(novo.arquivo.name)
    if (destino) atual = moverArquivo(atual, novo.id, destino)
  }
  return { arquivos: atual, repetidos }
}

/**
 * A leitura chegou: o arquivo sem tipo vai para o que o título diz, e a data e
 * a espécie completam a linha. O que já tem tipo não muda de lugar sozinho: o
 * aviso embaixo dele oferece mover.
 */
export function comLeitura<A extends { name: string; size: number }>(
  arquivos: ArquivosDoAssistente<A>,
  id: string,
  leitura: LeituraDoDocumento,
): ArquivosDoAssistente<A> {
  const destino = leitura.tipo ?? (leitura.especie ? "Outras" : null)
  if (arquivos.semTipo.some((item) => item.id === id)) {
    return destino ? moverArquivo(arquivos, id, destino, leitura) : arquivos
  }
  return {
    ...arquivos,
    versoes: comDataLida(arquivos.versoes, id, leitura),
    outras: comPecaLida(arquivos.outras, id, leitura),
  }
}

/** A data lida vai para a versão ainda sem data; a que a pessoa informou fica. */
export function comDataLida<T extends { id: string; datadoEm: string }>(
  lidas: Partial<Record<TipoDocumento, T[]>>,
  id: string,
  leitura: LeituraDoDocumento,
): Partial<Record<TipoDocumento, T[]>> {
  const data = leitura.data?.valor
  if (!data) return lidas
  const novas: Partial<Record<TipoDocumento, T[]>> = {}
  let mudou = false
  for (const [tipo, lista] of Object.entries(lidas) as Array<[TipoDocumento, T[]]>) {
    novas[tipo] = lista.map((versao) => {
      if (versao.id !== id || versao.datadoEm !== "") return versao
      mudou = true
      return { ...versao, datadoEm: data }
    })
  }
  return mudou ? novas : lidas
}

/**
 * A peça lida: a data vai se ela está sem data, e a espécie do texto vale
 * sobre a do nome do arquivo, enquanto a pessoa não escolheu outra.
 */
export function comPecaLida<A extends { name: string; size: number }>(
  pecas: Array<PecaNoAssistente<A>>,
  id: string,
  leitura: LeituraDoDocumento,
): Array<PecaNoAssistente<A>> {
  let mudou = false
  const novas = pecas.map((peca) => {
    if (peca.id !== id) return peca
    const datadaEm = peca.datadaEm === "" && leitura.data ? leitura.data.valor : peca.datadaEm
    const especie = !peca.especieDaPessoa && leitura.especie ? leitura.especie : peca.especie
    if (datadaEm === peca.datadaEm && especie === peca.especie) return peca
    mudou = true
    return { ...peca, datadaEm, especie }
  })
  return mudou ? novas : pecas
}
