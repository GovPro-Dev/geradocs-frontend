import type { ItemDaLeituraGuardada, ItemNaAta } from "@/lib/api/ata-client"

/** O que cabe em cada campo do servidor: o texto maior é encurtado por quem confere, nunca cortado calado. */
const LIMITES = [
  ["orgao", "o órgão gerenciador", 255],
  ["numero", "o número da ATA", 60],
  ["objeto", "o objeto da ATA", 500],
] as const

/** As posições que a comparação achou na ATA: a pessoa confere e muda. */
export function marcasIniciais(itens: readonly ItemNaAta[]): Set<number> {
  return new Set(
    itens.flatMap((item, posicao) =>
      item.situacao === "nao_localizado" || item.situacao === "nao_lido" ? [] : [posicao],
    ),
  )
}

/**
 * O que se guarda de cada item. O não comparado e sem marca fica de fora: guardá-lo diria que a ATA não o registra,
 * e ninguém conferiu. O sem marca vai sem quantidade nem preço.
 */
export function itensParaGuardar(itens: readonly ItemNaAta[], marcados: ReadonlySet<number>): ItemDaLeituraGuardada[] {
  return itens.flatMap((item, posicao) => {
    const registrado = marcados.has(posicao)
    if (!registrado && item.situacao === "nao_lido") return []
    return [
      {
        descricao: item.descricao,
        registrado,
        quantidade: registrado ? item.quantidade : null,
        unidade: registrado ? item.unidade : null,
        precoUnitario: registrado ? item.precoUnitario : null,
      },
    ]
  })
}

/** Por que ainda não dá para guardar; nulo quando dá. */
export function oQueFaltaNaLeitura(dados: {
  alternativaId: string
  orgao: string
  numero: string
  objeto: string
}): string | null {
  if (dados.alternativaId === "") return "Escolha a alternativa de mercado desta ATA."
  if (dados.orgao.trim() === "") return "Informe o órgão gerenciador."
  for (const [campo, nome, limite] of LIMITES) {
    const tamanho = dados[campo].trim().length
    if (tamanho > limite) return `Encurte ${nome}: são ${tamanho} caracteres, e cabem ${limite}.`
  }
  return null
}
