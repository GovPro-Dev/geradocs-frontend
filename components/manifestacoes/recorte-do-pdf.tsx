"use client"

import { useId, useState } from "react"

import { Button, FormField, InfoBanner, Input, ValidationMsg } from "@/components/ui"
import { IconFile } from "@/components/ui/icons"
import { InlineSpinner } from "@/components/shared/estados"
import {
  nomeDoRecorte,
  precisaDeRecorte,
  problemaNoIntervaloDoRecorte,
  problemaNoTamanhoDoRecorte,
  problemaParaAbrirORecorte,
} from "@/lib/dominio"
import { formatarBytes } from "@/lib/format"
import { abrirPdf, PdfQueNaoAbre, type PdfAberto } from "@/lib/navegador/recortar-pdf"

type Estado =
  | { fase: "fechado" }
  | { fase: "abrindo" }
  | { fase: "falhou"; mensagem: string }
  | { fase: "aberto"; pdf: PdfAberto }

/** A `key` do recorte: outro arquivo começa outro recorte. */
export function chaveDoArquivo(arquivo: File): string {
  return `${arquivo.name}:${arquivo.size}:${arquivo.lastModified}`
}

/**
 * O recorte do PDF no navegador (ADR-128 do back-end): a íntegra fica no
 * computador e só as páginas escolhidas sobem. Acima de 20 MB o recorte é
 * obrigatório; até 20 MB, serve para guardar só a peça da manifestação.
 *
 * Quem usa dá uma `key` por arquivo: outro arquivo começa outro recorte.
 */
export function RecorteDoPdf({ arquivo, onRecorte }: { arquivo: File; onRecorte: (recorte: File | null) => void }) {
  const id = useId()
  const obrigatorio = precisaDeRecorte(arquivo)
  const problemaParaAbrir = problemaParaAbrirORecorte(arquivo)
  const [estado, setEstado] = useState<Estado>({ fase: "fechado" })
  const [inicial, setInicial] = useState("")
  const [final, setFinal] = useState("")
  const [recortando, setRecortando] = useState(false)
  const [recorte, setRecorte] = useState<File | null>(null)
  const [falha, setFalha] = useState<string | null>(null)

  const abrir = async () => {
    setEstado({ fase: "abrindo" })
    try {
      setEstado({ fase: "aberto", pdf: await abrirPdf(arquivo) })
    } catch (erro) {
      setEstado({
        fase: "falhou",
        mensagem:
          erro instanceof PdfQueNaoAbre
            ? erro.message
            : "Não foi possível abrir o PDF aqui. Baixe a peça no GPI e anexe-a.",
      })
    }
  }

  const desfazer = () => {
    setRecorte(null)
    setFalha(null)
    onRecorte(null)
  }

  const fechar = () => {
    desfazer()
    setEstado({ fase: "fechado" })
  }

  const digitar = (campo: (valor: string) => void, valor: string) => {
    campo(valor.replace(/\D/g, ""))
    if (recorte || falha) desfazer()
  }

  const recortar = async (pdf: PdfAberto) => {
    const de = Number(inicial)
    const ate = Number(final)
    setRecortando(true)
    try {
      const bytes = await pdf.recortar(de, ate)
      const problema = problemaNoTamanhoDoRecorte(bytes.length)
      if (problema) {
        setFalha(problema)
        return
      }
      const novo = new File([bytes], nomeDoRecorte(arquivo.name, de, ate), { type: "application/pdf" })
      setRecorte(novo)
      onRecorte(novo)
    } catch {
      setFalha("Não foi possível recortar o PDF aqui. Baixe a peça no GPI e anexe-a.")
    } finally {
      setRecortando(false)
    }
  }

  return (
    <section aria-label="Recorte do PDF" className="flex flex-col gap-2.5 rounded-md border border-border p-3">
      {problemaParaAbrir ? null : obrigatorio ? (
        <InfoBanner tone="warning">
          O arquivo tem {formatarBytes(arquivo.size)}, acima de 20 MB. Recorte as páginas da manifestação: só elas
          sobem, e o arquivo inteiro fica no seu computador.
        </InfoBanner>
      ) : (
        estado.fase === "fechado" && (
          <p className="m-0 text-sm text-text-3">
            Se o arquivo for a íntegra, recorte as páginas da manifestação: só elas sobem e ficam guardadas.
          </p>
        )
      )}

      {problemaParaAbrir ? (
        <ValidationMsg type="error" msg={problemaParaAbrir} />
      ) : estado.fase === "fechado" ? (
        <div>
          <Button size="sm" variant="secondary" icon={<IconFile size={14} />} onClick={abrir}>
            Recortar Páginas
          </Button>
        </div>
      ) : estado.fase === "abrindo" ? (
        <InlineSpinner label="Abrindo o PDF... aguarde." />
      ) : estado.fase === "falhou" ? (
        <ValidationMsg type="error" msg={estado.mensagem} />
      ) : (
        <Intervalo
          id={id}
          pdf={estado.pdf}
          inicial={inicial}
          final={final}
          pendente={recortando}
          onInicial={(valor) => digitar(setInicial, valor)}
          onFinal={(valor) => digitar(setFinal, valor)}
          onRecortar={() => recortar(estado.pdf)}
          onFechar={obrigatorio ? undefined : fechar}
        />
      )}

      {falha && <ValidationMsg type="error" msg={falha} />}
      {recorte && (
        <p className="m-0 text-sm text-text-2">
          Vai só o recorte: {recorte.name}, {formatarBytes(recorte.size)}.
        </p>
      )}
    </section>
  )
}

function Intervalo({
  id,
  pdf,
  inicial,
  final,
  pendente,
  onInicial,
  onFinal,
  onRecortar,
  onFechar,
}: {
  id: string
  pdf: PdfAberto
  inicial: string
  final: string
  pendente: boolean
  onInicial: (valor: string) => void
  onFinal: (valor: string) => void
  onRecortar: () => void
  onFechar?: () => void
}) {
  const problema = problemaNoIntervaloDoRecorte(inicial, final, pdf.paginas)
  return (
    <>
      <p className="m-0 text-sm text-text-2">
        O PDF tem {pdf.paginas === 1 ? "1 página" : `${pdf.paginas} páginas`}. Escolha as páginas da manifestação.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <FormField label="Da Página" htmlFor={`${id}-de`}>
          <Input
            id={`${id}-de`}
            inputMode="numeric"
            value={inicial}
            onChange={(e) => onInicial(e.target.value)}
            placeholder="1"
          />
        </FormField>
        <FormField label="Até a Página" htmlFor={`${id}-ate`}>
          <Input
            id={`${id}-ate`}
            inputMode="numeric"
            value={final}
            onChange={(e) => onFinal(e.target.value)}
            placeholder={String(pdf.paginas)}
          />
        </FormField>
        <Button
          size="sm"
          variant="secondary"
          disabled={problema !== null || pendente}
          ariaDescribedBy={problema ? `${id}-motivo` : undefined}
          onClick={onRecortar}
        >
          {pendente ? "Recortando..." : "Recortar"}
        </Button>
        {onFechar && (
          <Button size="sm" variant="ghost" disabled={pendente} onClick={onFechar}>
            Enviar o Arquivo Inteiro
          </Button>
        )}
      </div>
      {problema && (
        <span id={`${id}-motivo`} className="text-sm text-text-3">
          {problema}
        </span>
      )}
    </>
  )
}
