"use client"

import { Button, Dropdown, FileUpload, Tag, ValidationMsg } from "@/components/ui"
import { IconX } from "@/components/ui/icons"
import {
  classeDoBotaoDaLinha,
  DfdsDoIncorporado,
  OutrasPecasDaLista,
  VersoesDoTipo,
} from "@/components/processos/documentos-da-incorporacao"
import type { LeiturasDaLista } from "@/components/processos/leitura-do-arquivo"
import { Lista } from "@/components/shared/lista"
import { CATALOGO, ordenar } from "@/lib/documentos"
import {
  arquivosAnexados,
  destinosPossiveis,
  problemaNoArquivoDoDfd,
  problemaNoArquivoExterno,
  type ArquivosDoAssistente,
  type DestinoDoArquivo,
} from "@/lib/dominio"
import { formatarBytes } from "@/lib/format"
import type { TipoDocumento } from "@/lib/types"

const TODOS_OS_TIPOS = ordenar(Object.keys(CATALOGO) as TipoDocumento[])

/** O nome de cada lista, como a pessoa a escolhe. */
function nomeDoDestino(destino: DestinoDoArquivo): string {
  if (destino === "DFD") return "Documento de Formalização de Demanda (DFD)"
  return destino === "Outras" ? "Outra Peça dos Autos" : CATALOGO[destino].titulo
}

/**
 * Os arquivos do processo incorporado numa área só (§219): a pessoa solta tudo
 * de uma vez, o nome e o título dizem o tipo de cada um, e o que eles não dizem
 * é perguntado. Todo tipo se corrige na linha do arquivo.
 */
export function ArquivosDoIncorporado({
  arquivos,
  cabiveis,
  leituras,
  repetidos,
  onReceber,
  onUsarDeNovo,
  onChange,
}: {
  arquivos: ArquivosDoAssistente<File>
  /** Os tipos da modalidade vigente; os outros entram como histórico. */
  cabiveis: TipoDocumento[]
  leituras: LeiturasDaLista
  /** Os arquivos da última escolha que já estavam anexados. */
  repetidos: File[]
  onReceber: (arquivos: File[]) => void
  /** O mesmo arquivo traz dois documentos: entra outra vez, e a pessoa diz o tipo. */
  onUsarDeNovo: (arquivo: File) => void
  onChange: (mudanca: Partial<ArquivosDoAssistente<File>>) => void
}) {
  const anexados = arquivosAnexados(arquivos)
  const ordem: DestinoDoArquivo[] = [
    "DFD",
    ...cabiveis,
    ...TODOS_OS_TIPOS.filter((tipo) => !cabiveis.includes(tipo)),
    "Outras",
  ]
  const opcoes = (id: string) =>
    destinosPossiveis(arquivos, id, ordem).map((destino) => ({ value: destino, label: nomeDoDestino(destino) }))
  const naArea: LeiturasDaLista = { ...leituras, tiposPara: opcoes }
  const tirarSemTipo = (id: string) => onChange({ semTipo: arquivos.semTipo.filter((item) => item.id !== id) })

  return (
    <div className="flex flex-col gap-4">
      <FileUpload
        file={null}
        onChange={() => undefined}
        onArquivos={onReceber}
        accept=".pdf,.docx,.doc"
        ariaLabel="Arquivos do processo"
        placeholder={
          anexados.length > 0
            ? "Clique ou arraste para acrescentar outros arquivos"
            : "Clique para selecionar todos os arquivos do processo, ou arraste-os aqui"
        }
      />

      {repetidos.map((arquivo) => {
        const onde = anexados.filter((item) => item.arquivo.name === arquivo.name && item.arquivo.size === arquivo.size)
        return (
          <div key={arquivo.name} className="flex flex-wrap items-center gap-2">
            <ValidationMsg type="warn" msg={`"${arquivo.name}" já está anexado e não entrou de novo.`} />
            {onde.length > 0 && onde.every((item) => item.onde !== null) && (
              <Button size="sm" variant="ghost" onClick={() => onUsarDeNovo(arquivo)}>
                Ele Traz Outro Documento
              </Button>
            )}
          </div>
        )
      })}

      {arquivos.semTipo.length > 0 && (
        <section
          aria-label="Escolha o Tipo"
          className="rounded-card border border-tint-warning-border bg-surface p-4"
        >
          <h3 className="m-0 font-display text-base font-bold text-text-1">Escolha o Tipo</h3>
          <p className="m-0 mt-1 mb-3 text-sm text-text-3">
            {arquivos.semTipo.length === 1
              ? "Não deu para reconhecer este arquivo. Diga o que ele é para continuar."
              : `Não deu para reconhecer estes ${arquivos.semTipo.length} arquivos. Diga o que cada um é para continuar.`}
          </p>
          <Lista dentro>
            {arquivos.semTipo.map(({ id, arquivo }) => {
              const problema = problemaNoArquivoDoDfd(arquivo) && problemaNoArquivoExterno(arquivo)
              const estado = leituras.estados[id]?.estado
              return (
                <li key={id} aria-label={`Sem tipo: ${arquivo.name}`}>
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-base font-medium break-words text-text-1">{arquivo.name}</span>
                    <button
                      type="button"
                      aria-label={`Remover ${arquivo.name}`}
                      onClick={() => tirarSemTipo(id)}
                      className={classeDoBotaoDaLinha}
                    >
                      <IconX size={14} strokeWidth={2.5} />
                    </button>
                  </div>
                  {problema ? (
                    <ValidationMsg type="error" msg={problema} />
                  ) : (
                    <>
                      <p role="status" className="m-0 mt-1 text-sm text-text-3">
                        {estado === "lendo" ? "Lendo o título do documento..." : formatarBytes(arquivo.size)}
                      </p>
                      <Dropdown
                        className="mt-2 max-w-md"
                        value=""
                        ariaLabel={`Tipo de ${arquivo.name}`}
                        placeholder="Que documento é este?"
                        onChange={(destino) => leituras.onMover(id, destino as DestinoDoArquivo)}
                        options={opcoes(id)}
                      />
                    </>
                  )}
                </li>
              )
            })}
          </Lista>
        </section>
      )}

      {arquivos.dfds.length > 0 && (
        <Grupo rotulo="DFD" titulo={nomeDoDestino("DFD")}>
          <DfdsDoIncorporado dfds={arquivos.dfds} onChange={(dfds) => onChange({ dfds })} leituras={naArea} />
        </Grupo>
      )}
      {ordem.map((tipo) => {
        if (tipo === "DFD" || tipo === "Outras") return null
        const lista = arquivos.versoes[tipo] ?? []
        if (lista.length === 0) return null
        return (
          <Grupo
            key={tipo}
            rotulo={CATALOGO[tipo].titulo}
            titulo={CATALOGO[tipo].titulo}
            fora={!cabiveis.includes(tipo)}
          >
            <VersoesDoTipo
              tipo={tipo}
              versoes={lista}
              porTipo={arquivos.versoes}
              onChange={(nova) => onChange({ versoes: { ...arquivos.versoes, [tipo]: nova } })}
              leituras={naArea}
            />
          </Grupo>
        )
      })}
      {arquivos.outras.length > 0 && (
        <Grupo rotulo="Outras Peças dos Autos" titulo="Outras Peças dos Autos">
          <OutrasPecasDaLista pecas={arquivos.outras} onChange={(outras) => onChange({ outras })} leituras={naArea} />
        </Grupo>
      )}
    </div>
  )
}

function Grupo({
  rotulo,
  titulo,
  fora = false,
  children,
}: {
  rotulo: string
  titulo: string
  /** De outra modalidade: fica como histórico e não conta no progresso. */
  fora?: boolean
  children: React.ReactNode
}) {
  return (
    <section aria-label={rotulo} className="rounded-card border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="m-0 font-display text-base font-bold text-text-1">{titulo}</h3>
        {fora && <Tag tone="neutral">Fora da modalidade vigente</Tag>}
      </div>
      {fora && (
        <p className="m-0 mb-3 text-sm text-text-3">Entra como histórico do processo e não conta no progresso.</p>
      )}
      {children}
    </section>
  )
}
