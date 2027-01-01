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
  orgao: string
  numero: string
  objeto: string
}): string | null {
  if (dados.orgao.trim() === "") return "Informe o órgão gerenciador."
  for (const [campo, nome, limite] of LIMITES) {
    const tamanho = dados[campo].trim().length
    if (tamanho > limite) return `Encurte ${nome}: são ${tamanho} caracteres, e cabem ${limite}.`
  }
  return null
}

/** Os tamanhos que o servidor aceita no nome e na fonte da alternativa de mercado. */
const NOME_DA_ALTERNATIVA = 160
const encurtado = (texto: string, limite: number) => (texto.length > limite ? `${texto.slice(0, limite - 3).trimEnd()}...` : texto)

/**
 * A alternativa de mercado que a leitura da ATA cria sozinha (decisão 217): só o que a pessoa conferiu no formulário.
 * Ela não entra escolhida, porque a escolha vem depois de comparar.
 */
export function alternativaDaAta(dados: { orgao: string; numero: string; objeto: string; vigencia: string }) {
  const orgao = dados.orgao.trim()
  const ata = ["Ata de Registro de Preços", dados.numero.trim()].filter(Boolean).join(" ")
  const objeto = dados.objeto.trim().replace(/\.+$/, "")
  return {
    nome: encurtado(`Adesão à ${ata}: ${orgao}`, NOME_DA_ALTERNATIVA),
    descricao: [
      `Aderir à ${ata}, gerenciada por ${orgao}${dados.vigencia ? `, vigente até ${dados.vigencia}` : ""}.`,
      objeto ? `Objeto registrado: ${objeto}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
    vantagens: "",
    limitacoes: "",
    fonte: `${ata}, ${orgao}`,
    selecionada: false,
  }
}
