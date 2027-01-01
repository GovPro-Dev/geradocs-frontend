"use client"

import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { useToast } from "@/components/shared/providers"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { Button } from "@/components/ui"
import { useManterTextoDaOrigem } from "@/lib/api/hooks"
import { focoNaRolagem } from "@/lib/navegador/foco-na-rolagem"
import type { OrigemDaSecao, SecaoDocumento, TipoDocumento } from "@/lib/types"

/** O dado do processo que saiu ou deixou de valer, como a proposta trocada, avisa sem texto novo (ADR-170 do back-end). */
const SEM_TEXTO = "O dado saiu do processo ou não vale mais para esta seção."

/**
 * A seção trouxe texto de outro documento, e ele mudou depois (§178).
 *
 * <p>Nada é trocado sozinho: a linha mostra o antes e o agora, e quem assina traz de novo ou mantém o texto. O que a
 * IA redigiu depois de ler a origem também avisa: aí se redige de novo ou se mantém. Nenhum aviso trava.
 */
export function MudancasNasOrigens({
  processoId,
  tipo,
  origens,
  secoes,
  semTitulo = false,
  onTrazer,
  onIrParaSecao,
}: {
  processoId: string
  tipo: TipoDocumento
  origens: OrigemDaSecao[]
  /** Na etapa final a lista é do documento inteiro: cada linha diz a seção. */
  secoes?: SecaoDocumento[]
  semTitulo?: boolean
  /** Põe o texto de agora na seção aberta. */
  onTrazer?: (origem: OrigemDaSecao) => void
  /** Abre a seção que recebeu o texto. */
  onIrParaSecao?: (codigo: string) => void
}) {
  const showToast = useToast()
  const somenteLeitura = useSomenteLeitura()
  const manter = useManterTextoDaOrigem(processoId, tipo)
  if (origens.length === 0) return null

  return (
    <section aria-label="Mudanças nas origens" className="flex flex-col gap-2">
      {secoes && !semTitulo && (
        <div>
          <h3 className="m-0 font-display text-base font-bold text-text-1">Origens que Mudaram ({origens.length})</h3>
          <p className="m-0 text-sm text-text-3">Seções escritas a partir de outro documento ou de um dado do processo, que mudou depois.</p>
        </div>
      )}
      {origens.map((origem) => {
        const titulo = secoes?.find((secao) => secao.id === origem.secao)?.titulo
        return (
          <LinhaDeAtencao
            key={`${origem.secao}-${origem.documento}-${origem.secaoDeOrigem}`}
            fraseLonga
            detalhe={{
              rotulo: "Ver a Mudança",
              rotuloAberto: "Fechar",
              conteudo: (
                <dl className="m-0 grid gap-3 text-text-2 sm:grid-cols-2">
                  {origem.textoTrazido && (
                    <Trecho rotulo={origem.lidaPelaIa ? "Quando a IA leu" : "Quando foi trazido"} texto={origem.textoTrazido} />
                  )}
                  <Trecho rotulo="Agora" texto={origem.texto ?? SEM_TEXTO} />
                </dl>
              ),
            }}
            acoes={
              <>
                {onIrParaSecao && (
                  <Button size="sm" variant="ghost" onClick={() => onIrParaSecao(origem.secao)}>
                    Ir para a Seção
                  </Button>
                )}
                {/* O que a IA redigiu a partir da origem não é o texto dela: trazê-lo só o repetiria. Sem texto, não há o que trazer. */}
                {onTrazer && !somenteLeitura && !origem.lidaPelaIa && origem.texto && (
                  <Button size="sm" variant="ghost" onClick={() => onTrazer(origem)}>
                    Trazer de Novo
                  </Button>
                )}
                {!somenteLeitura && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={manter.isPending}
                    onClick={() =>
                      manter.mutate(origem, {
                        onSuccess: () => showToast("Texto mantido. A decisão ficou na trilha do processo."),
                        onError: (erro) => showToast(erro.message),
                      })
                    }
                  >
                    {manter.isPending ? "Registrando..." : "Manter o Texto"}
                  </Button>
                )}
              </>
            }
          >
            <strong>{origem.lidaPelaIa ? "A origem lida pela IA mudou" : "A origem mudou"}</strong>
            {titulo ? ` · ${titulo}` : ""}: “{origem.titulo}” ({origem.rotulo}).
          </LinhaDeAtencao>
        )
      })}
    </section>
  )
}

function Trecho({ rotulo, texto }: { rotulo: string; texto: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs font-semibold tracking-caps text-text-muted uppercase">{rotulo}</dt>
      <dd ref={focoNaRolagem} className="m-0 mt-1 max-h-60 overflow-y-auto text-sm break-words whitespace-pre-line">{texto}</dd>
    </div>
  )
}
