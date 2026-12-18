"use client"

import { useId, useState } from "react"

import { Button, InfoBanner, Tag, ValidationMsg } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { InlineSpinner } from "@/components/shared/estados"
import { useEstadoDaIa, usePreviaDaIaNaDivisao, useSugerirDivisaoComIa } from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import { formatContagemBR } from "@/lib/format"
import type { DadoMascarado, PreviaDaIaNaDivisao, PropostaDeDivisao, SugestoesDaIaNaDivisao } from "@/lib/types"

const ROTULO_DO_DADO: Record<DadoMascarado["tipo"], string> = {
  cpf: "CPF",
  email: "E-mail",
  telefone: "Telefone",
  oab: "OAB",
}

function caracteres(total: number): string {
  return total === 1 ? "1 caractere" : `${formatContagemBR(total)} caracteres`
}

/**
 * O pedido de sugestão da IA para o texto que a divisão deixou sem lugar
 * (ADR-110 do back-end). Antes de enviar, mostra o que iria e o que a máscara
 * tira, deixa tirar trechos e pede a ciência. A sugestão só preenche a
 * conferência: quem confirma é o servidor.
 */
export function SugestaoDaIaNaDivisao({
  processoId,
  proposta,
  codigoDoModelo,
  onSugestoes,
}: {
  processoId: string
  proposta: PropostaDeDivisao
  codigoDoModelo?: string
  onSugestoes: (resultado: SugestoesDaIaNaDivisao) => void
}) {
  const id = useId()
  const estadoDaIa = useEstadoDaIa()
  const previa = usePreviaDaIaNaDivisao(processoId, proposta.tipo, proposta.revisao)
  const sugerir = useSugerirDivisaoComIa(processoId, proposta.tipo, proposta.revisao)
  const [aberta, setAberta] = useState<PreviaDaIaNaDivisao | null>(null)
  const [tirados, setTirados] = useState<ReadonlySet<number>>(new Set())
  const [ciencia, setCiencia] = useState(false)

  const motivoDaIa =
    estadoDaIa === "verificando"
      ? "Verificando a IA..."
      : estadoDaIa === "sem-modelo"
        ? "Nenhum modelo de IA configurado nesta instalação. Escolha os destinos à mão."
        : estadoDaIa === "sem-teto"
          ? "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
          : "A IA sugere o destino só do texto que ficou sem lugar. Nada muda até você confirmar a divisão."

  const abrir = () => {
    sugerir.reset()
    previa.mutate(codigoDoModelo, {
      onSuccess: (dados) => {
        setAberta(dados)
        setTirados(new Set())
        setCiencia(false)
      },
    })
  }

  const alternar = (bloco: number, enviar: boolean) =>
    setTirados((atuais) => {
      const novos = new Set(atuais)
      if (enviar) novos.delete(bloco)
      else novos.add(bloco)
      return novos
    })

  const enviar = () =>
    sugerir.mutate(
      { ...(codigoDoModelo ? { codigoDoModelo } : {}), tirados: [...tirados], ciencia },
      {
        onSuccess: (resultado) => {
          setAberta(null)
          onSugestoes(resultado)
        },
      },
    )

  // O limite do plano abre o aviso próprio (ADR 109): repetir aqui seria dizer a mesma coisa duas vezes.
  const erroDaPrevia = previa.isError ? previa.error : null
  const erroDoEnvio = sugerir.isError && !ehLimiteDaIa(sugerir.error) ? sugerir.error : null
  const vaoNoEnvio = aberta ? aberta.blocos.filter((bloco) => !tirados.has(bloco.bloco)) : []
  const naoCabem = new Set(aberta?.foraDoEnvio ?? [])

  return (
    <section aria-label="Sugestão da IA" className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-4">
      {!aberta && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<IconSparkles size={14} />}
              disabled={estadoDaIa !== "disponivel" || previa.isPending}
              ariaDescribedBy={`${id}-motivo`}
              onClick={abrir}
            >
              Sugerir com IA
            </Button>
            {previa.isPending && <InlineSpinner label="Separando o texto sem lugar... aguarde." />}
          </div>
          <p id={`${id}-motivo`} className="m-0 text-sm text-text-3">
            {motivoDaIa}
          </p>
          {erroDaPrevia && <ValidationMsg type="error" msg={erroDaPrevia.message} />}
        </>
      )}

      {aberta && aberta.blocos.length === 0 && (
        <>
          <InfoBanner tone="info">Todo o texto já tem lugar. Não há o que pedir à IA.</InfoBanner>
          <div>
            <Button size="sm" variant="secondary" onClick={() => setAberta(null)}>
              Fechar
            </Button>
          </div>
        </>
      )}

      {aberta && aberta.blocos.length > 0 && (
        <>
          <p className="m-0 text-sm text-text-2">
            Vai à IA só o texto sem lugar, com os dados pessoais trocados por marcadores. Tire o que não deve ir.
          </p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {aberta.blocos.map((bloco) => {
              const rotulo = bloco.titulo ?? "Texto antes do primeiro título"
              const marcado = !tirados.has(bloco.bloco)
              return (
                <li key={bloco.bloco} className="rounded-md border border-border-soft px-3 py-2">
                  <label className="flex cursor-pointer items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-royal"
                      checked={marcado}
                      aria-label={`Enviar ${rotulo}`}
                      onChange={(e) => alternar(bloco.bloco, e.target.checked)}
                    />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-sm font-semibold break-words text-text-1">{rotulo}</span>
                      <span className="text-xs text-text-3">
                        {caracteres(bloco.tamanho)}
                        {naoCabem.has(bloco.bloco) && " · não cabe no envio"}
                      </span>
                    </span>
                  </label>
                  {bloco.dados.length > 0 && (
                    <ul aria-label={`Dados pessoais em ${rotulo}`} className="m-0 mt-1.5 flex list-none flex-wrap gap-1.5 p-0 pl-6">
                      {bloco.dados.map((dado, indice) => (
                        <li key={indice}>
                          <Tag tone="neutral">
                            {ROTULO_DO_DADO[dado.tipo]}: <span className="font-mono">{dado.valor}</span>
                          </Tag>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>

          {aberta.foraDoEnvio.length > 0 && (
            <InfoBanner tone="warning">
              O texto passa de {aberta.maxChamadas} chamadas de {caracteres(aberta.tamanhoDaChamada)}.{" "}
              {aberta.foraDoEnvio.length === 1
                ? "1 trecho não vai e fica sem sugestão."
                : `${aberta.foraDoEnvio.length} trechos não vão e ficam sem sugestão.`}
            </InfoBanner>
          )}

          <label htmlFor={`${id}-ciencia`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
            <input
              id={`${id}-ciencia`}
              type="checkbox"
              className="mt-0.5 size-4 accent-royal"
              checked={ciencia}
              onChange={(e) => setCiencia(e.target.checked)}
            />
            <span>
              Estou ciente de que os trechos marcados vão para a IA de um terceiro. CPF, e-mail, telefone e OAB saem
              mascarados; nomes de pessoas não são reconhecidos e vão como estão.
            </span>
          </label>

          {erroDoEnvio && <ValidationMsg type="error" msg={erroDoEnvio.message} />}

          <p id={`${id}-envio`} className="sr-only">
            {vaoNoEnvio.length === 0 ? "Marque ao menos um trecho." : ciencia ? "" : "Marque a ciência do envio."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              icon={<IconSparkles size={14} />}
              disabled={!ciencia || vaoNoEnvio.length === 0 || sugerir.isPending}
              ariaDescribedBy={`${id}-envio`}
              onClick={enviar}
            >
              {sugerir.isPending ? "Pedindo a sugestão..." : "Enviar à IA"}
            </Button>
            <Button size="sm" variant="secondary" disabled={sugerir.isPending} onClick={() => setAberta(null)}>
              Cancelar
            </Button>
            {sugerir.isPending && <InlineSpinner label="A IA está lendo o texto... aguarde." />}
          </div>
        </>
      )}
    </section>
  )
}
