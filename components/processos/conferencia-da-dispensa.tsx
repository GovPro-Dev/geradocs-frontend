"use client"

import { PendenciaDoBloco } from "@/components/shared/bloco-recolhivel"
import { InfoBanner, Tag } from "@/components/ui"
import { ContratacaoPreliminar } from "@/components/shared/valor-preliminar"
import { useConferenciaDaDispensa, useValorDaContratacao } from "@/lib/api/hooks"
import type { ConferenciaDaDispensa as ConferenciaDaDispensaDados } from "@/lib/api/procurement-client"
import { formatBRL } from "@/lib/format"

/**
 * A conferência do valor contra o limite da dispensa (Art. 75, I e II).
 *
 * <p>Ela <b>informa e não impede</b>. Dispensa fora das hipóteses legais é
 * nulidade do ato e responsabilização de quem lhe deu causa — mas quem escolhe o
 * fundamento é quem responde pelo processo, e há razão que a plataforma não vê.
 * O que ela não pode é calar sobre uma subtração que sabe fazer.
 *
 * <p>Estados, e não um "ok/não ok": o valor ultrapassa, o inciso ainda não foi
 * declarado, ou o exercício não tem limites cadastrados. Fundi-los faria a
 * pessoa procurar problema de valor onde falta um cadastro.
 *
 * <p>Enquanto o ato de atualização do exercício não é localizado, a conferência
 * usa o último limite oficial e diz isso logo abaixo (ADR-093). Nenhum valor é
 * estimado: o anterior é o menor, e a ressalva avisa que ele será trocado.
 *
 * <p>O valor conferido é o da contratação: o da pesquisa completa ou, sem ela, o
 * do cadastro (§177). Quando é o da pesquisa, a frase diz, porque ele pode ser
 * outro que o do cadastro.
 */
export function ConferenciaDaDispensa({ processoId }: { processoId: string }) {
  const conferencia = useConferenciaDaDispensa(processoId)
  const daPesquisa = useValorDaContratacao(processoId).data?.origem === "PRICE_RESEARCH"

  if (conferencia.isPending || conferencia.isError) return null

  const dados = conferencia.data
  // Fora da dispensa não há o que conferir. O inciso pendente de um pregão não
  // é pendência de coisa nenhuma, e o backend já não o declara.
  if (!dados.ehDispensa) return null

  // O inciso se declara em "Editar Dados", com o resto da capa: aqui só se
  // diz que, sem ele, o valor não é conferido.
  if (dados.fundamentoPendente) {
    return (
      <InfoBanner tone="info">
        <PendenciaDoBloco />
        Declare o inciso do Art. 75 desta dispensa em <strong>Editar Dados</strong>: sem ele, o valor não é
        conferido contra o limite.
      </InfoBanner>
    )
  }

  // Outra hipótese do Art. 75 não tem teto: o campo Fundamento da Dispensa já
  // diz "sem limite de valor", e não há o que conferir.
  if (!dados.aplicavel) return null

  if (dados.limitePendente) {
    return (
      <InfoBanner tone="info">
        Limites de <strong>{dados.exercicio}</strong> não cadastrados: valor não conferido.
      </InfoBanner>
    )
  }

  if (!dados.limiteDeExercicioAnterior) return <Estado dados={dados} processoId={processoId} daPesquisa={daPesquisa} />

  return (
    <div className="flex flex-col gap-1">
      <Estado dados={dados} processoId={processoId} daPesquisa={daPesquisa} />
      <p className="text-xs text-text-3">
        Limite de {dados.exercicioDoLimite} ({dados.decretoDoLimite}). O ato de atualização de {dados.exercicio} ainda
        não foi localizado; quando for, o limite é trocado sozinho.
      </p>
    </div>
  )
}

function Estado({
  dados,
  processoId,
  daPesquisa,
}: {
  dados: ConferenciaDaDispensaDados
  processoId: string
  daPesquisa: boolean
}) {
  /*
    O fracionamento: dez dispensas de vinte mil estouram um limite que nenhuma
    delas estoura sozinha. O Art. 75, § 1º manda somar o exercício, e é isso que
    ninguém vê olhando um processo por vez.
  */
  if (!dados.ultrapassa && dados.totalDoExercicioUltrapassa) {
    return (
      <InfoBanner tone="warning">
        <PendenciaDoBloco />
        Possível fracionamento: a entidade já dispensou{" "}
        <strong>{formatBRL(dados.totalDoExercicio)}</strong> por este inciso em {dados.exercicio},
        acima do limite de <strong>{formatBRL(dados.limite ?? 0)}</strong> (Art. 75, § 1º).
      </InfoBanner>
    )
  }

  if (!dados.ultrapassa) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone="success">Valor dentro do limite da dispensa</Tag>
        <span className="text-xs text-text-3">
          {formatBRL(dados.valorEstimado)}
          {daPesquisa ? " da pesquisa de preços, limite" : ""} de {formatBRL(dados.limite ?? 0)} · {dados.fundamentoLegal}
          {dados.limiteDobrado ? " · em dobro (Art. 75, § 2º)" : ""}
        </span>
        <ContratacaoPreliminar processoId={processoId} compacta />
      </div>
    )
  }

  return (
    <InfoBanner tone="warning">
      <PendenciaDoBloco />
      O valor {daPesquisa ? "da pesquisa de preços, " : "de "}
      <strong>{formatBRL(dados.valorEstimado)}</strong>
      {daPesquisa ? "," : ""} ultrapassa o limite de{" "}
      <strong>{formatBRL(dados.limite ?? 0)}</strong> da dispensa ({dados.fundamentoLegal},{" "}
      {dados.decretoDoLimite}
      {dados.limiteDobrado ? ", em dobro" : ""}). Revise o fundamento ou o valor.{" "}
      <ContratacaoPreliminar processoId={processoId} compacta />
    </InfoBanner>
  )
}
