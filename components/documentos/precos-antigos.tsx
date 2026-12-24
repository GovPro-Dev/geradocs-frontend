"use client"

import { Button } from "@/components/ui"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import type { SecaoDocumento } from "@/lib/types"

/**
 * A seção da Cotação escrita com preços que já mudaram (§188; ADR-174 do back-end). Só avisa: salvar a seção, com o
 * texto novo ou com o mesmo já conferido, tira o aviso.
 */
export function PrecosAntigosDaSecao({ secao }: { secao: SecaoDocumento }) {
  const somenteLeitura = useSomenteLeitura()
  if (!secao.precosDesatualizados || somenteLeitura) return null
  return (
    <LinhaDeAtencao>
      A pesquisa de preços mudou desde que esta seção foi escrita. Preencha de novo ou confira o texto.
    </LinhaDeAtencao>
  )
}

/** O mesmo aviso na conclusão da Cotação, com o atalho para cada seção. A geração não espera por ele. */
export function SecoesComPrecosAntigos({
  secoes,
  onIrParaSecao,
}: {
  secoes: SecaoDocumento[]
  /** Abre a seção no editor; sem ele, o nome fica só escrito. */
  onIrParaSecao?: (codigo: string) => void
}) {
  const somenteLeitura = useSomenteLeitura()
  const antigas = secoes.filter((secao) => secao.precosDesatualizados)
  if (antigas.length === 0 || somenteLeitura) return null
  return (
    <section aria-label="Seções com preços antigos">
      <LinhaDeAtencao>
        A pesquisa de preços mudou desde que{" "}
        {antigas.length === 1 ? "esta seção foi escrita" : "estas seções foram escritas"}. Preencha de novo ou confira o
        texto.
        <ul className="m-0 mt-1 flex list-none flex-col gap-0.5 p-0">
          {antigas.map((secao) => (
            <li key={secao.id} className="flex flex-wrap items-center justify-between gap-x-3">
              <span className="min-w-0 font-semibold">{secao.titulo}</span>
              {onIrParaSecao && (
                <Button size="sm" variant="ghost" onClick={() => onIrParaSecao(secao.id)}>
                  Ir para a Seção<span className="sr-only">: {secao.titulo}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      </LinhaDeAtencao>
    </section>
  )
}
