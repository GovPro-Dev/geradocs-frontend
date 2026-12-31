"use client"

import { useId, useState } from "react"

import { Button, Dropdown, FormField, Input } from "@/components/ui"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import type { EscolhasDoEdital } from "@/lib/api/escolhas-do-edital-client"
import { useEscolhasDoEdital, useGravarEscolhasDoEdital, useOrcamentoSigiloso } from "@/lib/api/hooks"
import {
  camposDasEscolhas,
  escolhasDosCampos,
  HIPOTESES,
  MODOS_DE_DISPUTA,
  oQueImpedeGravar,
  resumoDasEscolhas,
  temDisputa,
  type CamposDasEscolhas,
} from "@/lib/dominio/escolhas-do-edital"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { Modalidade, TipoDocumento } from "@/lib/types"

const NAO_DECIDI = { value: "", label: "Ainda não decidi" }
const SIM_OU_NAO = [NAO_DECIDI, { value: "sim", label: "Sim" }, { value: "nao", label: "Não" }]
const MESES = [NAO_DECIDI, ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? "1 mês" : `${i + 1} meses` }))]
const opcoesDe = (mapa: Record<string, string>) => [
  NAO_DECIDI,
  ...Object.entries(mapa).map(([value, label]) => ({ value, label })),
]

type Props = {
  processoId: string
  modalidade: Modalidade
  documentos: readonly TipoDocumento[]
  somenteLeitura: boolean
}

/**
 * As escolhas do edital, do aviso e da ata que nenhum outro campo do processo guarda (ADR-190 do back-end).
 *
 * Tudo é opcional e nada trava: com a escolha, a IA escreve a cláusula decidida; sem ela, deixa os colchetes e avisa.
 */
export function EscolhasDoEditalDoProcesso(props: Props) {
  const escolhas = useEscolhasDoEdital(props.processoId)
  if (escolhas.isPending) return null
  if (escolhas.isError) {
    return <p className="m-0 mt-3 text-sm text-danger">Não foi possível ler as escolhas do edital e da ata.</p>
  }
  return <Escolhas {...props} gravadas={escolhas.data} />
}

function Escolhas({ processoId, modalidade, documentos, somenteLeitura, gravadas }: Props & { gravadas: EscolhasDoEdital }) {
  const showToast = useToast()
  const gravar = useGravarEscolhasDoEdital(processoId)
  const sigilo = useOrcamentoSigiloso(processoId)
  const [aberto, setAberto] = useState(false)
  const base = camposDasEscolhas(gravadas)
  const [campos, setCampos] = useState(base)
  const id = useId()
  const chave = `escolhas-do-edital:${processoId}`
  const local = useRascunhoLocal(aberto ? chave : null, campos, base, setCampos)
  useAbrirComRascunho(somenteLeitura ? null : chave, () => setAberto(true))

  const resumo = resumoDasEscolhas(gravadas)
  const impede = oQueImpedeGravar(campos)
  const trocar = (campo: keyof CamposDasEscolhas) => (valor: string) => setCampos((atuais) => ({ ...atuais, [campo]: valor }))
  const fechar = () => {
    local.concluir()
    setAberto(false)
  }
  const salvar = () =>
    gravar.mutate(escolhasDosCampos(campos), {
      onSuccess: () => {
        fechar()
        showToast("Escolhas gravadas. A IA passa a escrever as cláusulas com elas.")
      },
      onError: (erro) => showToast(erro.message || "Não foi possível gravar as escolhas."),
    })

  const lista = (campo: keyof CamposDasEscolhas, rotulo: string, opcoes: { value: string; label: string }[]) => (
    <FormField label={rotulo} htmlFor={`${id}-${campo}`}>
      <Dropdown id={`${id}-${campo}`} value={campos[campo]} onChange={trocar(campo)} options={opcoes} />
    </FormField>
  )
  const texto = (campo: keyof CamposDasEscolhas, rotulo: string, exemplo: string) => (
    <FormField label={rotulo} htmlFor={`${id}-${campo}`}>
      <Input
        id={`${id}-${campo}`}
        value={campos[campo]}
        onChange={(e) => trocar(campo)(e.target.value)}
        placeholder={exemplo}
      />
    </FormField>
  )

  return (
    <section
      aria-label="Escolhas do Edital e da Ata"
      className="mt-3 flex flex-col gap-2.5 rounded-xl border border-border bg-ice px-4 py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 min-w-0 flex-[1_1_260px] text-sm break-words text-text-2">
          <strong>Escolhas do edital e da ata.</strong>{" "}
          {resumo.length > 0
            ? `${resumo.join(". ")}.`
            : "Nenhuma informada. São opcionais: sem elas, a IA deixa os colchetes para completar."}
        </p>
        {!somenteLeitura && !aberto && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setCampos(base)
              setAberto(true)
            }}
          >
            {resumo.length > 0 ? "Alterar Escolhas" : "Informar Escolhas"}
          </Button>
        )}
      </div>

      {aberto && !somenteLeitura && (
        <div className="@container flex flex-col gap-2.5">
          {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
          <div className="grid grid-cols-1 gap-2.5 @md:grid-cols-2">
            {modalidade === "Credenciamento" && lista("hipotese", "Hipótese do Credenciamento", opcoesDe(HIPOTESES))}
            {temDisputa(modalidade, documentos) && (
              <>
                {lista("modoDeDisputa", "Modo de Disputa", opcoesDe(MODOS_DE_DISPUTA))}
                {campos.modoDeDisputa !== "fechado" &&
                  texto("intervaloEntreLances", "Intervalo Mínimo entre Lances", "Ex: R$ 0,50 ou 1%")}
                {texto("plataforma", "Plataforma Eletrônica", "Ex: Compras.gov.br")}
              </>
            )}
            {/* Com o sigilo declarado, a pergunta já tem resposta. */}
            {sigilo.data?.sigiloso === false &&
              lista("orcamentoPublico", "Publicar o Orçamento", [NAO_DECIDI, { value: "sim", label: "Sim" }])}
            {lista("registroDePrecos", "Registro de Preços", SIM_OU_NAO)}
            {campos.registroDePrecos === "sim" && (
              <>
                {lista("vigenciaDaAta", "Vigência Inicial da Ata", MESES)}
                {lista("renovaQuantitativo", "Renovar o Quantitativo na Prorrogação", SIM_OU_NAO)}
                {lista("aceitaAdesao", "Aceitar Adesão de Outros Órgãos", SIM_OU_NAO)}
                {texto("quantidadeMinima", "Quantidade Mínima a Cotar", "Ex: 100% do item")}
              </>
            )}
          </div>
          <p id={`${id}-motivo`} className="m-0 text-xs text-text-muted">
            {impede ?? "Deixe em “Ainda não decidi” o que faltar. Nada aqui impede de seguir."}
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button size="sm" disabled={impede !== null || gravar.isPending} ariaDescribedBy={`${id}-motivo`} onClick={salvar}>
              {gravar.isPending ? "Gravando..." : "Gravar Escolhas"}
            </Button>
            <Button size="sm" variant="ghost" disabled={gravar.isPending} onClick={fechar}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
