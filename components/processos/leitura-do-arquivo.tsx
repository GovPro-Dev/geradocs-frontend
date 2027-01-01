"use client"

import { Button, Dropdown } from "@/components/ui"
import { IconInfo } from "@/components/ui/icons"
import {
  avisosDoArquivo,
  type DestinoDoArquivo,
  type EstadoDaLeitura,
} from "@/lib/dominio"
import { MODALIDADE_LABEL, type Modalidade } from "@/lib/types"

/** O que a tela precisa para mostrar e agir sobre a leitura de cada arquivo (§158). */
export interface LeiturasDaLista {
  estados: Record<string, EstadoDaLeitura | undefined>
  /** A modalidade escolhida no primeiro passo, para avisar a citada que difere. */
  vigente: Modalidade | undefined
  onMover: (id: string, destino: DestinoDoArquivo) => void
  onLerDeNovo: (id: string) => void
  /**
   * Na área única (§219): os tipos que o arquivo pode ter. Com ela, a lista não
   * tem envio próprio e cada linha mostra o tipo, para corrigir.
   */
  tiposPara?: (id: string) => Array<{ value: string; label: string }>
}

/**
 * A leitura de um arquivo, embaixo dele: lendo, sem texto, falhou, ou o que o
 * texto diz que pede atenção. Nada aqui trava: é aviso para conferir.
 *
 * @param onde a lista em que o arquivo está
 */
export function LeituraDoArquivo({
  id,
  onde,
  leituras,
}: {
  id: string
  onde: DestinoDoArquivo
  leituras: LeiturasDaLista | undefined
}) {
  const estado = leituras?.estados[id]
  if (!leituras || !estado || estado.estado === "fora") return null
  if (estado.estado === "lendo") {
    return (
      <p role="status" className="m-0 mt-1.5 text-sm text-text-3">
        Lendo o documento...
      </p>
    )
  }
  if (estado.estado === "falhou") {
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-text-3">
        <span>Não foi possível ler este arquivo: {estado.mensagem} Ele entra no processo do mesmo jeito.</span>
        <Button size="sm" variant="ghost" onClick={() => leituras.onLerDeNovo(id)}>
          Ler de Novo
        </Button>
      </div>
    )
  }
  const avisos = avisosDoArquivo(estado.leitura, onde, leituras.vigente)
  if (!avisos.semTexto && !avisos.pareceOutro && !avisos.modalidadeCitada) return null
  return (
    <div className="mt-2 flex flex-col gap-1.5 rounded-md border border-tint-warning-border bg-tint-warning-bg px-3 py-2 text-sm text-tint-warning-fg">
      {avisos.semTexto && (
        <span className="flex items-start gap-1.5">
          <IconInfo size={14} />
          Sem texto para ler, como num PDF digitalizado. Os dados deste arquivo ficam com você.
        </span>
      )}
      {avisos.pareceOutro && (
        <span className="flex flex-wrap items-center gap-2">
          <span>{avisos.pareceOutro.rotulo}</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => leituras.onMover(id, avisos.pareceOutro!.destino)}
          >
            {avisos.pareceOutro.botao}
          </Button>
        </span>
      )}
      {avisos.modalidadeCitada && (
        <span>
          O texto cita {MODALIDADE_LABEL[avisos.modalidadeCitada]}, e a modalidade vigente é{" "}
          {leituras.vigente && MODALIDADE_LABEL[leituras.vigente]}. Se o processo mudou de
          modalidade, está certo; se não, confira a modalidade escolhida.
        </span>
      )}
    </div>
  )
}

/** O tipo do arquivo, na linha dele, para corrigir o que foi reconhecido (§219). */
export function TipoDoArquivo({
  id,
  nome,
  onde,
  leituras,
}: {
  id: string
  nome: string
  onde: DestinoDoArquivo
  leituras: LeiturasDaLista | undefined
}) {
  if (!leituras?.tiposPara) return null
  return (
    <Dropdown
      className="mt-2 max-w-md"
      value={onde}
      ariaLabel={`Tipo de ${nome}`}
      onChange={(destino) => leituras.onMover(id, destino as DestinoDoArquivo)}
      options={leituras.tiposPara(id)}
    />
  )
}
