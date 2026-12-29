import type {
  EscolhasDoEdital,
  HipoteseDoCredenciamento,
  ModoDeDisputa,
} from "@/lib/api/escolhas-do-edital-client"
import type { Modalidade, TipoDocumento } from "@/lib/types"

/** O formulário das escolhas, com cada campo como a tela o mostra; vazio é "ainda não decidido". */
export type CamposDasEscolhas = Record<keyof EscolhasDoEdital, string>

export const HIPOTESES: Record<HipoteseDoCredenciamento, string> = {
  paralela: "Paralela e não excludente (Art. 79, I)",
  terceiros: "Seleção a critério de terceiros (Art. 79, II)",
  mercados_fluidos: "Mercados fluidos (Art. 79, III)",
}

export const MODOS_DE_DISPUTA: Record<ModoDeDisputa, string> = {
  aberto: "Aberto",
  fechado: "Fechado",
  aberto_e_fechado: "Aberto e Fechado",
  fechado_e_aberto: "Fechado e Aberto",
}

const simOuNao = (valor: boolean | null) => (valor === null ? "" : valor ? "sim" : "nao")
const deSimOuNao = (texto: string) => (texto === "" ? null : texto === "sim")
const ouNulo = (texto: string) => texto.trim() || null

export function camposDasEscolhas(escolhas: EscolhasDoEdital): CamposDasEscolhas {
  return {
    hipotese: escolhas.hipotese ?? "",
    modoDeDisputa: escolhas.modoDeDisputa ?? "",
    intervaloEntreLances: escolhas.intervaloEntreLances ?? "",
    plataforma: escolhas.plataforma ?? "",
    // "Não publicar" é o sigilo, que tem o campo próprio com a justificativa.
    orcamentoPublico: escolhas.orcamentoPublico ? "sim" : "",
    registroDePrecos: simOuNao(escolhas.registroDePrecos),
    vigenciaDaAta: escolhas.vigenciaDaAta === null ? "" : String(escolhas.vigenciaDaAta),
    renovaQuantitativo: simOuNao(escolhas.renovaQuantitativo),
    aceitaAdesao: simOuNao(escolhas.aceitaAdesao),
    quantidadeMinima: escolhas.quantidadeMinima ?? "",
  }
}

/** Sem registro de preços não há regra de ata, e no modo fechado não há lance: o que ficou digitado não é gravado. */
export function escolhasDosCampos(campos: CamposDasEscolhas): EscolhasDoEdital {
  const semAta = campos.registroDePrecos === "nao"
  return {
    hipotese: (campos.hipotese || null) as HipoteseDoCredenciamento | null,
    modoDeDisputa: (campos.modoDeDisputa || null) as ModoDeDisputa | null,
    intervaloEntreLances: campos.modoDeDisputa === "fechado" ? null : ouNulo(campos.intervaloEntreLances),
    plataforma: ouNulo(campos.plataforma),
    orcamentoPublico: deSimOuNao(campos.orcamentoPublico),
    registroDePrecos: deSimOuNao(campos.registroDePrecos),
    vigenciaDaAta: semAta || campos.vigenciaDaAta === "" ? null : Number(campos.vigenciaDaAta),
    renovaQuantitativo: semAta ? null : deSimOuNao(campos.renovaQuantitativo),
    aceitaAdesao: semAta ? null : deSimOuNao(campos.aceitaAdesao),
    quantidadeMinima: semAta ? null : ouNulo(campos.quantidadeMinima),
  }
}

const LIMITES = [
  ["intervaloEntreLances", "O intervalo entre lances", 60],
  ["plataforma", "O nome da plataforma", 120],
  ["quantidadeMinima", "A quantidade mínima", 200],
] as const

/** Por que ainda não dá para gravar; nulo quando dá. */
export function oQueImpedeGravar(campos: CamposDasEscolhas): string | null {
  const longo = LIMITES.find(([campo, , limite]) => campos[campo].trim().length > limite)
  return longo ? `${longo[1]} vai até ${longo[2]} caracteres.` : null
}

/** A contratação tem disputa por lances ou propostas: licitação, ou dispensa com aviso (Art. 75, § 3º). */
export function temDisputa(modalidade: Modalidade, documentos: readonly TipoDocumento[]): boolean {
  return (
    modalidade === "Pregão Eletrônico" ||
    modalidade === "Concorrência" ||
    modalidade === "Diálogo Competitivo" ||
    (modalidade === "Dispensa Art. 75" && documentos.includes("Aviso"))
  )
}

const admite = (valor: boolean | null, assunto: string) =>
  valor === null ? null : `${assunto} ${valor ? "admitida" : "não admitida"}`

/** O que já foi decidido, em frases curtas, para a linha de resumo. */
export function resumoDasEscolhas(escolhas: EscolhasDoEdital): string[] {
  const meses = escolhas.vigenciaDaAta
  return [
    escolhas.hipotese && `Hipótese do credenciamento: ${HIPOTESES[escolhas.hipotese]}`,
    escolhas.modoDeDisputa && `Disputa: ${MODOS_DE_DISPUTA[escolhas.modoDeDisputa].toLowerCase()}`,
    escolhas.intervaloEntreLances && `Intervalo entre lances: ${escolhas.intervaloEntreLances}`,
    escolhas.plataforma && `Plataforma: ${escolhas.plataforma}`,
    escolhas.orcamentoPublico && "Orçamento publicado no edital",
    escolhas.registroDePrecos === null ? null : escolhas.registroDePrecos ? "Com registro de preços" : "Sem registro de preços",
    meses && `Ata de ${meses} ${meses === 1 ? "mês" : "meses"}`,
    admite(escolhas.renovaQuantitativo, "Renovação do quantitativo"),
    admite(escolhas.aceitaAdesao, "Adesão de outros órgãos"),
    escolhas.quantidadeMinima && `Quantidade mínima: ${escolhas.quantidadeMinima}`,
  ].filter((frase): frase is string => Boolean(frase))
}
