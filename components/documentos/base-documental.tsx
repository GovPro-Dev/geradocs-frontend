"use client"

import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent, type ReactNode } from "react"

import { Button, InfoBanner, Input, Tag } from "@/components/ui"
import { IconDownload, IconFileText, IconX } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { ApiError } from "@/lib/api/auth-client"
import { baixarDocumentoIncorporado, type DocumentoIncorporado } from "@/lib/api/base-documental-client"
import { LISTA_MUDOU, registrarPedidoDeCiencia } from "@/lib/api/ciencia-da-base"
import { useBaseDocumental, useBuscarNaBaseDocumental, useDarCienciaDaBaseDocumental } from "@/lib/api/hooks"
import { formatDataHora } from "@/lib/format"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"

/**
 * A base documental na redação (§159; ADR-143 do back-end). A IA que redige e revisa a seção consulta trechos dos
 * documentos incorporados ao processo: a versão 0 de cada tipo com todas as revisões, as outras peças dos autos e, no
 * processo incorporado, os arquivos do DFD. Aqui ficam o painel que mostra o que ela consulta, com busca e download,
 * e o diálogo da ciência, pedida uma vez por processo antes da primeira redação que levaria documentos.
 */

const FOCAVEIS = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
const BUSCA_MINIMA = 3
const BUSCA_MAXIMA = 100

/** Janela modal: o foco entra, não sai pelo Tab, Esc fecha e volta para quem abriu. */
function Janela({
  titulo,
  descricao,
  lateral = false,
  onFechar,
  children,
}: {
  titulo: string
  /** O texto que explica a janela; o leitor de tela o lê junto do título. */
  descricao: ReactNode
  lateral?: boolean
  onFechar: () => void
  children: ReactNode
}) {
  const janela = useRef<HTMLDivElement>(null)
  const tituloId = useId()
  const descricaoId = useId()

  const fechar = useEffectEvent(onFechar)

  useEffect(() => {
    const quemAbriu = document.activeElement instanceof HTMLElement ? document.activeElement : null
    janela.current?.querySelector<HTMLElement>(FOCAVEIS)?.focus()

    // No documento, e não só na janela: o botão que se desabilita (Baixando...) solta o foco no corpo da página, e
    // o Esc e o Tab precisam continuar valendo.
    const teclado = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        fechar()
        return
      }
      if (e.key !== "Tab" || !janela.current) return
      const focaveis = Array.from(janela.current.querySelectorAll<HTMLElement>(FOCAVEIS))
      const primeiro = focaveis[0]
      const ultimo = focaveis[focaveis.length - 1]
      const dentro = janela.current.contains(document.activeElement)
      if (!dentro || (e.shiftKey && document.activeElement === primeiro)) {
        e.preventDefault()
        ;(e.shiftKey ? ultimo : primeiro)?.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primeiro?.focus()
      }
    }
    document.addEventListener("keydown", teclado)
    return () => {
      document.removeEventListener("keydown", teclado)
      quemAbriu?.focus()
    }
  }, [])

  return (
    <div className={`fixed inset-0 z-80 flex p-4 ${lateral ? "justify-end" : "items-center justify-center"}`}>
      <div className="absolute inset-0 bg-navy/50" aria-hidden onClick={onFechar} />
      <div
        ref={janela}
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        aria-describedby={descricaoId}
        className={`relative flex max-h-full w-full flex-col gap-4 overflow-y-auto rounded-card border border-border bg-surface p-5 ${
          lateral ? "max-w-xl" : "max-w-lg"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id={tituloId} className="m-0 font-display text-md font-bold text-text-1">
            {titulo}
          </h2>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onFechar}
            className="flex cursor-pointer border-0 bg-transparent p-0.5 text-text-muted"
          >
            <IconX size={16} />
          </button>
        </div>
        <p id={descricaoId} className="m-0 text-sm text-text-2">
          {descricao}
        </p>
        {children}
      </div>
    </div>
  )
}

/** Baixa pela requisição autenticada: uma âncora direta na rota do arquivo daria 401. */
function BaixarDocumento({ processoId, documento }: { processoId: string; documento: DocumentoIncorporado }) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarDocumentoIncorporado(processoId, documento)
      salvarArquivo(conteudo, nomeSugerido ?? documento.nomeDoArquivo)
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
      aria-label={`Baixar ${documento.origem}`}
      onClick={() => void baixar()}
      className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
    >
      <IconDownload size={13} />
      {baixando ? "Baixando..." : "Baixar"}
    </button>
  )
}

function LinhaDoDocumento({ processoId, documento }: { processoId: string; documento: DocumentoIncorporado }) {
  return (
    <li className="flex items-center gap-3 rounded-md border border-border-soft bg-ice px-3 py-2">
      <span className="flex text-text-muted">
        <IconFileText size={15} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold text-text-1">{documento.origem}</span>
        <span className="truncate text-xs text-text-muted">
          {documento.nomeDoArquivo} · {documento.formato}
        </span>
      </span>
      {documento.historico && <Tag tone="neutral">Histórico</Tag>}
      {!documento.temTexto && <Tag tone="warning">Sem Texto</Tag>}
      <BaixarDocumento processoId={processoId} documento={documento} />
    </li>
  )
}

function SituacaoDaCiencia({ pendente, em, por }: { pendente: boolean; em?: string; por?: string }) {
  if (!pendente && em) {
    return (
      <p className="m-0 text-xs text-text-muted">
        Ciência dada{por ? ` por ${por}` : ""} em {formatDataHora(em)}. Vale até entrar documento novo.
      </p>
    )
  }
  if (pendente) {
    return (
      <p className="m-0 text-xs text-text-muted">
        A IA pede a ciência antes da primeira redação que consultar estes documentos.
      </p>
    )
  }
  return null
}

/** A busca no texto dos documentos: de 3 a 100 caracteres, sem diferença de acento ou caixa. */
function BuscaNosDocumentos({ processoId }: { processoId: string }) {
  const [procurado, setProcurado] = useState("")
  const buscar = useBuscarNaBaseDocumental(processoId)
  const campoId = useId()
  const dicaId = useId()
  const tamanho = procurado.trim().length
  const pode = tamanho >= BUSCA_MINIMA && tamanho <= BUSCA_MAXIMA

  const enviar = (e: FormEvent) => {
    e.preventDefault()
    if (pode) buscar.mutate(procurado)
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-2">
      <label htmlFor={campoId} className="text-sm font-semibold text-text-2">
        Buscar nos Documentos
      </label>
      <div className="flex gap-2">
        <Input
          id={campoId}
          value={procurado}
          onChange={(e) => setProcurado(e.target.value)}
          placeholder="Ex.: prazo de entrega"
          className="flex-1"
        />
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={!pode || buscar.isPending}
          ariaDescribedBy={dicaId}
        >
          {buscar.isPending ? "Buscando..." : "Buscar"}
        </Button>
      </div>
      <p id={dicaId} className={`m-0 text-xs ${tamanho > BUSCA_MAXIMA ? "text-danger" : "text-text-muted"}`}>
        De 3 a 100 caracteres, sem diferença de acento ou maiúscula.
      </p>
      {buscar.isError && <p className="m-0 text-xs text-danger">{buscar.error.message}</p>}
      {buscar.isSuccess &&
        (buscar.data.length === 0 ? (
          <p className="m-0 text-xs text-text-muted">Nada encontrado nos documentos com texto.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Achados da busca">
            {buscar.data.map((achado, i) => (
              <li key={`${achado.documento.chave}-${i}`} className="rounded-md border border-border-soft px-3 py-2">
                <div className="text-xs font-semibold text-text-2">
                  {achado.documento.origem}
                  {achado.pagina ? `, p. ${achado.pagina}` : ""}
                </div>
                <p className="m-0 mt-0.5 text-sm text-text-3">{achado.trecho}</p>
              </li>
            ))}
          </ul>
        ))}
    </form>
  )
}

/**
 * O botão "Documentos Incorporados" do cabeçalho do editor e o painel que ele abre. Sem documento incorporado, nada
 * aparece: o processo nativo segue como antes.
 */
export function DocumentosIncorporados({ processoId }: { processoId: string }) {
  const base = useBaseDocumental(processoId)
  const [aberto, setAberto] = useState(false)
  const documentos = base.data?.documentos ?? []
  if (documentos.length === 0) return null
  const semTexto = documentos.filter((documento) => !documento.temTexto).length

  return (
    <>
      <Button variant="secondary" size="sm" icon={<IconFileText size={13} />} onClick={() => setAberto(true)}>
        Documentos Incorporados ({documentos.length})
      </Button>
      {aberto && base.data && (
        <Janela
          titulo="Documentos Incorporados"
          descricao="A IA consulta trechos destes documentos ao redigir e revisar as seções, com CPF, e-mail, telefone e OAB mascarados. A seção mostra o que foi consultado."
          lateral
          onFechar={() => setAberto(false)}
        >
          <SituacaoDaCiencia
            pendente={base.data.cienciaPendente}
            em={base.data.cienteEm}
            por={base.data.cientePor}
          />
          {semTexto > 0 && (
            <InfoBanner tone="info">
              {semTexto === 1
                ? "1 documento sem texto (digitalizado ou planilha) não é consultado pela IA."
                : `${semTexto} documentos sem texto (digitalizados ou planilhas) não são consultados pela IA.`}
            </InfoBanner>
          )}
          <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Documentos incorporados">
            {documentos.map((documento) => (
              <LinhaDoDocumento key={documento.chave} processoId={processoId} documento={documento} />
            ))}
          </ul>
          <BuscaNosDocumentos processoId={processoId} />
        </Janela>
      )}
    </>
  )
}

/** O diálogo da ciência de um processo: lista o que a IA vai consultar e grava a ciência pelo código da lista. */
function DialogoDaCiencia({ processoId, onResponder }: { processoId: string; onResponder: (deu: boolean) => void }) {
  const base = useBaseDocumental(processoId)
  const dar = useDarCienciaDaBaseDocumental(processoId)
  const [mudou, setMudou] = useState(false)
  const consultados = (base.data?.documentos ?? []).filter((documento) => documento.temTexto)

  const confirmar = (codigo: string) => {
    setMudou(false)
    dar.mutate(codigo, {
      onSuccess: () => onResponder(true),
      onError: (erro) => {
        // A lista mudou desde que abriu (peça anexada em outra aba): mostra a nova e pede de novo.
        if (erro instanceof ApiError && erro.code === LISTA_MUDOU) {
          setMudou(true)
          void base.refetch()
        }
      },
    })
  }

  return (
    <Janela
      titulo="Ciência dos Documentos Incorporados"
      descricao="Para redigir esta seção, a IA consulta trechos dos documentos incorporados ao processo. O texto deles vai ao provedor de IA, com CPF, e-mail, telefone e OAB mascarados. A ciência vale para este processo até entrar documento novo."
      onFechar={() => onResponder(false)}
    >
      {base.isPending && <p className="m-0 text-sm text-text-muted">Carregando os documentos...</p>}
      {base.isError && <InfoBanner tone="danger">{base.error.message}</InfoBanner>}
      {consultados.length > 0 && (
        <ul className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-sm text-text-3" aria-label="Documentos consultados">
          {consultados.map((documento) => (
            <li key={documento.chave}>{documento.origem}</li>
          ))}
        </ul>
      )}
      {mudou && <InfoBanner tone="warning">A lista mudou desde que esta janela abriu. Confira e confirme de novo.</InfoBanner>}
      {dar.isError && !mudou && <InfoBanner tone="danger">{dar.error.message}</InfoBanner>}
      <div className="flex flex-wrap justify-end gap-2.5">
        <Button variant="secondary" onClick={() => onResponder(false)} disabled={dar.isPending}>
          Cancelar
        </Button>
        {base.data && (
          <Button onClick={() => confirmar(base.data.codigo)} disabled={base.isFetching || dar.isPending}>
            {dar.isPending ? "Registrando..." : "Dar Ciência e Redigir"}
          </Button>
        )}
      </div>
    </Janela>
  )
}

/**
 * Quem pergunta pela ciência quando a redação volta com 409 (lib/api/ciencia-da-base). Fica no layout do aplicativo,
 * como o palco do GovBô, para servir a qualquer tela que redija com IA.
 */
export function CienciaDaBaseDocumental() {
  const [pedido, setPedido] = useState<{ processoId: string; responder: (deu: boolean) => void } | null>(null)
  const emAberto = useRef<((deu: boolean) => void) | null>(null)

  useEffect(() => {
    const retirar = registrarPedidoDeCiencia(
      (processoId) =>
        new Promise<boolean>((resolver) => {
          emAberto.current = resolver
          setPedido({ processoId, responder: resolver })
        }),
    )
    return () => {
      retirar()
      // Saiu da tela com a pergunta aberta (fim da sessão): a redação para, em vez de esperar para sempre.
      emAberto.current?.(false)
      emAberto.current = null
    }
  }, [])

  if (!pedido) return null
  return (
    <DialogoDaCiencia
      key={pedido.processoId}
      processoId={pedido.processoId}
      onResponder={(deu) => {
        emAberto.current = null
        setPedido(null)
        pedido.responder(deu)
      }}
    />
  )
}
