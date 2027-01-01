"use client"

import { useId, useState } from "react"

import { Button, Checkbox, DateInput, Dropdown, FormField, InfoBanner, Input, Tag, Textarea } from "@/components/ui"
import { Lista } from "@/components/shared/lista"
import { useToast } from "@/components/shared/providers"
import type { ItemNaAta, LeituraDaAta, SituacaoDoItemNaAta } from "@/lib/api/ata-client"
import {
  useAlternativasDeMercado,
  useGuardarLeituraDaAta,
  useLeiturasDaAta,
  useRegistrarAlternativaDeMercado,
} from "@/lib/api/hooks"
import { alternativaDaAta, itensParaGuardar, marcasIniciais, oQueFaltaNaLeitura } from "@/lib/dominio/leitura-da-ata"
import { formatData, formatPrecoUnitario, formatQuantidadeBR } from "@/lib/format"

const SITUACAO: Record<SituacaoDoItemNaAta, { rotulo: string; tom: "success" | "warning" | "neutral" }> = {
  coberto: { rotulo: "Na ATA", tom: "success" },
  falta_quantidade: { rotulo: "Quantidade Menor que a do Processo", tom: "warning" },
  conferir_quantidade: { rotulo: "Confira a Quantidade", tom: "warning" },
  nao_localizado: { rotulo: "Não Localizado na ATA", tom: "warning" },
  nao_lido: { rotulo: "Não Comparado", tom: "neutral" },
}

function detalhes(item: Pick<ItemNaAta, "quantidade" | "unidade" | "precoUnitario">): string {
  return [
    item.quantidade === null ? "" : `${formatQuantidadeBR(item.quantidade)}${item.unidade ? ` ${item.unidade}` : ""}`,
    item.precoUnitario === null ? "" : `${formatPrecoUnitario(item.precoUnitario)} por unidade`,
  ]
    .filter(Boolean)
    .join(" · ")
}

/** A escolha de criar a alternativa com o que a ATA diz, no lugar de guardar numa que já existe. */
const NOVA = "nova"

/**
 * Os itens do processo diante da ATA e a leitura conferida, guardada na alternativa do ETP (ADR-190 do back-end).
 *
 * Só o que a pessoa conferiu vai para os documentos: ela marca o que a ATA registra, ajusta o cabeçalho e guarda. A
 * alternativa é criada junto, e a leitura da ATA já guardada volta para a dela (decisão 217). O item que não foi comparado e ficou sem marca não é dito como ausente: ele não é guardado.
 */
export function GuardarLeituraDaAta({
  processoId,
  leitura,
  onGuardada,
}: {
  processoId: string
  leitura: LeituraDaAta
  onGuardada: () => void
}) {
  const alternativas = useAlternativasDeMercado(processoId)
  const guardadas = useLeiturasDaAta(processoId)
  const { guardar } = useGuardarLeituraDaAta(processoId)
  const registrar = useRegistrarAlternativaDeMercado(processoId)
  const showToast = useToast()
  const id = useId()
  /** A que esta leitura criou: se guardar falhar depois, a nova tentativa não cria outra. */
  const [criada, setCriada] = useState<string | null>(null)
  const [marcados, setMarcados] = useState(() => marcasIniciais(leitura.itens))
  const [alternativaId, setAlternativaId] = useState<string | null>(leitura.noPncp?.alternativaId ?? null)
  const [numero, setNumero] = useState(leitura.noPncp?.numero ?? "")
  const [orgao, setOrgao] = useState(leitura.orgaoGerenciador ?? leitura.noPncp?.orgao ?? "")
  const [vigencia, setVigencia] = useState(leitura.dataDaVigencia ?? "")
  const [objeto, setObjeto] = useState(leitura.objetoDaAta ?? "")

  const existentes = (alternativas.data ?? []).map((alternativa) => ({ value: alternativa.id, label: alternativa.nome }))
  const opcoes = [{ value: NOVA, label: "Criar a Alternativa desta ATA" }, ...existentes]
  // A recém-criada vale enquanto a lista não volta do servidor com ela.
  const existe = (alvo: string | null | undefined) =>
    existentes.some(({ value }) => value === alvo) || (alvo === criada && (alternativas.isFetching || guardar.isPending))
  const daMesmaAta = guardadas.data?.find(
    (outra) => numero.trim() !== "" && outra.numero === numero.trim() && outra.orgaoGerenciador === orgao.trim(),
  )?.alternativaId
  // A alternativa pode ter sido apagada depois da leitura: só vale a que está na lista.
  const escolhida =
    alternativaId !== null && (alternativaId === NOVA || existe(alternativaId))
      ? alternativaId
      : daMesmaAta && existe(daMesmaAta)
        ? daMesmaAta
        : NOVA
  const falta = oQueFaltaNaLeitura({ orgao, numero, objeto })
  const substitui = guardadas.data?.some((outra) => outra.alternativaId === escolhida) ?? false
  const ocupado = guardar.isPending || registrar.isPending || !alternativas.isSuccess || guardadas.isPending

  const alternar = (posicao: number) => {
    const novos = new Set(marcados)
    if (!novos.delete(posicao)) novos.add(posicao)
    setMarcados(novos)
  }

  const guardarEm = (alvo: string) =>
    guardar.mutate(
      {
        alternativaId: alvo,
        numero: numero.trim() || null,
        orgaoGerenciador: orgao.trim(),
        vigenteAte: vigencia || null,
        objetoDaAta: objeto.trim() || null,
        itens: itensParaGuardar(leitura.itens, marcados),
      },
      {
        onSuccess: () => {
          showToast("Leitura guardada. O ETP e os demais documentos já podem citá-la.")
          onGuardada()
        },
        onError: (erro) => showToast(erro.message || "Não foi possível guardar a leitura."),
      },
    )

  const salvar = () => {
    if (escolhida !== NOVA) return guardarEm(escolhida)
    registrar.mutate(alternativaDaAta({ orgao, numero, objeto, vigencia: vigencia ? formatData(vigencia) : "" }), {
      onSuccess: ({ id: nova }) => {
        setCriada(nova)
        setAlternativaId(nova)
        guardarEm(nova)
      },
      onError: (erro) => showToast(erro.message || "Não foi possível criar a alternativa."),
    })
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border-soft pt-3">
      {leitura.itens.length > 0 && (
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1.5 p-0 text-sm font-bold text-text-1">Itens do Processo na ATA</legend>
          <Lista dentro>
            {leitura.itens.map((item, posicao) => (
              <li key={posicao}>
                <label htmlFor={`${id}-${posicao}`} className="flex cursor-pointer items-start gap-2.5 text-sm text-text-2">
                  <Checkbox
                    id={`${id}-${posicao}`}
                    checked={marcados.has(posicao)}
                    onChange={() => alternar(posicao)}
                    className="mt-0.5"
                  />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="break-words text-text-1">{item.descricao}</span>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Tag tone={SITUACAO[item.situacao].tom}>{SITUACAO[item.situacao].rotulo}</Tag>
                      {detalhes(item)}
                    </span>
                    {item.trecho && <span className="break-words text-text-3">“{item.trecho}”</span>}
                  </span>
                </label>
              </li>
            ))}
          </Lista>
          <p className="m-0 mt-1.5 text-xs text-text-3">Deixe marcados os itens que a ATA registra.</p>
        </fieldset>
      )}

      {leitura.noPncp && (
        <InfoBanner tone={leitura.noPncp.avisos.length > 0 ? "warning" : "info"}>
          No PNCP: ATA {leitura.noPncp.numero}, {leitura.noPncp.orgao}, vigente até {formatData(leitura.noPncp.vigenteAte)}.
          {leitura.noPncp.avisos.map((aviso) => (
            <span key={aviso} className="block">
              {aviso}
            </span>
          ))}
        </InfoBanner>
      )}

        <div className="@container flex flex-col gap-2.5">
          <div className="grid grid-cols-1 gap-2.5 @sm:grid-cols-2">
            <FormField label="Alternativa de Mercado" required htmlFor={`${id}-alternativa`}>
              <Dropdown id={`${id}-alternativa`} value={escolhida} onChange={setAlternativaId} options={opcoes} />
            </FormField>
            <FormField label="Órgão Gerenciador" required htmlFor={`${id}-orgao`}>
              <Input id={`${id}-orgao`} value={orgao} onChange={(e) => setOrgao(e.target.value)} />
            </FormField>
            <FormField label="Número da ATA" htmlFor={`${id}-numero`}>
              <Input
                id={`${id}-numero`}
                value={numero}
                onChange={(e) => setNumero(e.target.value)}
                placeholder="Ex: 12/2026"
              />
            </FormField>
            <FormField label="Vigente até" htmlFor={`${id}-vigencia`}>
              <DateInput id={`${id}-vigencia`} value={vigencia} onChange={setVigencia} />
            </FormField>
          </div>
          <FormField label="Objeto da ATA" htmlFor={`${id}-objeto`}>
            <Textarea id={`${id}-objeto`} value={objeto} onChange={(e) => setObjeto(e.target.value)} rows={2} />
          </FormField>
          <span>
            <Button
              size="sm"
              disabled={falta !== null || ocupado}
              ariaDescribedBy={`${id}-motivo`}
              onClick={salvar}
            >
              {guardar.isPending || registrar.isPending
                ? "Guardando..."
                : escolhida === NOVA
                  ? "Guardar e Criar Alternativa"
                  : "Guardar na Alternativa"}
            </Button>
          </span>
          <p id={`${id}-motivo`} className="m-0 text-xs text-text-3">
            {falta ??
              (substitui
                ? "Esta leitura substitui a que está guardada na alternativa."
                : escolhida === NOVA
                  ? "A adesão entra nas alternativas com o que está acima. Você escolhe a solução depois."
                  : "Guardada, a leitura passa a valer para o ETP e os demais documentos.")}
          </p>
        </div>
    </div>
  )
}

/** As leituras já guardadas, com o que os documentos usam de cada uma. */
export function LeiturasDaAtaGuardadas({ processoId }: { processoId: string }) {
  const leituras = useLeiturasDaAta(processoId)
  const alternativas = useAlternativasDeMercado(processoId)
  const { tirar } = useGuardarLeituraDaAta(processoId)
  const showToast = useToast()

  if (leituras.isError) {
    return (
      <div className="mt-2.5">
        <InfoBanner tone="warning">Não foi possível carregar as leituras de ATA guardadas. Recarregue a página.</InfoBanner>
      </div>
    )
  }
  if (!leituras.data || leituras.data.length === 0) return null

  return (
    <section aria-label="Leituras de ATA guardadas" className="mt-2.5 rounded-card border border-border bg-surface px-4 py-3.5">
      <h4 className="m-0 mb-1.5 font-display text-base font-bold text-text-1">Leituras de ATA Guardadas</h4>
      <Lista dentro>
        {leituras.data.map((leitura) => {
          const nome = alternativas.data?.find((alternativa) => alternativa.id === leitura.alternativaId)?.nome
          const registrados = leitura.itens.filter((item) => item.registrado)
          return (
            <li key={leitura.alternativaId} className="flex flex-wrap items-start justify-between gap-2 text-sm text-text-2">
              <span className="flex min-w-0 flex-col gap-0.5">
                <strong className="text-text-1">{nome ?? "Alternativa de mercado"}</strong>
                <span className="break-words">
                  {["ATA", leitura.numero].filter(Boolean).join(" ")}, {leitura.orgaoGerenciador}
                  {leitura.vigenteAte ? `, vigente até ${formatData(leitura.vigenteAte)}` : ", sem vigência informada"}
                </span>
                {registrados.map((item, posicao) => (
                  <span key={posicao} className="break-words text-text-3">
                    {[item.descricao, detalhes(item)].filter(Boolean).join(": ")}
                  </span>
                ))}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={tirar.isPending}
                onClick={() =>
                  tirar.mutate(leitura.alternativaId, {
                    onSuccess: () => showToast("Leitura tirada da alternativa."),
                    onError: (erro) => showToast(erro.message || "Não foi possível tirar a leitura."),
                  })
                }
              >
                Tirar Leitura
              </Button>
            </li>
          )
        })}
      </Lista>
    </section>
  )
}
