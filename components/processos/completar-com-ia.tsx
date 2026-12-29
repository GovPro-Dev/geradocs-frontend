"use client"

import { useId, useState } from "react"

import { Button, Checkbox, InfoBanner, Tag, ValidationMsg } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { InlineSpinner } from "@/components/shared/estados"
import { Lista } from "@/components/shared/lista"
import type { PedidoDoCompletar } from "@/lib/api/completar-com-ia-client"
import { useCompletarComIa, useEstadoDaIa, usePreviaDoCompletarComIa } from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import {
  ROTULO_DO_CAMPO,
  resumoDoCompletar,
  temTextoParaIa,
  type CampoLido,
  type EnvioDoArquivo,
  type FonteDaIa,
  type PreviaDoCompletar,
  type ResultadoDoCompletar,
} from "@/lib/dominio"
import { formatContagemBR } from "@/lib/format"
import type { Modalidade } from "@/lib/types"
import { rotuloDoMarcador } from "@/lib/dominio/dado-mascarado"

function caracteres(total: number): string {
  return total === 1 ? "1 caractere" : `${formatContagemBR(total)} caracteres`
}

type Sigilosos = PreviaDoCompletar["sigilosos"]

/** O documento diz que o orçamento é sigiloso: quem declara no processo é o servidor, depois de criá-lo. */
function AvisoDoSigilo({ sigilosos }: { sigilosos: Sigilosos }) {
  if (sigilosos.length === 0) return null
  return (
    <InfoBanner tone="warning">
      {sigilosos.map((aviso) => (
        <span key={`${aviso.origem}-${aviso.trecho}`} className="block break-words">
          {aviso.origem} diz que o orçamento é sigiloso: “{aviso.trecho}”
        </span>
      ))}
      <span className="block">Criado o processo, use “Tornar Sigiloso” para o valor não sair nos documentos.</span>
    </InfoBanner>
  )
}

function situacao(envio: EnvioDoArquivo, total: number): string {
  switch (envio) {
    case "inteiro":
      return caracteres(total)
    case "cortado":
      return `${caracteres(total)} · vai até onde cabe`
    case "fora":
      return "Não cabe no envio"
    case "anterior":
      return "Revisão anterior: não vai"
    case "sem-texto":
      return "Sem texto: não vai"
  }
}

/**
 * "Completar com IA" nos Dados do Processo da incorporação (ADR-144 do
 * back-end, §161). Antes de enviar, mostra os arquivos na ordem em que vão, o
 * que fica de fora e o que a máscara troca, e pede a ciência. As sugestões só
 * preenchem os campos vazios; nada é gravado até criar o processo.
 */
export function CompletarComIa({
  fontes,
  campos,
  leitura,
  lendo,
  modalidade,
  onSugestoes,
}: {
  fontes: FonteDaIa[]
  /** Os campos vazios: só eles vão. */
  campos: CampoLido[]
  /** O código desta incorporação, o mesmo em todos os envios. */
  leitura: string
  /** Quantos arquivos ainda estão sendo lidos. */
  lendo: number
  modalidade?: Modalidade
  onSugestoes: (resultado: ResultadoDoCompletar) => void
}) {
  const id = useId()
  const estadoDaIa = useEstadoDaIa()
  const previa = usePreviaDoCompletarComIa()
  const completar = useCompletarComIa()
  const [aberta, setAberta] = useState<{ pedido: PedidoDoCompletar; previa: PreviaDoCompletar } | null>(null)
  const [ciencia, setCiencia] = useState(false)
  const [ultimo, setUltimo] = useState<{ sugeridos: number; pedidos: number; faltaram: CampoLido[]; divergem: CampoLido[]; sigilosos: Sigilosos } | null>(null)

  const temTexto = temTextoParaIa(fontes)
  const motivo =
    estadoDaIa === "verificando"
      ? "Verificando a IA..."
      : estadoDaIa === "sem-modelo"
        ? "Nenhum modelo de IA configurado nesta instalação. Preencha os campos à mão."
        : estadoDaIa === "sem-teto"
          ? "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
          : lendo > 0
            ? "Espere terminar a leitura dos documentos."
            : !temTexto
              ? "Nenhum documento vigente com texto para a IA ler."
              : campos.length === 0
                ? "Todos os campos estão preenchidos. A IA só completa os vazios."
                : "A IA lê os documentos anexados e sugere só os campos vazios, com a origem e o trecho. Nada é gravado até você criar o processo."
  const pode = estadoDaIa === "disponivel" && lendo === 0 && temTexto && campos.length > 0

  const abrir = () => {
    completar.reset()
    const pedido = { fontes, campos, ...(modalidade ? { modalidade } : {}) }
    previa.mutate(pedido, {
      onSuccess: (dados) => {
        setAberta({ pedido, previa: dados })
        setCiencia(false)
      },
    })
  }

  const enviar = () => {
    if (!aberta) return
    completar.mutate(
      { ...aberta.pedido, leitura, ciencia },
      {
        onSuccess: (resultado) => {
          setAberta(null)
          const divergem = resultado.divergencias.map((divergencia) => divergencia.campo)
          setUltimo({
            sugeridos: resultado.sugestoes.length,
            pedidos: aberta.pedido.campos.length,
            faltaram: resultado.faltaram.filter((campo) => !divergem.includes(campo)),
            divergem,
            sigilosos: resultado.sigilosos,
          })
          onSugestoes(resultado)
        },
      },
    )
  }

  // O limite do plano abre o aviso próprio (ADR 109): repetir aqui seria dizer a mesma coisa duas vezes.
  const erroDaPrevia = previa.isError ? previa.error : null
  const erroDoEnvio = completar.isError && !ehLimiteDaIa(completar.error) ? completar.error : null
  const vao = aberta ? aberta.previa.arquivos.filter((arquivo) => arquivo.envio === "inteiro" || arquivo.envio === "cortado") : []
  const naoCoube = aberta?.previa.arquivos.some((arquivo) => arquivo.envio === "cortado" || arquivo.envio === "fora") ?? false

  return (
    <section aria-label="Completar com IA" className="mb-4 flex flex-col gap-2.5 rounded-card border border-border bg-surface p-4">
      {!aberta && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<IconSparkles size={14} />}
              disabled={!pode || previa.isPending}
              ariaDescribedBy={`${id}-motivo`}
              onClick={abrir}
            >
              Completar com IA
            </Button>
            {previa.isPending && <InlineSpinner label="Separando o texto dos documentos... aguarde." />}
          </div>
          <p id={`${id}-motivo`} className="m-0 text-sm text-text-3">
            {motivo}
          </p>
          {ultimo && (
            <p role="status" className="m-0 text-sm text-text-2">
              {resumoDoCompletar(ultimo.sugeridos, ultimo.pedidos)}
              {ultimo.faltaram.length > 0 &&
                ` Ficaram sem sugestão: ${ultimo.faltaram.map((campo) => ROTULO_DO_CAMPO[campo]).join(", ")}.`}
            </p>
          )}
          {ultimo && ultimo.divergem.length > 0 && (
            <InfoBanner tone="warning">
              Os documentos divergem em: {ultimo.divergem.map((campo) => ROTULO_DO_CAMPO[campo]).join(", ")}. Os valores
              estão embaixo de cada campo: escolha o certo.
            </InfoBanner>
          )}
          {ultimo && <AvisoDoSigilo sigilosos={ultimo.sigilosos} />}
          {erroDaPrevia && <ValidationMsg type="error" msg={erroDaPrevia.message} />}
        </>
      )}

      {aberta && (
        <>
          <p className="m-0 text-sm text-text-2">
            Vão à IA os documentos vigentes, na ordem abaixo, com CPF, RG, matrícula, conta bancária, e-mail, telefone e OAB trocados por marcadores.
            Nomes de pessoas não são reconhecidos e vão como estão.
          </p>
          <div className="flex flex-wrap items-center gap-1.5 text-sm text-text-3">
            <span>Campos a completar:</span>
            {aberta.pedido.campos.map((campo) => (
              <Tag key={campo} tone="neutral">
                {ROTULO_DO_CAMPO[campo]}
              </Tag>
            ))}
          </div>
          <Lista dentro rotulo="Documentos do envio">
            {aberta.previa.arquivos.map((arquivo, indice) => (
              <li
                key={`${arquivo.origem}-${indice}`}
                className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
              >
                <span className={`min-w-0 break-words ${arquivo.envio === "inteiro" || arquivo.envio === "cortado" ? "font-semibold text-text-1" : "text-text-3"}`}>
                  {arquivo.origem}
                </span>
                <span className="text-xs text-text-3">{situacao(arquivo.envio, arquivo.caracteres)}</span>
              </li>
            ))}
          </Lista>
          <p className="m-0 text-sm text-text-3">
            {caracteres(aberta.previa.caracteres)} no envio.{" "}
            {aberta.previa.mascarados.length === 0
              ? "Nenhum dado pessoal reconhecido."
              : `Trocados por marcadores: ${aberta.previa.mascarados
                  .map((item) => `${rotuloDoMarcador(item.marcador)} ${formatContagemBR(item.quantidade)}`)
                  .join(", ")}.`}
          </p>
          <AvisoDoSigilo sigilosos={aberta.previa.sigilosos} />
          {naoCoube && (
            <InfoBanner tone="warning">
              O texto passa do limite de um envio: o que não coube fica de fora, e a IA lê só o que vai.
            </InfoBanner>
          )}

          <label htmlFor={`${id}-ciencia`} className="flex cursor-pointer items-start gap-2 text-sm text-text-2">
            <Checkbox checked={ciencia} onChange={setCiencia} id={`${id}-ciencia`} className="mt-0.5" />
            <span>
              Estou ciente de que o texto destes documentos vai para a IA de um terceiro, e de que o envio fica
              registrado na trilha do órgão.
            </span>
          </label>

          {erroDoEnvio && <ValidationMsg type="error" msg={erroDoEnvio.message} />}

          <p id={`${id}-envio`} className="sr-only">
            {vao.length === 0 ? "Nenhum documento vai no envio." : ciencia ? "" : "Marque a ciência do envio."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              icon={<IconSparkles size={14} />}
              disabled={!ciencia || vao.length === 0 || completar.isPending}
              ariaDescribedBy={`${id}-envio`}
              onClick={enviar}
            >
              {completar.isPending ? "Pedindo as sugestões..." : "Enviar à IA"}
            </Button>
            <Button size="sm" variant="secondary" disabled={completar.isPending} onClick={() => setAberta(null)}>
              Cancelar
            </Button>
            {completar.isPending && <InlineSpinner label="A IA está lendo os documentos... aguarde." />}
          </div>
        </>
      )}
    </section>
  )
}
