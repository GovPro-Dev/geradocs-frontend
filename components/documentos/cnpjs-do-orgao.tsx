"use client"

import { useId, useState } from "react"

import { Button, Checkbox, FormField, Input } from "@/components/ui"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import type { CnpjsDoOrgao as Cnpjs, CompradorDoOrgao } from "@/lib/api/atas-client"
import { useCnpjsDoOrgao, useSalvarCnpjsDoOrgao } from "@/lib/api/hooks"
import { faltaNoCnpj, fraseDosCnpjs, linhaDoComprador, soNumeros } from "@/lib/dominio/atas"
import { cnpjFormatado } from "@/lib/dominio/pesquisa-direta"

/**
 * Os CNPJs com que o órgão compra, para a busca nas compras dele (§182).
 *
 * <p>Qualquer servidor da entidade informa e troca, sem esperar ninguém. As sugestões são os órgãos do município de
 * referência e vêm desmarcadas: a câmara e os fundos do mesmo município são outros órgãos.
 */
export function CnpjsDoOrgao() {
  const cnpjs = useCnpjsDoOrgao(true)
  const [aberto, setAberto] = useState(false)

  if (cnpjs.isPending) return <InlineSpinner label="Carregando os CNPJs do órgão..." />
  if (cnpjs.isError) {
    return <p className="m-0 text-sm text-danger">Não foi possível ler os CNPJs do órgão. Recarregue a página.</p>
  }
  if (aberto) return <ListaDeCnpjs cnpjs={cnpjs.data} onFechar={() => setAberto(false)} />
  const quantos = cnpjs.data.informados.length
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="m-0 text-sm text-text-3">{fraseDosCnpjs(quantos)}</p>
      <Button size="sm" variant="secondary" onClick={() => setAberto(true)}>
        {quantos === 0 ? "Informar CNPJs" : "Alterar CNPJs"}
      </Button>
    </div>
  )
}

function ListaDeCnpjs({ cnpjs, onFechar }: { cnpjs: Cnpjs; onFechar: () => void }) {
  const salvar = useSalvarCnpjsDoOrgao()
  const showToast = useToast()
  const [digitado, setDigitado] = useState("")
  const [somados, setSomados] = useState<CompradorDoOrgao[]>([])
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set(cnpjs.informados.map(({ cnpj }) => cnpj)))
  const faltaId = useId()
  const impedimentoId = useId()

  const doOrgao = [...cnpjs.informados, ...somados]
  const naLista = doOrgao.map(({ cnpj }) => cnpj)
  const sugestoes = cnpjs.sugestoes.filter(({ cnpj }) => !naLista.includes(cnpj))
  const falta = faltaNoCnpj(digitado, naLista)
  // O CNPJ digitado sem "Adicionar" também é salvo: ele não some calado.
  const aSalvar = new Set(falta === null ? [...marcados, soNumeros(digitado)] : marcados)
  const incompleto = digitado.trim() !== "" && falta !== null && !marcados.has(soNumeros(digitado))
  const impedimento = incompleto
    ? "Complete ou apague o CNPJ digitado."
    : aSalvar.size > cnpjs.maximo
      ? `Informe até ${cnpjs.maximo} CNPJs.`
      : null

  const marcar = (cnpj: string, marcado: boolean) =>
    setMarcados((atuais) => {
      const novos = new Set(atuais)
      if (marcado) novos.add(cnpj)
      else novos.delete(cnpj)
      return novos
    })

  const adicionar = () => {
    const cnpj = soNumeros(digitado)
    // O CNPJ que já é sugestão sobe para a lista com o nome que ela traz.
    setSomados([...somados, cnpjs.sugestoes.find((um) => um.cnpj === cnpj) ?? { cnpj, nome: null, compras: 0 }])
    marcar(cnpj, true)
    setDigitado("")
  }

  const gravar = () =>
    salvar.mutate([...aSalvar], {
      onSuccess: () => {
        showToast("CNPJs do órgão atualizados.")
        onFechar()
      },
      onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível salvar os CNPJs."),
    })

  const linhas = (compradores: CompradorDoOrgao[]) =>
    compradores.map((comprador) => (
      <LinhaDoCnpj
        key={comprador.cnpj}
        comprador={comprador}
        marcado={marcados.has(comprador.cnpj)}
        onMarcar={(marcado) => marcar(comprador.cnpj, marcado)}
      />
    ))

  return (
    <div role="group" aria-label="CNPJs do Órgão" className="flex flex-col gap-3 rounded-lg border border-border bg-ice p-3">
      <div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-44">
            <FormField label="CNPJ do Órgão">
              <Input
                value={digitado}
                onChange={(e) => setDigitado(e.target.value.slice(0, 18))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && falta === null) adicionar()
                }}
                inputMode="numeric"
                placeholder="00.000.000/0000-00"
                ariaLabel="CNPJ do Órgão"
              />
            </FormField>
          </div>
          <Button size="sm" variant="secondary" disabled={falta !== null} ariaDescribedBy={faltaId} onClick={adicionar}>
            Adicionar
          </Button>
        </div>
        <p id={faltaId} className={falta && digitado ? "m-0 mt-1 text-xs text-text-muted" : "sr-only"}>
          {falta ?? "Tudo certo para adicionar."}
        </p>
      </div>

      {doOrgao.length > 0 && <ul className="m-0 flex list-none flex-col gap-2 p-0">{linhas(doOrgao)}</ul>}
      {sugestoes.length > 0 && (
        <div>
          <p className="m-0 mb-2 text-sm text-text-3">
            Sugestões do município. Marque só os que são do seu órgão.
          </p>
          <ul aria-label="Sugestões do Município" className="m-0 flex max-h-64 list-none flex-col gap-2 overflow-y-auto p-0">
            {linhas(sugestoes)}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={impedimento !== null || salvar.isPending} ariaDescribedBy={impedimentoId} onClick={gravar}>
          {salvar.isPending ? "Salvando..." : "Salvar CNPJs"}
        </Button>
        <Button size="sm" variant="secondary" onClick={onFechar}>
          Cancelar
        </Button>
        <p id={impedimentoId} className={impedimento ? "m-0 text-xs text-text-muted" : "sr-only"}>
          {impedimento ?? "Tudo certo para salvar."}
        </p>
      </div>
    </div>
  )
}

function LinhaDoCnpj({
  comprador,
  marcado,
  onMarcar,
}: {
  comprador: CompradorDoOrgao
  marcado: boolean
  onMarcar: (marcado: boolean) => void
}) {
  const id = useId()
  return (
    <li>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-2 text-sm text-text-1">
        <Checkbox id={id} className="mt-0.5" checked={marcado} onChange={onMarcar} />
        <span className="min-w-0">
          <span className="font-mono">{cnpjFormatado(comprador.cnpj)}</span>
          <span className="block text-xs text-text-3">{linhaDoComprador(comprador)}</span>
        </span>
      </label>
    </li>
  )
}
