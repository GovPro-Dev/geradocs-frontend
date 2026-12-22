"use client"

import { useId, useState } from "react"

import { CartaoComLateral } from "@/components/configuracoes/cartao-com-lateral"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { Button, FormField, Input, ValidationMsg } from "@/components/ui"
import { useDimensionamento } from "@/lib/api/hooks"
import type { Dimensionamento } from "@/lib/api/implantation-client"
import { formatContagemBR } from "@/lib/format"
import { errosDoDimensionamento, inteiroDigitado } from "@/lib/implantacao/dimensionamento"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"

/**
 * Número de servidores e média de processos por mês, declarados pelo órgão
 * (ADR-097 do back-end), com o uso real do mês ao lado.
 *
 * <p>É informação do órgão: não muda limite nem teto. Ninguém precisa agir
 * sobre a diferença entre o declarado e o real.
 */
export function DadosDoOrgao() {
  const { dimensionamento } = useDimensionamento()
  if (dimensionamento.isPending) return <LoadingState label="Carregando os dados do órgão..." />
  if (dimensionamento.isError) {
    return <ErrorState message={dimensionamento.error?.message} onRetry={() => void dimensionamento.refetch()} />
  }
  // A versão muda a cada salvamento: o formulário recomeça do que foi gravado.
  return <Formulario key={dimensionamento.data.versao ?? "novo"} dados={dimensionamento.data} />
}

function Formulario({ dados }: { dados: Dimensionamento }) {
  const { declarar } = useDimensionamento()
  const showToast = useToast()
  const [servidores, setServidores] = useState(dados.servidores === null ? "" : String(dados.servidores))
  const [processosPorMes, setProcessosPorMes] = useState(
    dados.processosPorMes === null ? "" : String(dados.processosPorMes),
  )
  const [tentou, setTentou] = useState(false)
  const motivoId = useId()
  // Os números digitados e não salvos voltam depois de atualizar (§150).
  const [base] = useState(() => ({ servidores, processosPorMes }))
  const local = useRascunhoLocal("dimensionamento", { servidores, processosPorMes }, base, (valores) => {
    setServidores(valores.servidores)
    setProcessosPorMes(valores.processosPorMes)
  })

  const erros = errosDoDimensionamento(servidores, processosPorMes)
  const temErro = Object.keys(erros).length > 0
  const mudou =
    inteiroDigitado(servidores) !== dados.servidores || inteiroDigitado(processosPorMes) !== dados.processosPorMes

  const salvar = () => {
    setTentou(true)
    if (temErro) return
    declarar.mutate(
      {
        servidores: inteiroDigitado(servidores) as number,
        processosPorMes: inteiroDigitado(processosPorMes) as number,
        versao: dados.versao,
      },
      {
        onSuccess: () => {
          local.concluir()
          showToast("Dados do órgão salvos.")
        },
        onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível salvar os dados do órgão."),
      },
    )
  }

  return (
    <>
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} className="mb-3" />
      <CartaoComLateral
        lateral={
          <p className="m-0 text-center text-sm text-text-3">
            Processos abertos neste mês{" "}
            <strong className="my-1 block font-display text-2xl font-extrabold text-text-1">
              {formatContagemBR(dados.processosAbertosNoMes)}
            </strong>
            {dados.processosPorMes !== null && <> média declarada: {formatContagemBR(dados.processosPorMes)}</>}
          </p>
        }
      >
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-56 flex-1">
            <FormField label="Número de servidores do órgão" required>
              <Input
                value={servidores}
                onChange={(e) => setServidores(e.target.value)}
                ariaLabel="Número de servidores do órgão"
                placeholder="Ex.: 120"
              />
              {tentou && erros.servidores && <ValidationMsg type="error" msg={erros.servidores} />}
            </FormField>
          </div>
          <div className="min-w-56 flex-1">
            <FormField label="Média de processos por mês" required>
              <Input
                value={processosPorMes}
                onChange={(e) => setProcessosPorMes(e.target.value)}
                ariaLabel="Média de processos de contratação por mês"
                placeholder="Ex.: 6"
              />
              {tentou && erros.processosPorMes && <ValidationMsg type="error" msg={erros.processosPorMes} />}
            </FormField>
          </div>
          {/* Na linha dos campos: a margem é a altura do rótulo deles. */}
          <div className="sm:mt-7">
            {!mudou && (
              <p id={motivoId} className="sr-only">
                Nada mudou desde o último salvamento.
              </p>
            )}
            <Button
              size="lg"
              onClick={salvar}
              disabled={!mudou || declarar.isPending}
              ariaDescribedBy={!mudou ? motivoId : undefined}
            >
              {declarar.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </div>
      </CartaoComLateral>
    </>
  )
}
