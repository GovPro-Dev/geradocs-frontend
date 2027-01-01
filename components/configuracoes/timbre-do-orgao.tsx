"use client"

import { Fragment, useState } from "react"

import { Button, FileButton, FileUpload, Textarea } from "@/components/ui"
import { IconImage } from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { Dica } from "@/components/shared/suspenso"
import { CartaoComLateral } from "@/components/configuracoes/cartao-com-lateral"
import { PreviaDoTimbre } from "@/components/configuracoes/previa-do-timbre"
import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import {
  useBrasao,
  useEnviarBrasao,
  useRemoverBrasao,
  useSalvarTextosDoTimbre,
  useSessao,
  useTimbre,
} from "@/lib/api/hooks"
import { FORMATOS_DE_BRASAO, TAMANHO_MAXIMO_DO_BRASAO } from "@/lib/api/access-client"
import { formatarBytes } from "@/lib/format"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import { VARIAVEIS_DO_TIMBRE, erroTextoDoTimbre } from "@/lib/validacao/campos"

const ID_DA_SECAO = "timbre"
const DESCRICAO = "O brasão, o cabeçalho e o rodapé que saem em todo documento do órgão."
const LIMITES_DO_BRASAO = "PNG ou JPEG, até 512 KB"

/**
 * Timbragem do órgão: brasão, cabeçalho e rodapé (ADR-026).
 *
 * As três coisas saem na mesma folha: dividem um cartão, com a prévia da folha
 * na outra coluna. É a primeira seção dos Padrões do Órgão (§163). O salvar fica
 * logo abaixo dos campos dele; o brasão vai para o servidor ao ser escolhido.
 */
export function TimbreDoOrgao() {
  const showToast = useToast()
  const { data: sessao } = useSessao()
  const entidadeId = sessao?.entidade?.id
  const timbre = useTimbre(entidadeId)
  const brasaoUrl = useBrasao(entidadeId, timbre.data?.temBrasao ?? false)
  const salvarTimbre = useSalvarTextosDoTimbre(entidadeId)
  const enviarBrasaoDoNome = useEnviarBrasao(entidadeId)
  const removerBrasaoDoNome = useRemoverBrasao(entidadeId)

  const [cabecalho, setCabecalho] = useState("")
  const [rodape, setRodape] = useState("")
  const erroDoCabecalho = erroTextoDoTimbre(cabecalho, "O cabeçalho")
  const erroDoRodape = erroTextoDoTimbre(rodape, "O rodapé")
  const [timbreSincronizado, setTimbreSincronizado] = useState<number | null>(null)

  // O timbre vem do servidor. Semeia uma vez, e de novo a cada versão nova:
  // salvar sobe a versão, e o formulário precisa refletir o que foi gravado.
  if (timbre.data && timbreSincronizado !== timbre.data.versao) {
    setTimbreSincronizado(timbre.data.versao)
    setCabecalho(timbre.data.cabecalho)
    setRodape(timbre.data.rodape)
  }

  // O cabeçalho e o rodapé digitados e não salvos voltam depois de atualizar (§150).
  const sincronizado = timbre.data !== undefined && timbreSincronizado === timbre.data.versao
  const local = useRascunhoLocal(
    sincronizado && entidadeId ? `timbre:${entidadeId}` : null,
    { cabecalho, rodape },
    { cabecalho: timbre.data?.cabecalho ?? "", rodape: timbre.data?.rodape ?? "" },
    (valores) => {
      setCabecalho(valores.cabecalho)
      setRodape(valores.rodape)
    },
  )

  if (timbre.isPending) {
    return (
      <SecaoDaPagina id={ID_DA_SECAO} titulo="Timbre" descricao={DESCRICAO} recolhida>
        <LoadingState label="Carregando o timbre..." />
      </SecaoDaPagina>
    )
  }
  if (timbre.isError) {
    return (
      <SecaoDaPagina id={ID_DA_SECAO} titulo="Timbre" descricao={DESCRICAO} recolhida>
        <div className="rounded-card border border-border bg-surface">
          <ErrorState onRetry={() => void timbre.refetch()} />
        </div>
      </SecaoDaPagina>
    )
  }

  /**
   * O brasão vai para o servidor (ADR-026).
   *
   * <p>Antes ele virava data URL e morria no estado da tela: a entidade
   * "configurava" o timbre, recarregava e ele sumia — e nenhum documento saía
   * com ele.
   */
  const selecionarBrasao = (arquivo: File) => {
    // A janela de arquivos já filtra; o arquivo solto na área, não.
    if (!FORMATOS_DE_BRASAO.split(",").includes(arquivo.type)) {
      showToast("O brasão precisa ser PNG ou JPEG.")
      return
    }
    if (arquivo.size > TAMANHO_MAXIMO_DO_BRASAO) {
      showToast(
        `O brasão tem ${formatarBytes(arquivo.size)} e o limite é ${formatarBytes(TAMANHO_MAXIMO_DO_BRASAO)}.`,
      )
      return
    }
    enviarBrasaoDoNome.mutate(arquivo, {
      onSuccess: () => showToast("Brasão atualizado. Ele sairá nos próximos documentos."),
      onError: (erro) =>
        showToast(erro instanceof Error ? erro.message : "Não foi possível enviar o brasão."),
    })
  }

  const mudou = cabecalho !== timbre.data.cabecalho || rodape !== timbre.data.rodape
  const temErro = erroDoCabecalho !== undefined || erroDoRodape !== undefined

  const salvar = () =>
    salvarTimbre.mutate(
      { cabecalho, rodape },
      {
        onSuccess: () => {
          local.concluir()
          showToast("Cabeçalho e rodapé salvos. Saem nos próximos documentos.")
        },
        onError: (erro) => showToast(erro instanceof Error ? erro.message : "Não foi possível salvar."),
      },
    )

  return (
    <SecaoDaPagina id={ID_DA_SECAO} titulo="Timbre" descricao={DESCRICAO} recolhida>
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} className="mb-3" />
      <CartaoComLateral lateral={<PreviaDoTimbre logoUrl={brasaoUrl} cabecalho={cabecalho} rodape={rodape} />}>
        <div className="flex flex-col gap-4">
          {timbre.data.temBrasao ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border text-text-muted">
                {brasaoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- object URL de rota autenticada
                  <img src={brasaoUrl} alt="Brasão da entidade" className="size-full object-contain" />
                ) : (
                  <IconImage size={24} strokeWidth={1.5} />
                )}
              </div>
              <div className="min-w-40 flex-1">
                <p className="m-0 text-base font-semibold text-text-2">Brasão</p>
                <p className="m-0 mt-0.5 text-sm text-text-muted">{LIMITES_DO_BRASAO}</p>
              </div>
              <div className="flex gap-1">
                <FileButton
                  accept={FORMATOS_DE_BRASAO}
                  ariaLabel="Escolher o brasão da entidade"
                  onArquivo={selecionarBrasao}
                  icon={null}
                  disabled={enviarBrasaoDoNome.isPending}
                >
                  {enviarBrasaoDoNome.isPending ? "Enviando..." : "Substituir"}
                </FileButton>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={removerBrasaoDoNome.isPending}
                  onClick={() =>
                    removerBrasaoDoNome.mutate(undefined, {
                      onSuccess: () => showToast("Brasão removido."),
                    })
                  }
                >
                  Remover
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <p className="m-0 mb-1.5 text-base font-semibold text-text-2">
                Brasão <span className="font-normal text-text-muted">({LIMITES_DO_BRASAO})</span>
              </p>
              <FileUpload
                file={null}
                onChange={() => undefined}
                onArquivo={(arquivo) => arquivo && selecionarBrasao(arquivo)}
                accept={`${FORMATOS_DE_BRASAO},.png,.jpg,.jpeg`}
                placeholder="Clique para selecionar ou arraste o brasão"
                ariaLabel="Escolher o brasão da entidade"
              />
            </div>
          )}

          <div>
            <p className="m-0 mb-1.5 text-base font-semibold text-text-2">Cabeçalho</p>
            <Textarea
              value={cabecalho}
              onChange={(e) => setCabecalho(e.target.value)}
              rows={4}
              ariaLabel="Cabeçalho dos Documentos"
            />
            {erroDoCabecalho && <p className="m-0 mt-1.5 text-xs text-danger">{erroDoCabecalho}</p>}
          </div>
          <div>
            <p className="m-0 mb-1.5 text-base font-semibold text-text-2">Rodapé</p>
            <Textarea
              value={rodape}
              onChange={(e) => setRodape(e.target.value)}
              rows={3}
              ariaLabel="Rodapé dos Documentos"
            />
            {erroDoRodape && <p className="m-0 mt-1.5 text-xs text-danger">{erroDoRodape}</p>}
          </div>

          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <Dica rotulo="Variáveis">
              <p className="m-0 mb-2 text-sm text-text-2">
                Escreva no cabeçalho ou no rodapé, e cada documento sai com o valor dele.
              </p>
              <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
                {VARIAVEIS_DO_TIMBRE.map((v) => (
                  <Fragment key={v.nome}>
                    <dt className="font-mono text-text-1">{v.nome}</dt>
                    <dd className="m-0 text-text-3">{v.descricao}</dd>
                  </Fragment>
                ))}
              </dl>
            </Dica>
            <p id="motivo-salvar-timbre" className="sr-only">
              {temErro ? "Corrija o cabeçalho ou o rodapé para salvar." : "Nada mudou desde o último salvamento."}
            </p>
            <Button
              disabled={salvarTimbre.isPending || temErro || !mudou}
              ariaDescribedBy={temErro || !mudou ? "motivo-salvar-timbre" : undefined}
              onClick={salvar}
            >
              {salvarTimbre.isPending ? "Salvando..." : "Salvar Cabeçalho e Rodapé"}
            </Button>
          </div>
        </div>
      </CartaoComLateral>
    </SecaoDaPagina>
  )
}
