import type { AvisoDeCoerencia, DivergenciaDoProcesso, OrigemDaSecao, TipoDocumento } from "@/lib/types"

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * O aviso de coerência que outra linha da lista já diz (decisão 216): a divergência que mostra a mesma frase ou o mesmo
 * valor nesta seção, ou a origem da seção que mudou no mesmo documento de onde o dado saiu.
 *
 * <p>A divergência justificada não esconde nada: ela já foi resolvida, e o dado que saiu continua pedindo ciência. Só
 * a lista muda. No editor da seção, o aviso segue à vista, com "Ciente".
 */
export function coerenciaSemRepeticao(
  tipo: TipoDocumento,
  avisos: readonly AvisoDeCoerencia[],
  divergencias: readonly DivergenciaDoProcesso[],
  origens: readonly OrigemDaSecao[],
): AvisoDeCoerencia[] {
  return avisos.filter((aviso) => {
    const secao = aviso.secao?.codigo
    if (secao === undefined) return true
    const naDivergencia = divergencias.some(
      (divergencia) =>
        !divergencia.justificativa &&
        divergencia.lados.some(
          (lado) =>
            lado.documento === tipo &&
            lado.secao === secao &&
            (igual(lado.frase, aviso.frase) || igual(lado.valor, aviso.antes)),
        ),
    )
    const { origem } = aviso
    const naOrigem =
      origem.tipo === "versao" &&
      origens.some(
        (mudada) =>
          mudada.secao === secao &&
          mudada.documento === origem.documento &&
          // Só o texto de antes à vista prova que a linha da origem mostra o mesmo dado.
          mudada.textoTrazido?.toLowerCase().includes(aviso.antes.trim().toLowerCase()) === true,
      )
    return !naDivergencia && !naOrigem
  })
}
