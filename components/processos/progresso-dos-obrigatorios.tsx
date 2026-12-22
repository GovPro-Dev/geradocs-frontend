import { ProgressoSegmentado, type SegmentoDoProgresso } from "@/components/ui"
import type { Processo } from "@/lib/types"

/**
 * "2 de 3 obrigatórios": quanto dos documentos que a modalidade exige já foi
 * concluído (ADR-050 do back-end). É o que explica o status — Em Elaboração
 * diz que começou; isto diz quanto falta.
 *
 * Com a barra, cada documento é um segmento: os obrigatórios em azul e os
 * opcionais da modalidade em cinza, que aparecem mas não contam no percentual
 * (ADR-139 do back-end).
 *
 * A barra tem a largura do texto. Na tabela, com `larguraToda`, os dois ocupam
 * a célula inteira, e a barra fica do mesmo tamanho em todas as linhas.
 *
 * @param documentos os segmentos com o nome de cada documento, quando a tela
 *                   sabe o estado de cada um (o quadro do processo). Sem eles,
 *                   a barra sai das contagens da API (lista e painel).
 */
export function ProgressoDosObrigatorios({
  processo,
  barra = false,
  documentos,
  larguraToda = false,
}: {
  processo: Processo
  barra?: boolean
  documentos?: SegmentoDoProgresso[]
  larguraToda?: boolean
}) {
  const segmentos = documentos ?? segmentosDasContagens(processo)
  const obrigatorios = segmentos.filter((s) => s.obrigatorio)
  if (obrigatorios.length === 0) return null
  const feitos = obrigatorios.filter((s) => s.feito).length
  const opcionais = segmentos.filter((s) => !s.obrigatorio)
  const opcionaisFeitos = opcionais.filter((s) => s.feito).length
  return (
    <span className={`${larguraToda ? "flex w-full" : "inline-flex"} min-w-0 flex-col gap-1`}>
      <span className="text-xs whitespace-nowrap text-text-3">
        {feitos} de {obrigatorios.length} {obrigatorios.length === 1 ? "obrigatório" : "obrigatórios"}
        {barra && opcionais.length > 0 && (
          <span className="text-text-muted">
            {" · "}
            {opcionaisFeitos} de {opcionais.length} {opcionais.length === 1 ? "opcional" : "opcionais"}
          </span>
        )}
      </span>
      {barra && <ProgressoSegmentado segmentos={segmentos} rotulo="Documentos do processo concluídos" largura="w-full" />}
    </span>
  )
}

/** Os segmentos a partir das contagens da API: os feitos primeiro em cada grupo. */
export function segmentosDasContagens(processo: Processo): SegmentoDoProgresso[] {
  const grupo = (contagem: { total: number; concluidos: number } | undefined, obrigatorio: boolean) =>
    Array.from({ length: contagem?.total ?? 0 }, (_, i) => ({
      obrigatorio,
      feito: i < (contagem?.concluidos ?? 0),
    }))
  return [...grupo(processo.obrigatorios, true), ...grupo(processo.opcionais, false)]
}
