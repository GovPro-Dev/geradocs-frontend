"use client"

import { useState } from "react"

import { Button, FileButton, FileUpload, SectionBlock, Textarea } from "@/components/ui"
import { IconImage } from "@/components/ui/icons"
import { ErrorState, LoadingState } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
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

/** "{processo} (número do processo), {data} (...)" — a dica diz o que cada uma imprime. */
const LISTA_DE_VARIAVEIS = VARIAVEIS_DO_TIMBRE.map((v) => `${v.nome} (${v.descricao})`).join(", ")

const ID_DA_SECAO = "timbre"
const DESCRICAO = "O brasão, o cabeçalho e o rodapé que saem em todo documento do órgão."

/**
 * Timbragem do órgão: brasão, cabeçalho e rodapé (ADR-026).
 *
 * As três coisas saem na mesma folha, e a prévia ao lado mostra a folha inteira
 * — por isso vivem numa tela só, e não em abas que obrigavam a alternar para ver
 * o efeito do que se acabou de digitar.
 *
 * É a primeira seção dos Padrões do Órgão (§163). O cabeçalho e o rodapé
 * dividem um bloco, com o salvar no alto dele: no fim da tela, ficava abaixo de
 * dois campos e fora da vista.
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
      <SecaoDaPagina id={ID_DA_SECAO} titulo="Timbre" descricao={DESCRICAO}>
        <LoadingState label="Carregando o timbre..." />
      </SecaoDaPagina>
    )
  }
  if (timbre.isError) {
    return (
      <SecaoDaPagina id={ID_DA_SECAO} titulo="Timbre" descricao={DESCRICAO}>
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

  const salvar = (
    <>
      <p id="motivo-salvar-timbre" className="sr-only">
        Cabeçalho e rodapé só aceitam as variáveis listadas e não podem ter caracteres de controle.
      </p>
      <Button
        size="sm"
        disabled={salvarTimbre.isPending || erroDoCabecalho !== undefined || erroDoRodape !== undefined}
        ariaDescribedBy="motivo-salvar-timbre"
        onClick={() =>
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
        }
      >
        {salvarTimbre.isPending ? "Salvando..." : "Salvar Cabeçalho e Rodapé"}
      </Button>
    </>
  )

  return (
    <SecaoDaPagina id={ID_DA_SECAO} titulo="Timbre" descricao={DESCRICAO}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-5">
          <SectionBlock
            title="Logotipo / Brasão da Entidade"
            hint="PNG ou JPEG, até 512 KB."
          >
            {timbre.data.temBrasao ? (
              <div className="flex items-center gap-4">
                <div className="flex size-20 items-center justify-center overflow-hidden rounded-xl border border-border bg-border-soft text-text-muted">
                  {brasaoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- object URL de rota autenticada
                    <img
                      src={brasaoUrl}
                      alt="Brasão da entidade"
                      className="size-full object-contain"
                    />
                  ) : (
                    <IconImage size={32} strokeWidth={1.5} />
                  )}
                </div>
                <div>
                  <div className="text-base font-semibold text-text-1">Brasão cadastrado</div>
                  <div className="mt-0.5 text-sm text-text-muted">
                    Sai no cabeçalho de todo documento gerado por este órgão.
                  </div>
                  <div className="mt-2.5 flex gap-2">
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
              </div>
            ) : (
              <FileUpload
                file={null}
                onChange={() => undefined}
                onArquivo={(arquivo) => arquivo && selecionarBrasao(arquivo)}
                accept={`${FORMATOS_DE_BRASAO},.png,.jpg,.jpeg`}
                placeholder="Clique para selecionar ou arraste o brasão"
                ariaLabel="Escolher o brasão da entidade"
              />
            )}
          </SectionBlock>

          <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />

          <SectionBlock
            title="Cabeçalho e Rodapé dos Documentos"
            hint={`Variáveis: ${LISTA_DE_VARIAVEIS}.`}
            action={salvar}
          >
            <div className="flex flex-col gap-4">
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
            </div>
          </SectionBlock>
        </div>

        <PreviaDoTimbre logoUrl={brasaoUrl} cabecalho={cabecalho} rodape={rodape} />
      </div>
    </SecaoDaPagina>
  )
}
