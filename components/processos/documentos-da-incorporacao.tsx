"use client"

import { useId, useState, type ReactNode } from "react"

import { Button, DateInput, Dropdown, FileUpload, FormField, InfoBanner, Input, Tag, ValidationMsg } from "@/components/ui"
import { IconChevronDown, IconX } from "@/components/ui/icons"
import { LeituraDoArquivo, TipoDoArquivo, type LeiturasDaLista } from "@/components/processos/leitura-do-arquivo"
import {
  arquivoJaNaLista,
  datasContradizemAOrdem,
  ESPECIES_DA_PECA,
  pecaDoArquivo,
  moverVersao,
  ordenarPelaData,
  problemaNaDataDoDocumento,
  problemaNoArquivoDoDfd,
  problemaNoArquivoExterno,
  problemaNoAutorExterno,
  problemaNoNomeDaPeca,
  problemaNoNumeroDaPeca,
  tipoComOMesmoArquivo,
  type ChaveDoEnvio,
  type PecaNoAssistente,
  type VersaoNoAssistente,
  type VersoesPorTipo,
} from "@/lib/dominio"
import { Lista } from "@/components/shared/lista"
import { PendenciaDoBloco } from "@/components/shared/bloco-recolhivel"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { LEI_14133_PUBLICADA } from "@/lib/dominio/processo"
import { doTipo } from "@/lib/documentos"
import { dataBrasiliaISO, formatarBytes, formatData } from "@/lib/format"
import {
  dispensarPendencia,
  nomesQueFaltam,
  usePendenciasDaIncorporacao,
} from "@/lib/navegador/pendencias-da-incorporacao"
import type { EspecieDaPeca, TipoDocumento } from "@/lib/types"

/**
 * Os documentos do processo incorporado (§154): cada tipo aceita vários
 * arquivos, um por versão, na ordem que a pessoa define; o último é o vigente.
 * O DFD é à parte: cada arquivo vira um DFD do processo.
 */

/** Uma versão escolhida no assistente, com o arquivo de verdade, que é o que sobe. */
export type VersaoDoAssistente = VersaoNoAssistente<File>

/** Uma outra peça dos autos escolhida na tela, com o arquivo de verdade. */
export type PecaDoAssistente = PecaNoAssistente<File>

/** Um DFD escolhido no assistente. */
export interface DfdDoAssistente {
  id: string
  arquivo: File
}

let sequencia = 0

/** Identifica a linha enquanto ela sobe e desce; só da tela. */
export function novoId(): string {
  sequencia += 1
  return `arquivo-${sequencia}`
}

/** O aviso dos arquivos que não entraram por já estarem na lista. */
function avisoDeRepetidos(nomes: string[], onde: string): string | null {
  if (nomes.length === 0) return null
  const quais = nomes.map((nome) => `"${nome}"`).join(", ")
  return nomes.length === 1
    ? `${quais} já está ${onde} e não entrou de novo.`
    : `${quais} já estão ${onde} e não entraram de novo.`
}

export const classeDoBotaoDaLinha =
  "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-border bg-surface text-text-3 disabled:cursor-default disabled:opacity-40"

/**
 * Os dados opcionais de um arquivo. Na área única (§219) eles ficam atrás de um
 * botão, com o que já se sabe à vista; com problema num deles, abrem sozinhos.
 */
function DadosOpcionais({
  recolher,
  nome,
  data,
  peca,
  autor = "",
  comProblema,
  rotulo,
  children,
}: {
  recolher: boolean
  nome: string
  data: string
  peca: string
  autor?: string
  comProblema: boolean
  rotulo: string
  children: ReactNode
}) {
  const id = useId()
  const [abertos, setAbertos] = useState(false)
  if (!recolher) return children
  const visiveis = abertos || comProblema
  const resumo = [
    /^\d{4}-\d{2}-\d{2}$/.test(data) ? `De ${formatData(data)}` : "Sem data",
    ...(autor.trim() ? [autor.trim()] : []),
    ...(peca.trim() ? [`peça ${peca.trim()}`] : []),
  ].join(" · ")
  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2 text-sm text-text-3">
        <span>{resumo}</span>
        {!comProblema && (
          <button
            type="button"
            aria-expanded={visiveis}
            aria-controls={id}
            onClick={() => setAbertos(!abertos)}
            className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
          >
            {abertos ? "Fechar" : rotulo}
            <span className="sr-only"> de {nome}</span>
          </button>
        )}
      </div>
      <div id={id} hidden={!visiveis}>
        {children}
      </div>
    </div>
  )
}

/**
 * As versões de um tipo: a lista em ordem, com os dados de cada arquivo, e a
 * área para acrescentar os seguintes.
 *
 * @param porTipo as versões de todos os tipos, para avisar o arquivo repetido em outro tipo
 */
export function VersoesDoTipo({
  tipo,
  versoes,
  porTipo,
  onChange,
  leituras,
}: {
  tipo: TipoDocumento
  versoes: VersaoDoAssistente[]
  porTipo: VersoesPorTipo
  onChange: (versoes: VersaoDoAssistente[]) => void
  /** A leitura de cada arquivo (§158), só no assistente de incorporação. */
  leituras?: LeiturasDaLista
}) {
  const id = useId()
  const [repetidos, setRepetidos] = useState<string[]>([])

  const acrescentar = (arquivos: File[]) => {
    const novas = [...versoes]
    const fora: string[] = []
    for (const arquivo of arquivos) {
      // O mesmo arquivo duas vezes no mesmo tipo seria a mesma revisão: o
      // servidor devolveria a que já existe (ADR-133 do back-end).
      if (arquivoJaNaLista(novas, arquivo)) {
        fora.push(arquivo.name)
        continue
      }
      novas.push({ id: novoId(), arquivo, autor: "", datadoEm: "", peca: "" })
    }
    setRepetidos(fora)
    onChange(novas)
  }
  const mudar = (indice: number, mudanca: Partial<VersaoDoAssistente>) =>
    onChange(versoes.map((versao, i) => (i === indice ? { ...versao, ...mudanca } : versao)))
  const remover = (indice: number) => {
    setRepetidos([])
    onChange(versoes.filter((_, i) => i !== indice))
  }
  const foraDeOrdem = datasContradizemAOrdem(versoes)
  const repetido = avisoDeRepetidos(repetidos, `na lista ${doTipo(tipo)}`)
  // Na área única, quem recebe os arquivos é ela (§219).
  const naArea = leituras?.tiposPara !== undefined

  return (
    <div className="flex flex-col gap-2.5">
      {versoes.length > 0 && (
        <>
          <p className="m-0 text-sm text-text-3">
            {versoes.length === 1
              ? naArea
                ? "A versão que o processo tem hoje."
                : "A versão que o processo tem hoje. Outras versões, retificações ou anteriores, entram abaixo."
              : "Da mais antiga à mais nova: a última é a vigente. Use as setas para acertar a ordem."}
          </p>
          <Lista como="ol" dentro>
            {versoes.map((versao, i) => {
              const linha = `${id}-${versao.id}`
              const vigente = i === versoes.length - 1
              const problemaNoArquivo = problemaNoArquivoExterno(versao.arquivo)
              const outroTipo = tipoComOMesmoArquivo(porTipo, tipo, versao.arquivo)
              const problemaNoAutor = problemaNoAutorExterno(versao.autor)
              const problemaNaData = problemaNaDataDoDocumento(versao.datadoEm)
              const problemaNaPeca = problemaNoNumeroDaPeca(versao.peca)
              return (
                <li
                  key={versao.id}
                  aria-label={`${tipo}, versão ${i + 1} de ${versoes.length}: ${versao.arquivo.name}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-text-muted">{i + 1}.</span>
                    <span className="min-w-0 flex-1 text-base font-medium break-words text-text-1">
                      {versao.arquivo.name}
                    </span>
                    {vigente && versoes.length > 1 && <Tag tone="info">Vigente</Tag>}
                    <button
                      type="button"
                      aria-label={`Subir ${versao.arquivo.name}`}
                      disabled={i === 0}
                      onClick={() => onChange(moverVersao(versoes, i, -1))}
                      className={classeDoBotaoDaLinha}
                    >
                      <span className="flex rotate-180">
                        <IconChevronDown size={14} strokeWidth={2.5} />
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Descer ${versao.arquivo.name}`}
                      disabled={vigente}
                      onClick={() => onChange(moverVersao(versoes, i, 1))}
                      className={classeDoBotaoDaLinha}
                    >
                      <IconChevronDown size={14} strokeWidth={2.5} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover ${versao.arquivo.name}`}
                      onClick={() => remover(i)}
                      className={classeDoBotaoDaLinha}
                    >
                      <IconX size={14} strokeWidth={2.5} />
                    </button>
                  </div>
                  {problemaNoArquivo ? (
                    <ValidationMsg type="error" msg={problemaNoArquivo} />
                  ) : (
                    <p className="m-0 mt-1 text-sm text-text-3">{formatarBytes(versao.arquivo.size)}</p>
                  )}
                  <LeituraDoArquivo id={versao.id} onde={tipo} leituras={leituras} />
                  {outroTipo && (
                    <ValidationMsg
                      type="warn"
                      msg={`O mesmo arquivo está também em ${outroTipo}. Confira se é o documento certo.`}
                    />
                  )}
                  <TipoDoArquivo id={versao.id} nome={versao.arquivo.name} onde={tipo} leituras={leituras} />
                  <DadosOpcionais
                    recolher={naArea}
                    nome={versao.arquivo.name}
                    data={versao.datadoEm}
                    autor={versao.autor}
                    peca={versao.peca}
                    comProblema={(problemaNoAutor ?? problemaNaData ?? problemaNaPeca) !== null}
                    rotulo="Informar Data, Autor e Nº"
                  >
                  <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <FormField label="Quem Elaborou" htmlFor={`${linha}-autor`}>
                      <Input
                        id={`${linha}-autor`}
                        value={versao.autor}
                        onChange={(e) => mudar(i, { autor: e.target.value })}
                        placeholder="Opcional"
                      />
                      {problemaNoAutor && <ValidationMsg type="error" msg={problemaNoAutor} />}
                    </FormField>
                    <FormField label="Data do Documento" htmlFor={`${linha}-data`}>
                      <DateInput
                        id={`${linha}-data`}
                        value={versao.datadoEm}
                        onChange={(datadoEm) => mudar(i, { datadoEm })}
                        min={LEI_14133_PUBLICADA}
                        max={dataBrasiliaISO()}
                      />
                      {problemaNaData && <ValidationMsg type="error" msg={problemaNaData} />}
                    </FormField>
                    <FormField label="Nº da Peça" htmlFor={`${linha}-peca`}>
                      <Input
                        id={`${linha}-peca`}
                        value={versao.peca}
                        onChange={(e) => mudar(i, { peca: e.target.value })}
                        placeholder="Opcional"
                      />
                      {problemaNaPeca && <ValidationMsg type="error" msg={problemaNaPeca} />}
                    </FormField>
                  </div>
                  </DadosOpcionais>
                </li>
              )
            })}
          </Lista>
          {foraDeOrdem && (
            <InfoBanner tone="warning">
              <span className="block">
                As datas informadas não seguem a ordem da lista. A última da lista vira a versão vigente.
              </span>
              <span className="mt-2 block">
                <Button size="sm" variant="secondary" onClick={() => onChange(ordenarPelaData(versoes))}>
                  Ordenar pela Data
                </Button>
              </span>
            </InfoBanner>
          )}
        </>
      )}
      {!naArea && (
      <FileUpload
        file={null}
        onChange={() => undefined}
        onArquivos={acrescentar}
        ariaLabel={`Arquivos ${doTipo(tipo)}`}
        placeholder={
          versoes.length > 0
            ? `Clique ou arraste para acrescentar outra versão ${doTipo(tipo)}`
            : `Clique para selecionar os arquivos ${doTipo(tipo)}, ou arraste as versões aqui`
        }
      />
      )}
      {repetido && <ValidationMsg type="warn" msg={repetido} />}
    </div>
  )
}

/**
 * Os DFDs do processo: cada arquivo vira um DFD, na secretaria requisitante
 * e com o nome do arquivo, como o DFD que o assistente sempre anexou.
 */
export function DfdsDoIncorporado({
  dfds,
  onChange,
  leituras,
}: {
  dfds: DfdDoAssistente[]
  onChange: (dfds: DfdDoAssistente[]) => void
  leituras?: LeiturasDaLista
}) {
  const [repetidos, setRepetidos] = useState<string[]>([])
  const acrescentar = (arquivos: File[]) => {
    const novos = [...dfds]
    const fora: string[] = []
    for (const arquivo of arquivos) {
      if (arquivoJaNaLista(novos, arquivo)) {
        fora.push(arquivo.name)
        continue
      }
      novos.push({ id: novoId(), arquivo })
    }
    setRepetidos(fora)
    onChange(novos)
  }
  const repetido = avisoDeRepetidos(repetidos, "entre os DFDs")
  const naArea = leituras?.tiposPara !== undefined
  return (
    <div className="flex flex-col gap-2.5">
      {dfds.length > 0 && (
        <Lista dentro>
          {dfds.map((dfd) => {
            const problema = problemaNoArquivoDoDfd(dfd.arquivo)
            return (
              <li
                key={dfd.id}
                aria-label={`DFD: ${dfd.arquivo.name}`}
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-base font-medium break-words text-text-1">
                    {dfd.arquivo.name}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover ${dfd.arquivo.name}`}
                    onClick={() => {
                      setRepetidos([])
                      onChange(dfds.filter((item) => item.id !== dfd.id))
                    }}
                    className={classeDoBotaoDaLinha}
                  >
                    <IconX size={14} strokeWidth={2.5} />
                  </button>
                </div>
                {problema ? (
                  <ValidationMsg type="error" msg={problema} />
                ) : (
                  <p className="m-0 mt-1 text-sm text-text-3">{formatarBytes(dfd.arquivo.size)}</p>
                )}
                <LeituraDoArquivo id={dfd.id} onde="DFD" leituras={leituras} />
                <TipoDoArquivo id={dfd.id} nome={dfd.arquivo.name} onde="DFD" leituras={leituras} />
              </li>
            )
          })}
        </Lista>
      )}
      {!naArea && (
      <FileUpload
        file={null}
        onChange={() => undefined}
        onArquivos={acrescentar}
        accept=".pdf,.docx,.doc"
        ariaLabel="Arquivos do DFD"
        placeholder={
          dfds.length > 0
            ? "Clique ou arraste para acrescentar outro DFD"
            : "Clique para selecionar os DFDs do processo, ou arraste os arquivos aqui"
        }
      />
      )}
      {repetido && <ValidationMsg type="warn" msg={repetido} />}
    </div>
  )
}

const opcoesDeEspecie = ESPECIES_DA_PECA.map((especie) => ({
  value: especie,
  label: especie === "Outra" ? "Outra peça" : especie,
}))

/**
 * As outras peças dos autos escolhidas (ADR-141 do back-end): cada arquivo é
 * uma peça independente, sem versões. O nome vem do arquivo e a espécie do
 * nome; a pessoa confere. A data e o número da peça são opcionais.
 */
export function OutrasPecasDaLista({
  pecas,
  onChange,
  desabilitada = false,
  leituras,
}: {
  pecas: PecaDoAssistente[]
  onChange: (pecas: PecaDoAssistente[]) => void
  /** Enquanto as peças sobem, nada muda na lista. */
  desabilitada?: boolean
  /** A leitura de cada arquivo (§158), só no assistente de incorporação. */
  leituras?: LeiturasDaLista
}) {
  const id = useId()
  const [repetidos, setRepetidos] = useState<string[]>([])
  const acrescentar = (arquivos: File[]) => {
    const novas = [...pecas]
    const fora: string[] = []
    for (const arquivo of arquivos) {
      // O mesmo arquivo duas vezes seria a mesma peça: o servidor recusaria a segunda.
      if (arquivoJaNaLista(novas, arquivo)) {
        fora.push(arquivo.name)
        continue
      }
      novas.push(pecaDoArquivo(novoId(), arquivo))
    }
    setRepetidos(fora)
    onChange(novas)
  }
  const mudar = (indice: number, mudanca: Partial<PecaDoAssistente>) =>
    onChange(pecas.map((peca, i) => (i === indice ? { ...peca, ...mudanca } : peca)))
  const repetido = avisoDeRepetidos(repetidos, "entre as peças")
  const naArea = leituras?.tiposPara !== undefined
  return (
    <div className="flex flex-col gap-2.5">
      {pecas.length > 0 && (
        <Lista dentro>
          {pecas.map((peca, i) => {
            const linha = `${id}-${peca.id}`
            const problemaNoArquivo = problemaNoArquivoExterno(peca.arquivo)
            const problemaNoNome = problemaNoNomeDaPeca(peca.nome)
            const problemaNaData = problemaNaDataDoDocumento(peca.datadaEm)
            const problemaNaPeca = problemaNoNumeroDaPeca(peca.peca)
            return (
              <li
                key={peca.id}
                aria-label={`Peça: ${peca.arquivo.name}`}
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-base font-medium break-words text-text-1">
                    {peca.arquivo.name}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover ${peca.arquivo.name}`}
                    disabled={desabilitada}
                    onClick={() => {
                      setRepetidos([])
                      onChange(pecas.filter((item) => item.id !== peca.id))
                    }}
                    className={classeDoBotaoDaLinha}
                  >
                    <IconX size={14} strokeWidth={2.5} />
                  </button>
                </div>
                {problemaNoArquivo ? (
                  <ValidationMsg type="error" msg={problemaNoArquivo} />
                ) : (
                  <p className="m-0 mt-1 text-sm text-text-3">{formatarBytes(peca.arquivo.size)}</p>
                )}
                <LeituraDoArquivo id={peca.id} onde="Outras" leituras={leituras} />
                <TipoDoArquivo id={peca.id} nome={peca.arquivo.name} onde="Outras" leituras={leituras} />
                <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
                  <FormField label="Espécie" htmlFor={`${linha}-especie`} required>
                    <Dropdown
                      id={`${linha}-especie`}
                      value={peca.especie}
                      onChange={(valor) => mudar(i, { especie: valor as EspecieDaPeca, especieDaPessoa: true })}
                      options={opcoesDeEspecie}
                    />
                  </FormField>
                  <FormField label="Nome da Peça" htmlFor={`${linha}-nome`} required>
                    <Input
                      id={`${linha}-nome`}
                      value={peca.nome}
                      onChange={(e) => mudar(i, { nome: e.target.value })}
                      placeholder="Ex.: Parecer jurídico sobre o edital"
                    />
                    {problemaNoNome && <ValidationMsg type="error" msg={problemaNoNome} />}
                  </FormField>
                </div>
                <DadosOpcionais
                  recolher={naArea}
                  nome={peca.arquivo.name}
                  data={peca.datadaEm}
                  peca={peca.peca}
                  comProblema={(problemaNaData ?? problemaNaPeca) !== null}
                  rotulo="Informar Data e Nº"
                >
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField label="Data da Peça" htmlFor={`${linha}-data`}>
                    <DateInput
                      id={`${linha}-data`}
                      value={peca.datadaEm}
                      onChange={(datadaEm) => mudar(i, { datadaEm })}
                      min={LEI_14133_PUBLICADA}
                      max={dataBrasiliaISO()}
                    />
                    {problemaNaData && <ValidationMsg type="error" msg={problemaNaData} />}
                  </FormField>
                  <FormField label="Nº da Peça" htmlFor={`${linha}-peca`}>
                    <Input
                      id={`${linha}-peca`}
                      value={peca.peca}
                      onChange={(e) => mudar(i, { peca: e.target.value })}
                      placeholder="Opcional"
                    />
                    {problemaNaPeca && <ValidationMsg type="error" msg={problemaNaPeca} />}
                  </FormField>
                </div>
                </DadosOpcionais>
              </li>
            )
          })}
        </Lista>
      )}
      {!desabilitada && !naArea && (
        <FileUpload
          file={null}
          onChange={() => undefined}
          onArquivos={acrescentar}
          ariaLabel="Arquivos das outras peças"
          placeholder={
            pecas.length > 0
              ? "Clique ou arraste para acrescentar outra peça"
              : "Clique para selecionar as peças, ou arraste os arquivos aqui"
          }
        />
      )}
      {repetido && <ValidationMsg type="warn" msg={repetido} />}
    </div>
  )
}

/**
 * O aviso do que não subiu na incorporação (§154), no cartão do documento ou
 * nos DFDs, até os arquivos aparecerem no processo ou a pessoa dispensar.
 *
 * @param noProcesso os nomes dos arquivos que o processo já tem
 */
export function PendenciaDaIncorporacao({
  processoId,
  chave,
  noProcesso,
}: {
  processoId: string
  chave: ChaveDoEnvio
  noProcesso: string[]
}) {
  const somenteLeitura = useSomenteLeitura()
  const pendencias = usePendenciasDaIncorporacao(processoId)
  const pendencia = pendencias[chave]
  const faltam = nomesQueFaltam(pendencia, noProcesso)
  if (faltam.length === 0) return null
  return (
    <InfoBanner tone="warning" className="mt-4">
      <PendenciaDoBloco />
      <span className="block break-words">
        {faltam.length === 1 ? "Não subiu na incorporação" : "Não subiram na incorporação"}: {faltam.join(", ")}.
        {pendencia?.motivo && ` Motivo: ${pendencia.motivo}`}
      </span>
      {!somenteLeitura && (
        <>
          <span className="mt-1 block">
            {chave === "DFD"
              ? "Registre cada um em Registrar DFD. Se já resolveu de outro jeito, dispense o aviso."
              : chave === "Outras"
                ? "Anexe cada uma em Anexar Peças. Se já resolveu de outro jeito, dispense o aviso."
                : "Anexe cada um aqui, na ordem em que aparecem. Se já resolveu de outro jeito, dispense o aviso."}
          </span>
          <span className="mt-2 block">
            <Button size="sm" variant="secondary" onClick={() => dispensarPendencia(processoId, chave)}>
              Dispensar Aviso
            </Button>
          </span>
        </>
      )}
    </InfoBanner>
  )
}
