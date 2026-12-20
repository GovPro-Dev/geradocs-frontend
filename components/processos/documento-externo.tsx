"use client"

import Link from "next/link"
import { useId, useState } from "react"

import { Button, DateInput, FileUpload, FormField, InfoBanner, Input, Tag, ValidationMsg } from "@/components/ui"
import { IconDownload, IconUpload } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { baixarVersaoExterna } from "@/lib/api/documento-externo-client"
import { useAnexarVersaoExterna, useDefinirNumeroDaPeca, useEspacoExterno } from "@/lib/api/hooks"
import {
  problemaDeEspaco,
  problemaNaDataDoDocumento,
  problemaNoArquivoExterno,
  problemaNoAutorExterno,
  problemaNoNumeroDaPeca,
  problemaNoRascunhoExterno,
  resumoDoEspaco,
} from "@/lib/dominio"
import { doTipo } from "@/lib/documentos"
import { rotaDaConferenciaDaDivisao } from "@/lib/documentos/rotas"
import { dataBrasiliaISO, formatarBytes, formatData, formatDataHora } from "@/lib/format"
import { LEI_14133_PUBLICADA } from "@/lib/dominio/processo"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import type { EspacoExterno, TipoDocumento, VersaoExterna } from "@/lib/types"

/**
 * O documento feito fora da plataforma, a versão 0 (ADR-105 do back-end): os
 * campos de envio, o botão que baixa o arquivo como chegou e o resumo da
 * revisão vigente. Vivem juntos porque o assistente de incorporação, o cartão
 * do processo e o editor mostram a mesma coisa.
 */

/** O rascunho com o arquivo de verdade, que é o que sobe. */
export interface RascunhoDoDocumentoExterno {
  arquivo: File | null
  autor: string
  datadoEm: string
  peca: string
}

export const RASCUNHO_EXTERNO_VAZIO: RascunhoDoDocumentoExterno = { arquivo: null, autor: "", datadoEm: "", peca: "" }

/**
 * O arquivo e, depois dele, quem elaborou e a data. Os dois só aparecem com o
 * arquivo escolhido: sem arquivo não há documento a descrever, e tirar o
 * arquivo limpa os dois para não subir dado de um documento que saiu.
 */
export function CamposDoDocumentoExterno({
  tipo,
  valor,
  onChange,
}: {
  tipo: TipoDocumento
  valor: RascunhoDoDocumentoExterno
  onChange: (valor: RascunhoDoDocumentoExterno) => void
}) {
  const id = useId()
  const problemaNoArquivo = valor.arquivo ? problemaNoArquivoExterno(valor.arquivo) : null
  const problemaNoAutor = problemaNoAutorExterno(valor.autor)
  const problemaNaData = problemaNaDataDoDocumento(valor.datadoEm)
  const problemaNaPeca = problemaNoNumeroDaPeca(valor.peca)
  return (
    <div className="flex flex-col gap-3">
      <FileUpload
        file={valor.arquivo?.name ?? null}
        onChange={() => undefined}
        onArquivo={(arquivo) => onChange(arquivo ? { ...valor, arquivo } : RASCUNHO_EXTERNO_VAZIO)}
        placeholder={`Clique para selecionar o ${tipo} feito fora`}
      />
      {valor.arquivo && (
        <>
          {problemaNoArquivo ? (
            <ValidationMsg type="error" msg={problemaNoArquivo} />
          ) : (
            <p className="m-0 text-sm text-text-3">{formatarBytes(valor.arquivo.size)}</p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Quem Elaborou" htmlFor={`${id}-autor`}>
              <Input
                id={`${id}-autor`}
                value={valor.autor}
                onChange={(e) => onChange({ ...valor, autor: e.target.value })}
                placeholder="Opcional"
              />
              {problemaNoAutor && <ValidationMsg type="error" msg={problemaNoAutor} />}
            </FormField>
            <FormField label="Data do Documento" htmlFor={`${id}-data`}>
              <DateInput
                id={`${id}-data`}
                value={valor.datadoEm}
                onChange={(datadoEm) => onChange({ ...valor, datadoEm })}
                min={LEI_14133_PUBLICADA}
                max={dataBrasiliaISO()}
              />
              {problemaNaData && <ValidationMsg type="error" msg={problemaNaData} />}
            </FormField>
            <FormField label="Nº da Peça" htmlFor={`${id}-peca`}>
              <Input
                id={`${id}-peca`}
                value={valor.peca}
                onChange={(e) => onChange({ ...valor, peca: e.target.value })}
                placeholder="Opcional"
              />
              {problemaNaPeca && <ValidationMsg type="error" msg={problemaNaPeca} />}
            </FormField>
          </div>
        </>
      )}
    </div>
  )
}

/** O rascunho pode subir? Sem arquivo, não: o envio pelo cartão exige um. */
export function rascunhoProntoParaEnviar(rascunho: RascunhoDoDocumentoExterno): boolean {
  return rascunho.arquivo !== null && problemaNoRascunhoExterno(rascunho) === null
}

/**
 * Baixa a revisão pela requisição autenticada: uma âncora direta na rota do
 * arquivo daria 401.
 */
export function BaixarVersaoExterna({ processoId, versao }: { processoId: string; versao: VersaoExterna }) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarVersaoExterna(processoId, versao.tipo, versao.revisao)
      salvarArquivo(conteudo, nomeSugerido ?? versao.nomeDoArquivo)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível baixar o documento.")
    } finally {
      setBaixando(false)
    }
  }
  return (
    <button
      type="button"
      disabled={baixando}
      aria-label={`Baixar ${versao.nomeDoArquivo}, revisão ${versao.revisao}`}
      onClick={() => void baixar()}
      className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
    >
      <IconDownload size={13} strokeWidth={2.5} />
      {baixando ? "Baixando..." : "Baixar"}
    </button>
  )
}

/** Quem elaborou e a data, quando o servidor informou. */
function autoria(versao: VersaoExterna): string | null {
  const partes = [
    versao.autor ? `Elaborado por ${versao.autor}` : null,
    versao.datadoEm ? `datado de ${formatData(versao.datadoEm)}` : null,
  ].filter((parte): parte is string => parte !== null)
  if (partes.length === 0) return null
  const frase = partes.join(", ")
  return frase.charAt(0).toUpperCase() + frase.slice(1)
}

/**
 * A versão 0 do documento: a revisão vigente em destaque e as anteriores
 * logo abaixo, todas baixáveis. Recebe as revisões de um tipo só, da mais
 * nova para a mais antiga, como o servidor as devolve.
 *
 * @param podeDividir     o documento ainda não tem versão feita na plataforma e o
 *                        processo está aberto: a revisão com texto pode ser
 *                        dividida em seções (ADR-129 do back-end)
 * @param podeCorrigirPeca o processo está aberto: o número da peça se corrige
 *                        mesmo depois da v1 (ADR-109 do back-end)
 */
export function VersaoZero({
  processoId,
  revisoes,
  podeDividir = false,
  podeCorrigirPeca = false,
}: {
  processoId: string
  revisoes: VersaoExterna[]
  podeDividir?: boolean
  podeCorrigirPeca?: boolean
}) {
  const [verAnteriores, setVerAnteriores] = useState(false)
  const vigente = revisoes.find((r) => r.vigente) ?? revisoes[0]
  if (!vigente) return null
  const anteriores = revisoes.filter((r) => r !== vigente)
  const quem = autoria(vigente)
  return (
    <div className="mt-4 rounded-md border border-border bg-ice px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone="neutral">Origem Externa</Tag>
        <span className="text-sm font-semibold text-text-2">
          Versão 0 · revisão {vigente.revisao}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="m-0 text-base font-medium break-words text-text-1">{vigente.nomeDoArquivo}</p>
          <p className="m-0 text-sm text-text-3">
            {vigente.formato} · {formatarBytes(vigente.tamanho)} · anexado por {vigente.anexadoPor} em{" "}
            {formatDataHora(vigente.anexadoEm)}
          </p>
          {quem && <p className="m-0 text-sm text-text-3">{quem}</p>}
        </div>
        <BaixarVersaoExterna processoId={processoId} versao={vigente} />
      </div>
      <NumeroDaPeca processoId={processoId} versao={vigente} podeCorrigir={podeCorrigirPeca} />
      {vigente.divisaoConferidaPor && vigente.divisaoConferidaEm && (
        <p className="m-0 mt-2 text-sm text-text-3">
          Divisão em seções conferida por {vigente.divisaoConferidaPor} em {formatDataHora(vigente.divisaoConferidaEm)}.
        </p>
      )}
      {podeDividir && vigente.temTexto && (
        <Link
          href={rotaDaConferenciaDaDivisao(processoId, vigente.tipo)}
          className="mt-2 inline-flex text-sm font-semibold text-royal no-underline"
        >
          {vigente.divisaoConferidaPor ? "Conferir a Divisão de Novo" : "Dividir em Seções"}
        </Link>
      )}
      {!vigente.temTexto && (
        <InfoBanner tone="warning" className="mt-2">
          O arquivo não tem texto selecionável, como um PDF digitalizado. Ele fica guardado como chegou.
        </InfoBanner>
      )}
      {anteriores.length > 0 && (
        <div className="mt-2">
          <button
            type="button"
            aria-expanded={verAnteriores}
            onClick={() => setVerAnteriores((v) => !v)}
            className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
          >
            {verAnteriores
              ? "Ocultar revisões anteriores"
              : anteriores.length === 1
                ? "Ver 1 revisão anterior"
                : `Ver ${anteriores.length} revisões anteriores`}
          </button>
          {verAnteriores && (
            <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
              {anteriores.map((r) => (
                <li key={r.revisao} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm text-text-2">
                    Revisão {r.revisao} · {r.nomeDoArquivo} · {formatDataHora(r.anexadoEm)}
                    {r.datadoEm && ` · datado de ${formatData(r.datadoEm)}`}
                    {r.anexadaComoAnterior && " · anexada depois, como anterior"}
                  </span>
                  <BaixarVersaoExterna processoId={processoId} versao={r} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * O número da peça da revisão vigente: mostrado quando informado, e
 * corrigível no processo aberto. A errata da versão 0 o cita.
 */
function NumeroDaPeca({
  processoId,
  versao,
  podeCorrigir,
}: {
  processoId: string
  versao: VersaoExterna
  podeCorrigir: boolean
}) {
  const id = useId()
  const definir = useDefinirNumeroDaPeca(processoId)
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState("")
  const problema = problemaNoNumeroDaPeca(valor)
  // O número digitado e não salvo volta com o campo aberto depois de atualizar (§150).
  const chave = `peca:${processoId}:${versao.tipo}:${versao.revisao}`
  const local = useRascunhoLocal(editando ? chave : null, { valor }, { valor: versao.peca ?? "" }, (valores) =>
    setValor(valores.valor),
  )
  useAbrirComRascunho(podeCorrigir ? chave : null, () => setEditando(true))
  const fechar = () => {
    local.concluir()
    setEditando(false)
  }
  if (!editando) {
    if (!versao.peca && !podeCorrigir) return null
    return (
      <p className="m-0 mt-2 flex flex-wrap items-center gap-2 text-sm text-text-3">
        {versao.peca ? (
          <span>
            Peça nº <span className="font-mono">{versao.peca}</span>
          </span>
        ) : (
          <span>Sem número da peça.</span>
        )}
        {podeCorrigir && (
          <button
            type="button"
            onClick={() => {
              setValor(versao.peca ?? "")
              definir.reset()
              setEditando(true)
            }}
            className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
          >
            {versao.peca ? "Corrigir" : "Informar Nº da Peça"}
          </button>
        )}
      </p>
    )
  }
  const salvar = () =>
    definir.mutate({ tipo: versao.tipo, revisao: versao.revisao, peca: valor }, { onSuccess: fechar })
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <label htmlFor={`${id}-peca`} className="text-sm font-semibold text-text-2">
        Nº da Peça
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={`${id}-peca`}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder="Em branco, apaga"
          className="max-w-60"
        />
        <Button
          size="sm"
          disabled={problema !== null || definir.isPending}
          ariaDescribedBy={problema ? `${id}-peca-problema` : undefined}
          onClick={salvar}
        >
          {definir.isPending ? "Salvando..." : "Salvar"}
        </Button>
        <Button size="sm" variant="ghost" disabled={definir.isPending} onClick={fechar}>
          Cancelar
        </Button>
      </div>
      {problema && (
        <div id={`${id}-peca-problema`}>
          <ValidationMsg type="error" msg={problema} />
        </div>
      )}
      {definir.isError && <ValidationMsg type="error" msg={definir.error.message} />}
    </div>
  )
}

/**
 * O espaço do órgão para os documentos de fora (ADR-106 do back-end): quanto
 * resta e, quando os arquivos escolhidos não cabem, a mesma recusa do servidor,
 * antes do envio. Sem o espaço lido, não mostra nada: quem decide é o servidor.
 */
export function EspacoDoOrgao({ espaco, problema }: { espaco: EspacoExterno | undefined; problema: string | null }) {
  if (espaco === undefined) return null
  return (
    <div className="flex flex-col gap-1">
      <p className="m-0 text-xs text-text-3">{resumoDoEspaco(espaco)}</p>
      {problema && <ValidationMsg type="error" msg={problema} />}
    </div>
  )
}

/**
 * O envio pelo cartão do documento: o arquivo, os dados opcionais e o botão.
 * Anexar de novo antes da v1 cria a revisão seguinte; a anterior continua
 * baixável.
 */
/** Onde ficam na aba o autor, a data e a peça digitados para o documento de fora (§150); o arquivo não. */
/** A chave do rascunho do anexo de fora; a versão anterior tem a sua, que não se mistura com a da revisão nova. */
export const chaveDoDocumentoExterno = (processoId: string, tipo: TipoDocumento, anterior = false) =>
  `externo:${processoId}:${tipo}${anterior ? ":anterior" : ""}`

export function AnexarDocumentoExterno({
  processoId,
  entidadeId,
  tipo,
  jaTemRevisao,
  anterior = false,
  onFechar,
}: {
  processoId: string
  entidadeId: string
  tipo: TipoDocumento
  jaTemRevisao: boolean
  /**
   * A versão esquecida, anterior à vigente (ADR-140 do back-end): entra no
   * histórico sem mudar a vigente, a versão do processo nem a divisão conferida.
   */
  anterior?: boolean
  onFechar: () => void
}) {
  const showToast = useToast()
  const anexar = useAnexarVersaoExterna(processoId)
  const espaco = useEspacoExterno(entidadeId)
  const [rascunho, setRascunho] = useState<RascunhoDoDocumentoExterno>(RASCUNHO_EXTERNO_VAZIO)
  const local = useRascunhoLocal(
    chaveDoDocumentoExterno(processoId, tipo, anterior),
    { autor: rascunho.autor, datadoEm: rascunho.datadoEm, peca: rascunho.peca },
    { autor: "", datadoEm: "", peca: "" },
    (valores) => setRascunho((atual) => ({ ...atual, ...valores })),
  )
  const fechar = () => {
    local.concluir()
    onFechar()
  }
  // Só o arquivo que passou nas outras regras é medido contra o espaço.
  const semEspaco =
    rascunho.arquivo && problemaNoArquivoExterno(rascunho.arquivo) === null
      ? problemaDeEspaco([rascunho.arquivo.size], espaco.data)
      : null
  // Trocar o arquivo apaga a recusa do envio anterior, que era sobre o outro.
  const mudar = (valor: RascunhoDoDocumentoExterno) => {
    setRascunho(valor)
    if (anexar.isError) anexar.reset()
  }
  const enviar = () => {
    if (!rascunho.arquivo) return
    anexar.mutate(
      {
        tipo,
        arquivo: rascunho.arquivo,
        ...(rascunho.autor.trim() ? { autor: rascunho.autor.trim() } : {}),
        ...(rascunho.datadoEm ? { datadoEm: rascunho.datadoEm } : {}),
        ...(rascunho.peca.trim() ? { peca: rascunho.peca.trim() } : {}),
        ...(anterior ? { anterior: true } : {}),
      },
      {
        onSuccess: (versao) => {
          showToast(
            anterior
              ? `Versão anterior ${doTipo(tipo)} anexada ao histórico, revisão ${versao.revisao}.`
              : `${tipo} anexado como versão 0, revisão ${versao.revisao}.`,
          )
          fechar()
        },
      },
    )
  }
  return (
    <section
      aria-label={anterior ? `Anexar versão anterior ${doTipo(tipo)}` : `Anexar ${tipo} feito fora`}
      className="mt-4 rounded-md border border-border p-3.5"
    >
      <p className="m-0 mb-3 text-sm text-text-3">
        {anterior
          ? "Para a versão que ficou de fora: o arquivo entra no histórico, antes da vigente. A vigente, a versão do processo e a divisão conferida não mudam."
          : jaTemRevisao
            ? "O arquivo novo vira a revisão seguinte da versão 0. A anterior continua baixável."
            : "O arquivo fica guardado como chegou, como versão 0, e pode ser baixado a qualquer momento."}
      </p>
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} className="mb-3" />
      {local.recuperado && <p className="m-0 mb-3 text-sm text-text-3">O arquivo não fica guardado: escolha-o de novo.</p>}
      <CamposDoDocumentoExterno tipo={tipo} valor={rascunho} onChange={mudar} />
      <div className="mt-3">
        {/* A recusa do servidor já diz o que falta; o aviso da tela não a repete. */}
        <EspacoDoOrgao espaco={espaco.data} problema={anexar.isError ? null : semEspaco} />
      </div>
      {anexar.isError && <ValidationMsg type="error" msg={anexar.error.message} />}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          icon={<IconUpload size={13} />}
          disabled={!rascunhoProntoParaEnviar(rascunho) || semEspaco !== null || anexar.isPending}
          onClick={enviar}
        >
          {anexar.isPending ? "Anexando..." : "Anexar"}
        </Button>
        <Button size="sm" variant="ghost" disabled={anexar.isPending} onClick={fechar}>
          Cancelar
        </Button>
      </div>
    </section>
  )
}
