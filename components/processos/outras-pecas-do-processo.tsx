"use client"

import { useId, useState } from "react"

import { Button, DateInput, Dropdown, FormField, Input, Tag, Textarea, ValidationMsg } from "@/components/ui"
import { IconDownload, IconPencil, IconPlus, IconTrash, IconUpload } from "@/components/ui/icons"
import { EspacoDoOrgao } from "@/components/processos/documento-externo"
import {
  OutrasPecasDaLista,
  PendenciaDaIncorporacao,
  type PecaDoAssistente,
} from "@/components/processos/documentos-da-incorporacao"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { baixarOutraPeca } from "@/lib/api/outras-pecas-client"
import {
  useAnexarOutraPeca,
  useCorrigirOutraPeca,
  useEspacoExterno,
  useOutrasPecas,
  useRetirarOutraPeca,
} from "@/lib/api/hooks"
import {
  ESPECIES_DA_PECA,
  problemaDeEspaco,
  problemaNaDataDoDocumento,
  problemaNaPeca,
  problemaNoMotivoDaRetirada,
  problemaNoNomeDaPeca,
  problemaNoNumeroDaPeca,
  tamanhosDasPecas,
} from "@/lib/dominio"
import { LEI_14133_PUBLICADA } from "@/lib/dominio/processo"
import { dataBrasiliaISO, formatarBytes, formatData, formatDataHora } from "@/lib/format"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import type { DadosDaOutraPeca, EspecieDaPeca, OutraPeca } from "@/lib/types"

/**
 * As outras peças dos autos no processo (ADR-141 do back-end): pareceres,
 * despachos, certidões, publicações e qualquer documento que fundamente o
 * processo, guardados como chegaram. Valem para o processo incorporado e para
 * o nativo. Encerrado, o processo só lista e baixa.
 */
export function OutrasPecasDoProcesso({
  processoId,
  entidadeId,
  encerrado,
}: {
  processoId: string
  entidadeId: string
  encerrado: boolean
}) {
  const pecas = useOutrasPecas(processoId)
  const [anexando, setAnexando] = useState(false)
  const ativas = (pecas.data ?? []).filter((peca) => !peca.retirada)

  return (
    <section
      aria-label="Outras Peças dos Autos"
      className="mt-6 rounded-card border border-border bg-surface p-5"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 font-display text-md font-bold text-text-1">
            Outras Peças dos Autos{pecas.data ? ` (${ativas.length})` : ""}
          </h2>
          <p className="m-0 mt-1 text-sm text-text-3">
            Pareceres, despachos, certidões, publicações e qualquer documento que fundamente o processo. Cada peça
            fica guardada como chegou.
          </p>
        </div>
        {!encerrado && !anexando && (
          <Button
            size="sm"
            variant="secondary"
            icon={<IconPlus size={13} strokeWidth={2.5} />}
            onClick={() => setAnexando(true)}
          >
            Anexar Peças
          </Button>
        )}
      </div>

      {pecas.data && (
        <PendenciaDaIncorporacao
          processoId={processoId}
          chave="Outras"
          noProcesso={ativas.map((peca) => peca.nomeDoArquivo)}
        />
      )}

      {anexando && !encerrado && (
        <AnexarPecas processoId={processoId} entidadeId={entidadeId} onFechar={() => setAnexando(false)} />
      )}

      {pecas.isPending ? (
        <LoadingState label="Carregando as peças do processo..." />
      ) : pecas.isError ? (
        <ErrorState
          message={pecas.error instanceof Error ? pecas.error.message : undefined}
          onRetry={() => void pecas.refetch()}
        />
      ) : pecas.data.length === 0 ? (
        !anexando && (
          <p className="m-0 mt-3 rounded-lg border border-dashed border-border px-3.5 py-3 text-sm text-text-muted">
            Nenhuma peça anexada.
          </p>
        )
      ) : (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {pecas.data.map((peca) => (
            <LinhaDaPeca key={peca.id} processoId={processoId} peca={peca} encerrado={encerrado} />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * Anexar várias peças de uma vez: sobem uma a uma, e a que falha fica na
 * lista com a recusa, junto com as seguintes, para tentar de novo. As que
 * subiram saem da lista; a mesma peça de novo o servidor devolve sem gravar.
 */
function AnexarPecas({
  processoId,
  entidadeId,
  onFechar,
}: {
  processoId: string
  entidadeId: string
  onFechar: () => void
}) {
  const showToast = useToast()
  const anexar = useAnexarOutraPeca(processoId)
  const espaco = useEspacoExterno(entidadeId)
  const [pecas, setPecas] = useState<PecaDoAssistente[]>([])
  const [pendente, setPendente] = useState(false)
  const [recusa, setRecusa] = useState<string | null>(null)

  const semEspaco = problemaDeEspaco(tamanhosDasPecas(pecas), espaco.data)
  const problema = pecas.map((peca) => problemaNaPeca(peca)).find((p) => p !== null) ?? null
  const pronto = pecas.length > 0 && problema === null && semEspaco === null && !pendente

  const enviar = async () => {
    setPendente(true)
    setRecusa(null)
    let restantes = pecas
    let enviadas = 0
    for (const peca of pecas) {
      try {
        await anexar.mutateAsync({ arquivo: peca.arquivo, dados: dadosDa(peca) })
        enviadas += 1
        restantes = restantes.filter((item) => item.id !== peca.id)
      } catch (erro) {
        setRecusa(`${peca.arquivo.name}: ${erro instanceof Error ? erro.message : "não foi possível anexar a peça."}`)
        break
      }
    }
    setPecas(restantes)
    setPendente(false)
    if (enviadas > 0) showToast(enviadas === 1 ? "1 peça anexada ao processo." : `${enviadas} peças anexadas ao processo.`)
    if (restantes.length === 0) onFechar()
  }

  return (
    <section aria-label="Anexar peças" className="mb-3 rounded-md border border-border p-3.5">
      <p className="m-0 mb-3 text-sm text-text-3">
        PDF ou DOCX até 20 MB cada. O nome vem do arquivo e pode ser ajustado; a data e o número da peça são
        opcionais e se corrigem depois.
      </p>
      <OutrasPecasDaLista
        pecas={pecas}
        desabilitada={pendente}
        onChange={(lista) => {
          setPecas(lista)
          setRecusa(null)
        }}
      />
      <div className="mt-3">
        <EspacoDoOrgao espaco={espaco.data} problema={semEspaco} />
      </div>
      {recusa && <ValidationMsg type="error" msg={recusa} />}
      <p id="motivo-anexar-pecas" className="sr-only">
        {pecas.length === 0 ? "Escolha ao menos um arquivo." : "Corrija o que está indicado em cada peça."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          icon={<IconUpload size={13} />}
          disabled={!pronto}
          ariaDescribedBy={pronto ? undefined : "motivo-anexar-pecas"}
          onClick={() => void enviar()}
        >
          {pendente
            ? "Anexando..."
            : pecas.length > 1
              ? `Anexar ${pecas.length} Peças`
              : "Anexar Peça"}
        </Button>
        <Button size="sm" variant="ghost" disabled={pendente} onClick={onFechar}>
          Cancelar
        </Button>
      </div>
    </section>
  )
}

/** Os dados como o cliente os envia: os opcionais em branco não vão. */
function dadosDa(peca: { especie: EspecieDaPeca; nome: string; datadaEm: string; peca: string }): DadosDaOutraPeca {
  return {
    especie: peca.especie,
    nome: peca.nome,
    ...(peca.datadaEm ? { datadaEm: peca.datadaEm } : {}),
    ...(peca.peca.trim() ? { peca: peca.peca.trim() } : {}),
  }
}

const opcoesDeEspecie = ESPECIES_DA_PECA.map((especie) => ({
  value: especie,
  label: especie === "Outra" ? "Outra peça" : especie,
}))

/** Uma peça da lista, com baixar, corrigir e retirar; a retirada só mostra quem, quando e por quê. */
function LinhaDaPeca({ processoId, peca, encerrado }: { processoId: string; peca: OutraPeca; encerrado: boolean }) {
  const [modo, setModo] = useState<"ver" | "corrigir" | "retirar">("ver")
  const detalhes = [
    peca.datadaEm ? `datada de ${formatData(peca.datadaEm)}` : null,
    peca.peca ? `peça nº ${peca.peca}` : null,
  ].filter((parte): parte is string => parte !== null)

  return (
    <li
      aria-label={`${peca.especie === "Outra" ? "Peça" : peca.especie}: ${peca.nome}`}
      className="rounded-md border border-border bg-surface px-3.5 py-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone={peca.retirada ? "neutral" : "info"}>{peca.especie === "Outra" ? "Outra peça" : peca.especie}</Tag>
        <span
          className={`min-w-0 flex-1 text-base font-medium break-words ${peca.retirada ? "text-text-muted line-through" : "text-text-1"}`}
        >
          {peca.nome}
        </span>
        {peca.retirada ? (
          <Tag tone="neutral">Retirada</Tag>
        ) : (
          modo === "ver" && (
            <div className="flex flex-wrap gap-2">
              <BaixarPeca processoId={processoId} peca={peca} />
              {!encerrado && (
                <>
                  <button
                    type="button"
                    aria-label={`Corrigir ${peca.nome}`}
                    onClick={() => setModo("corrigir")}
                    className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-text-2"
                  >
                    <IconPencil size={13} strokeWidth={2.5} />
                    Corrigir
                  </button>
                  <button
                    type="button"
                    aria-label={`Retirar ${peca.nome}`}
                    onClick={() => setModo("retirar")}
                    className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-danger"
                  >
                    <IconTrash size={13} strokeWidth={2.5} />
                    Retirar
                  </button>
                </>
              )}
            </div>
          )
        )}
      </div>
      <p className="m-0 mt-1 text-sm break-words text-text-3">
        {peca.retirada
          ? `${peca.nomeDoArquivo} · retirada por ${peca.retirada.por} em ${formatDataHora(peca.retirada.em)}`
          : `${peca.nomeDoArquivo} · ${peca.formato} · ${formatarBytes(peca.tamanho)}${
              detalhes.length > 0 ? ` · ${detalhes.join(" · ")}` : ""
            }`}
      </p>
      {peca.retirada ? (
        <p className="m-0 mt-1 text-sm break-words text-text-3">Motivo: {peca.retirada.motivo}</p>
      ) : (
        <p className="m-0 mt-1 text-xs text-text-muted">
          Anexada por {peca.anexadaPor} em {formatDataHora(peca.anexadaEm)}
          {peca.temTexto ? "" : " · sem texto legível (PDF digitalizado)"}
        </p>
      )}
      {modo === "corrigir" && (
        <CorrigirPeca processoId={processoId} peca={peca} onFechar={() => setModo("ver")} />
      )}
      {modo === "retirar" && <RetirarPeca processoId={processoId} peca={peca} onFechar={() => setModo("ver")} />}
    </li>
  )
}

/** Baixa pela requisição autenticada: uma âncora direta na rota do arquivo daria 401. */
function BaixarPeca({ processoId, peca }: { processoId: string; peca: OutraPeca }) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarOutraPeca(processoId, peca.id)
      salvarArquivo(conteudo, nomeSugerido ?? peca.nomeDoArquivo)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível baixar a peça.")
    } finally {
      setBaixando(false)
    }
  }
  return (
    <button
      type="button"
      disabled={baixando}
      aria-label={`Baixar ${peca.nome}`}
      onClick={() => void baixar()}
      className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
    >
      <IconDownload size={13} strokeWidth={2.5} />
      {baixando ? "Baixando..." : "Baixar"}
    </button>
  )
}

/** Corrige a espécie, o nome, a data e o número; o arquivo não muda. */
function CorrigirPeca({ processoId, peca, onFechar }: { processoId: string; peca: OutraPeca; onFechar: () => void }) {
  const id = useId()
  const showToast = useToast()
  const corrigir = useCorrigirOutraPeca(processoId)
  const [especie, setEspecie] = useState<EspecieDaPeca>(peca.especie)
  const [nome, setNome] = useState(peca.nome)
  const [datadaEm, setDatadaEm] = useState(peca.datadaEm ?? "")
  const [numero, setNumero] = useState(peca.peca ?? "")
  const problemaNoNome = problemaNoNomeDaPeca(nome)
  const problemaNaData = problemaNaDataDoDocumento(datadaEm)
  const problemaNoNumero = problemaNoNumeroDaPeca(numero)
  const pronto = problemaNoNome === null && problemaNaData === null && problemaNoNumero === null && !corrigir.isPending
  const salvar = () =>
    corrigir.mutate(
      { pecaId: peca.id, versao: peca.versao, dados: dadosDa({ especie, nome, datadaEm, peca: numero }) },
      {
        onSuccess: () => {
          showToast("Dados da peça corrigidos.")
          onFechar()
        },
      },
    )
  return (
    <div className="mt-3 rounded-md border border-border p-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
        <FormField label="Espécie" htmlFor={`${id}-especie`} required>
          <Dropdown
            id={`${id}-especie`}
            value={especie}
            onChange={(valor) => setEspecie(valor as EspecieDaPeca)}
            options={opcoesDeEspecie}
          />
        </FormField>
        <FormField label="Nome da Peça" htmlFor={`${id}-nome`} required>
          <Input id={`${id}-nome`} value={nome} onChange={(e) => setNome(e.target.value)} />
          {problemaNoNome && <ValidationMsg type="error" msg={problemaNoNome} />}
        </FormField>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField label="Data da Peça" htmlFor={`${id}-data`}>
          <DateInput
            id={`${id}-data`}
            value={datadaEm}
            onChange={setDatadaEm}
            min={LEI_14133_PUBLICADA}
            max={dataBrasiliaISO()}
          />
          {problemaNaData && <ValidationMsg type="error" msg={problemaNaData} />}
        </FormField>
        <FormField label="Nº da Peça" htmlFor={`${id}-peca`}>
          <Input id={`${id}-peca`} value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Opcional" />
          {problemaNoNumero && <ValidationMsg type="error" msg={problemaNoNumero} />}
        </FormField>
      </div>
      {corrigir.isError && <ValidationMsg type="error" msg={corrigir.error.message} />}
      <p id={`${id}-motivo`} className="sr-only">
        Corrija o que está indicado nos campos.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" disabled={!pronto} ariaDescribedBy={pronto ? undefined : `${id}-motivo`} onClick={salvar}>
          {corrigir.isPending ? "Salvando..." : "Salvar Correção"}
        </Button>
        <Button size="sm" variant="ghost" disabled={corrigir.isPending} onClick={onFechar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

/** Retirar pede o motivo: o arquivo sai e o espaço volta, mas o registro fica na lista e na trilha. */
function RetirarPeca({ processoId, peca, onFechar }: { processoId: string; peca: OutraPeca; onFechar: () => void }) {
  const id = useId()
  const showToast = useToast()
  const retirar = useRetirarOutraPeca(processoId)
  const [motivo, setMotivo] = useState("")
  const [tocado, setTocado] = useState(false)
  const problema = problemaNoMotivoDaRetirada(motivo)
  const pronto = problema === null && !retirar.isPending
  const confirmar = () =>
    retirar.mutate(
      { pecaId: peca.id, versao: peca.versao, motivo },
      {
        onSuccess: () => {
          showToast("Peça retirada do processo. O registro continua na lista.")
          onFechar()
        },
      },
    )
  return (
    <div className="mt-3 rounded-md border border-border p-3.5">
      <p className="m-0 mb-3 text-sm text-text-3">
        O arquivo sai do processo e o espaço do órgão volta. A peça continua listada, com quem retirou, quando e o
        motivo.
      </p>
      <FormField label="Motivo da Retirada" htmlFor={`${id}-motivo`} required>
        <Textarea
          id={`${id}-motivo`}
          rows={3}
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value)
            setTocado(true)
          }}
          placeholder="Ex.: anexada por engano, é de outro processo"
        />
        {tocado && problema && <ValidationMsg type="error" msg={problema} />}
      </FormField>
      {retirar.isError && <ValidationMsg type="error" msg={retirar.error.message} />}
      <p id={`${id}-por-que`} className="sr-only">
        Informe o motivo para retirar.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="danger-soft"
          disabled={!pronto}
          ariaDescribedBy={pronto ? undefined : `${id}-por-que`}
          onClick={confirmar}
        >
          {retirar.isPending ? "Retirando..." : "Retirar Peça"}
        </Button>
        <Button size="sm" variant="ghost" disabled={retirar.isPending} onClick={onFechar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}
