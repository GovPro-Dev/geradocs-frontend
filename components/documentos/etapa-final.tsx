"use client"

import Link from "next/link"
import { useState } from "react"

import { Button, InfoBanner } from "@/components/ui"
import { IconDownload, IconEye } from "@/components/ui/icons"
import { AnexosDoArquivo, DicaDaMinutaDaAta } from "@/components/documentos/anexos-do-arquivo"
import { ElementosDaPesquisa } from "@/components/documentos/conferencia-da-pesquisa"
import { ElaboracaoDoDocumento } from "@/components/documentos/elaboracao-do-documento"
import { EstruturaDoDocumento } from "@/components/documentos/estrutura-do-documento"
import {
  NOVA_VERSAO_INICIAL,
  NovaVersaoDoDocumento,
  faltaNaNovaVersao,
  retificacaoDa,
  type EscolhaDaNovaVersao,
} from "@/components/documentos/nova-versao"
import { PendenciasDoEtp } from "@/components/documentos/pendencias-do-etp"
import { PreviaDoDocumento } from "@/components/documentos/previa-do-documento"
import { SecoesComPrecosAntigos } from "@/components/documentos/precos-antigos"
import { AvisosDaPesquisa, AvisosDasEscolhas, AvisosDeCoerencia, AvisosDoTexto } from "@/components/documentos/avisos-do-texto"
import { MudancasNasOrigens } from "@/components/documentos/origens-da-secao"
import { ConferenciaDoProcesso } from "@/components/processos/conferencia-do-processo"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import {
  corpoDoDocumento,
  pendenciasDaGeracao,
  podeGerar,
  pontosHerdadosAbertosPorExtenso,
  type BlocoDoDocumento,
  type Retificacao,
} from "@/lib/dominio"
import {
  ESCOLHA_INICIAL,
  elaboracaoDe,
  errosDaElaboracao,
  type Elaboracao,
  type EscolhaDaElaboracao,
} from "@/lib/documentos/elaboracao"
import type { AberturaDoDocumento } from "@/lib/api/authoring-client"
import {
  useApontamentosDoDocumento,
  useAvisosDoDocumento,
  useOrigensMudadas,
  useConferenciaDaPesquisa,
  useVersaoZero,
} from "@/lib/api/hooks"
import { rotaDoRetificadoFora } from "@/lib/documentos/rotas"
import { abertos, detalhePreenchido } from "@/lib/dominio/atender-apontamentos"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { SecaoDocumento, TipoDocumento, VerificacaoDoDocumento } from "@/lib/types"

/**
 * A conferência da pesquisa de preços da Cotação nascida na plataforma (ADR-157 do back-end); a feita fora não passa
 * por ela. Só vale com as duas leituras: sem elas, quem confere é o servidor, que recusa dizendo o que falta.
 */
function usePesquisaDaCotacao(processoId: string, tipo: TipoDocumento) {
  const daCotacao = tipo === "Cotação"
  const conferencia = useConferenciaDaPesquisa(processoId, daCotacao)
  const situacao = useVersaoZero(processoId, tipo, daCotacao)
  return {
    pesquisa:
      daCotacao && conferencia.isSuccess && situacao.isSuccess && situacao.data.revisao === undefined
        ? conferencia.data
        : undefined,
    falhou: daCotacao && conferencia.isError,
  }
}

/**
 * O que a última etapa informa do documento inteiro, sem gravar: os anexos, a conferência da pesquisa, os avisos e o
 * que diverge no processo. Nada aqui trava, e com o processo encerrado segue à vista (§183).
 */
function ConferenciasDoDocumento({
  processoId,
  tipo,
  secoes,
  onIrParaSecao,
}: {
  processoId: string
  tipo: TipoDocumento
  secoes: SecaoDocumento[]
  onIrParaSecao?: (codigo: string) => void
}) {
  const somenteLeitura = useSomenteLeitura()
  const { pesquisa, falhou } = usePesquisaDaCotacao(processoId, tipo)
  // Os avisos sem IA do rascunho, que é a versão a gerar, e os de coerência (ADR-115 do back-end).
  const avisosDoDocumento = useAvisosDoDocumento(processoId, tipo)
  const origensMudadas = useOrigensMudadas(processoId, tipo)
  return (
    <>
      <AnexosDoArquivo processoId={processoId} tipo={tipo} />
      <DicaDaMinutaDaAta processoId={processoId} tipo={tipo} />
      <SecoesComPrecosAntigos secoes={secoes} onIrParaSecao={onIrParaSecao} />
      {pesquisa && <ElementosDaPesquisa conferencia={pesquisa} />}
      {falhou && (
        <InfoBanner tone="warning">
          {somenteLeitura
            ? "Não foi possível ler a conferência da pesquisa de preços. Recarregue a página para vê-la."
            : "Não foi possível conferir a pesquisa de preços. O servidor confere ao gerar e diz o que faltar."}
        </InfoBanner>
      )}
      {avisosDoDocumento.data && (
        <>
          <AvisosDaPesquisa processoId={processoId} avisos={avisosDoDocumento.data.pesquisa} />
          <AvisosDasEscolhas avisos={avisosDoDocumento.data.escolhas} onIrParaSecao={onIrParaSecao} />
          <AvisosDoTexto processoId={processoId} tipo={tipo} avisos={avisosDoDocumento.data.avisos} />
          <AvisosDeCoerencia
            processoId={processoId}
            tipo={tipo}
            avisos={avisosDoDocumento.data.coerencia}
            comSecao
            onIrParaSecao={onIrParaSecao}
          />
        </>
      )}
      <ConferenciaDoProcesso processoId={processoId} tipo={tipo} onIrParaSecao={onIrParaSecao} />
      <MudancasNasOrigens
        processoId={processoId}
        tipo={tipo}
        origens={origensMudadas.data ?? []}
        secoes={secoes}
        onIrParaSecao={onIrParaSecao}
      />
      {avisosDoDocumento.isError && (
        <InfoBanner tone="warning">
          {somenteLeitura
            ? "Não foi possível ler os avisos do texto. Recarregue a página para vê-los."
            : "Não foi possível ler os avisos do texto. A geração não depende deles; recarregue a página para vê-los."}
        </InfoBanner>
      )}
    </>
  )
}

/**
 * A etapa final do documento: revisar o todo e gerar.
 *
 * <p>Estes blocos moravam <b>dentro da última seção</b> — no ETP, o
 * Posicionamento Conclusivo do inciso XIII. A seção da lei carregava o que é do
 * documento inteiro: acrescentar seção, prévia, pendências e o botão de gerar.
 * Três consequências, todas ruins: para olhar o documento era preciso abrir um
 * inciso; escrever a conclusão competia com revisar o todo; e a última seção era
 * a única que não se comportava como seção — sem "Salvar e Avançar", com outro
 * botão no lugar.
 *
 * <p>Agora é uma etapa, e não uma seção: sem número, sem fundamento legal, fora
 * da contagem de progresso — e acessível a qualquer momento, porque revisar o
 * documento inteiro não deveria depender de chegar ao fim dele.
 */
export function EtapaFinal({
  processoId,
  tipo,
  secoes,
  jaGerado,
  versaoAtual = 0,
  alteradoDesdeAVersao = false,
  retificacaoExigida = false,
  abertura,
  anexos = [],
  onEditarCapa,
  onIrParaSecao,
  verificacao,
  onAbrirSecao,
  pendente,
  onGerar,
  onVisualizar,
}: {
  processoId: string
  tipo: TipoDocumento
  secoes: SecaoDocumento[]
  jaGerado: boolean
  /** A versão gerada vigente; a próxima é a seguinte. */
  versaoAtual?: number
  /** As seções já não são o texto da versão gerada. */
  alteradoDesdeAVersao?: boolean
  /** O documento mudou de modelo desde a versão gerada (ADR-052 do back-end). */
  retificacaoExigida?: boolean
  /** O que sai antes da primeira seção (ADR-059 do back-end). */
  abertura?: AberturaDoDocumento
  /** O que o servidor da API acrescenta depois da última seção: os anexos da Cotação (§173) e o bloco do sigilo (§175). */
  anexos?: BlocoDoDocumento[]
  /** Leva à capa do processo, onde se preenche o Objeto da Demanda. */
  onEditarCapa?: () => void
  /** Abre no editor a seção que um aviso de coerência aponta (§177). */
  onIrParaSecao?: (codigo: string) => void
  /** O que falta para concluir o ETP (decisão 200). Ausente nos outros documentos. */
  verificacao?: VerificacaoDoDocumento
  onAbrirSecao?: (secaoId: string) => void
  pendente: boolean
  /**
   * `regerar` distingue a primeira geração de uma versão nova;
   * `elaboracao` leva quem elaborou e o ato normativo (ADR-044);
   * `retificacao` vem quando a versão nova foi declarada retificação;
   * `incorporacao`, quando a v1 incorpora a versão 0 feita fora (ADR-109 do back-end).
   */
  onGerar: (regerar: boolean, elaboracao: Elaboracao, retificacao?: Retificacao, incorporacao?: boolean) => void
  /** Leva ao acervo, onde o documento gerado é baixado. */
  onVisualizar: () => void
}) {
  const [escolha, setEscolha] = useState<EscolhaDaElaboracao>(ESCOLHA_INICIAL)
  const [novaVersao, setNovaVersao] = useState<EscolhaDaNovaVersao>(NOVA_VERSAO_INICIAL)
  // Os apontamentos das manifestações (ADR-114 do back-end): os abertos avisam sem travar, e os marcados como
  // atendidos por retificação trazem o detalhe pronto quando o servidor escolhe a natureza.
  const apontamentos = useApontamentosDoDocumento(processoId, tipo)
  const abertosDoDocumento = abertos(apontamentos.data?.itens ?? []).length
  // Os pontos de atenção herdados do processo antigo (ADR-126 do back-end): valem para todo documento.
  const herdadosAbertos = apontamentos.data?.herdadosAbertos ?? 0
  const escolherNovaVersao = (escolha: EscolhaDaNovaVersao) => {
    // Só na troca da natureza: depois disso o campo é de quem escreve, e apagá-lo não o enche de novo.
    const passouARetificar =
      escolha.modo !== novaVersao.modo &&
      escolha.modo !== null &&
      escolha.modo !== "regeracao" &&
      escolha.modo !== "incorporacao"
    const detalhe = passouARetificar
      ? detalhePreenchido(escolha.detalhe, apontamentos.data?.detalheDaRetificacao)
      : null
    setNovaVersao(detalhe === null ? escolha : { ...escolha, detalhe })
  }
  const [tentou, setTentou] = useState(false)
  /*
    O digitado sobrevive à atualização da página (§150). A chave leva a versão
    vigente: gerada a seguinte, o que ficou para trás não volta. O CPF digitado
    não é guardado na aba.
  */
  const local = useRascunhoLocal(
    `etapa-final:${processoId}:${tipo}:${versaoAtual}`,
    { escolha: { ...escolha, cpf: "" }, novaVersao },
    { escolha: ESCOLHA_INICIAL, novaVersao: NOVA_VERSAO_INICIAL },
    (valores) => {
      setEscolha({ ...valores.escolha, cpf: "" })
      setNovaVersao(valores.novaVersao)
    },
  )
  const elaboracaoOk = Object.keys(errosDaElaboracao(escolha)).length === 0
  // A v1 do documento com versão 0 feita fora diz se é incorporação ou
  // retificação (ADR-109 do back-end). Enquanto a situação não chega, o botão
  // espera: concluir sem a escolha seria recusado pelo servidor.
  // A Cotação lê a situação em toda versão: a feita fora não passa pela conferência da pesquisa (§172).
  const situacao = useVersaoZero(processoId, tipo, (!jaGerado && !retificacaoExigida) || tipo === "Cotação")
  // A Cotação nascida na plataforma só fecha com a pesquisa conferida (ADR-157 do back-end).
  const { pesquisa } = usePesquisaDaCotacao(processoId, tipo)
  const pesquisaPendente = pesquisa !== undefined && !pesquisa.podeConcluir
  const daVersaoZero =
    !jaGerado && !retificacaoExigida && situacao.data?.escolhaExigida && situacao.data.revisao !== undefined
      ? { revisao: situacao.data.revisao, incorporacaoBloqueada: situacao.data.incorporacaoBloqueada }
      : undefined
  const lendoAVersaoZero = !jaGerado && !retificacaoExigida && situacao.isPending
  // Depois da primeira geração, toda versão nova diz como entra no histórico.
  const versaoNova = jaGerado || retificacaoExigida
  const pergunta = versaoNova || daVersaoZero !== undefined
  const faltaNaVersao = pergunta ? faltaNaNovaVersao(novaVersao, daVersaoZero) : null
  const gerar = () => {
    setTentou(true)
    if (!elaboracaoOk || faltaNaVersao || lendoAVersaoZero || pesquisaPendente) return
    if (versaoNova) onGerar(true, elaboracaoDe(escolha, tipo), retificacaoDa(novaVersao))
    else if (daVersaoZero)
      onGerar(false, elaboracaoDe(escolha, tipo), retificacaoDa(novaVersao), novaVersao.modo === "incorporacao")
    else onGerar(false, elaboracaoDe(escolha, tipo))
  }
  const retificando = retificacaoDa(novaVersao) != null

  // A incorporação leva aos autos o texto já assinado fora: não passa pelas aprovações do ETP (ADR-191 do back-end).
  const incorporando = daVersaoZero !== undefined && novaVersao.modo === "incorporacao"
  const pronto = !verificacao
    ? podeGerar(secoes)
    : incorporando
      ? secoes.every((secao) => !secao.obrigatoria || secao.conteudo.trim() !== "")
      : verificacao.completo
  const { obrigatorias, semDispensa, acrescentadasEmBranco } = pendenciasDaGeracao(secoes)
  const titulos = (lista: SecaoDocumento[]) => lista.map((s) => s.titulo).join(", ")
  // O Art. 18, § 2º é o que admite dispensar inciso do ETP; nos outros
  // documentos a citação seria de outra lei.
  const fundamentoDaDispensa = tipo === "ETP" ? " (Art. 18, § 2º)" : ""
  const avisos = [
    !verificacao && obrigatorias.length > 0 && (
      <>
        <strong>Para gerar, falta preencher:</strong> {titulos(obrigatorias)}.
      </>
    ),
    (!verificacao || incorporando) && semDispensa.length > 0 && (
      <>
        <strong>Ficam fora do documento, em branco e sem dispensa:</strong> {titulos(semDispensa)}. Se não se
        aplicam, dispense-as com justificativa{fundamentoDaDispensa}.
      </>
    ),
    acrescentadasEmBranco.length > 0 && (
      <>
        <strong>Acrescentadas em branco, também ficam fora:</strong> {titulos(acrescentadasEmBranco)}. Preencha ou
        exclua.
      </>
    ),
    abertosDoDocumento > 0 && (
      <>
        <strong>
          {abertosDoDocumento === 1
            ? "1 apontamento das manifestações segue aberto"
            : `${abertosDoDocumento} apontamentos das manifestações seguem abertos`}
        </strong>{" "}
        para este documento. A geração não espera por eles: atenda nas seções ou registre como forem resolvidos.
      </>
    ),
    herdadosAbertos > 0 && (
      <>
        <strong>{pontosHerdadosAbertosPorExtenso(herdadosAbertos)}</strong> nas Orientações herdadas do processo
        antigo. A geração não espera por eles: marque cada um como atendido no painel quando o processo novo cuidar
        dele.
      </>
    ),
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-4">
      <EstruturaDoDocumento processoId={processoId} tipo={tipo} secoes={secoes} />
      <PreviaDoDocumento blocos={[...corpoDoDocumento(secoes, tipo), ...anexos]} abertura={abertura} />
      {abertura?.objeto && abertura.objetoDaDescricao && (
        /*
          A descrição do processo costuma ser um título curto, digitado ao criar
          o processo. Ela vale como objeto quando o Objeto da Demanda está em
          branco — e isso não pode ser descoberto só no arquivo (§97).
        */
        <InfoBanner tone="warning">
          <span>
            Objeto da Demanda em branco: o OBJETO sai com a descrição do processo.{" "}
            {onEditarCapa && (
              <button
                type="button"
                onClick={onEditarCapa}
                className="cursor-pointer border-none bg-transparent p-0 font-semibold text-royal"
              >
                Preencher na capa
              </button>
            )}
          </span>
        </InfoBanner>
      )}
      <ConferenciasDoDocumento processoId={processoId} tipo={tipo} secoes={secoes} onIrParaSecao={onIrParaSecao} />
      {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
      <ElaboracaoDoDocumento
        processoId={processoId}
        tipo={tipo}
        escolha={escolha}
        onChange={setEscolha}
        mostrarErros={tentou}
      />
      {jaGerado && versaoAtual >= 1 && (
        // A retificação feita fora da plataforma entra pela própria tela, que divide e compara o arquivo (ADR-117).
        <InfoBanner tone="info">
          Retificado fora da plataforma?{" "}
          <Link href={rotaDoRetificadoFora(processoId, tipo)} className="font-semibold text-royal">
            Envie o arquivo
          </Link>{" "}
          e ele vira a v{versaoAtual + 1} depois da conferência.
        </InfoBanner>
      )}
      {pergunta && (
        <NovaVersaoDoDocumento
          tipo={tipo}
          versaoAtual={versaoAtual}
          alterado={alteradoDesdeAVersao}
          exigeRetificacao={retificacaoExigida}
          escolha={novaVersao}
          onChange={escolherNovaVersao}
          daVersaoZero={daVersaoZero}
        />
      )}

      {verificacao && !incorporando && (
        <PendenciasDoEtp
          processoId={processoId}
          secoes={secoes}
          verificacao={verificacao}
          onAbrirSecao={(secaoId) => onAbrirSecao?.(secaoId)}
        />
      )}

      {/*
        Um aviso só, junto do botão que ele explica: o que trava a geração e o
        que sai do documento sem registro.
      */}
      {avisos.length > 0 && (
        <InfoBanner tone="info">
          {avisos.length === 1 ? (
            <span>{avisos[0]}</span>
          ) : (
            <ul className="m-0 flex list-disc flex-col gap-1 pl-4">
              {avisos.map((aviso, i) => (
                <li key={i}>{aviso}</li>
              ))}
            </ul>
          )}
        </InfoBanner>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {/* O motivo já está no aviso acima; aqui é só para o leitor de tela. */}
        <p id="motivo-da-geracao" className="sr-only">
          {!pronto
            ? verificacao
              ? "O ETP tem pendências, listadas acima. Enquanto isso, baixe a minuta."
              : `Faltam seções obrigatórias: ${titulos(obrigatorias)}.`
            : pesquisaPendente
              ? "A pesquisa de preços ainda tem pendência: veja a Conferência da Pesquisa de Preços."
              : "Tudo certo para gerar."}
        </p>
        {versaoNova ? (
          <>
            {faltaNaVersao && (
              <p id="motivo-da-nova-versao" className="m-0 mr-auto text-xs text-text-muted">
                {faltaNaVersao}
              </p>
            )}
            <Button variant="secondary" icon={<IconEye size={14} />} onClick={onVisualizar}>
              Visualizar Documento
            </Button>
            <Button
              variant="dark"
              disabled={pendente || !pronto || pesquisaPendente || faltaNaVersao != null}
              ariaDescribedBy={faltaNaVersao ? "motivo-da-nova-versao" : "motivo-da-geracao"}
              onClick={gerar}
            >
              {pendente
                ? `Gerando v${versaoAtual + 1}...`
                : retificando
                  ? `Retificar e Gerar v${versaoAtual + 1}`
                  : novaVersao.modo === "regeracao"
                    ? `Regerar ${tipo}`
                    : `Gerar v${versaoAtual + 1}`}
            </Button>
          </>
        ) : (
          <>
            {daVersaoZero && faltaNaVersao && (
              <p id="motivo-da-nova-versao" className="m-0 mr-auto text-xs text-text-muted">
                {faltaNaVersao}
              </p>
            )}
            <Button
              variant="success"
              icon={<IconDownload size={14} strokeWidth={2.5} />}
              disabled={pendente || !pronto || pesquisaPendente || lendoAVersaoZero || faltaNaVersao != null}
              // O guarda-corpo nº 7: botão travado sem dizer o que falta é motivo
              // que só existe para quem enxerga a tela.
              ariaDescribedBy={faltaNaVersao ? "motivo-da-nova-versao" : "motivo-da-geracao"}
              onClick={gerar}
            >
              {pendente
                ? `Gerando ${tipo}...`
                : novaVersao.modo === "incorporacao" && daVersaoZero
                  ? `Incorporar e Gerar ${tipo}`
                  : retificando && daVersaoZero
                    ? `Retificar e Gerar ${tipo}`
                    : `Finalizar e Gerar ${tipo}`}
            </Button>
          </>
        )}
      </div>

    </div>
  )
}

/**
 * A última etapa com o processo encerrado (§183): o documento inteiro para ler, o que se conferiu dele, e o
 * gerado para abrir e baixar. O servidor da API recusa gerar, e a etapa de gerar não aparece.
 */
export function LeituraDoDocumento({
  processoId,
  tipo,
  secoes,
  abertura,
  anexos = [],
  jaGerado,
  onIrParaSecao,
  onVisualizar,
}: Pick<
  Parameters<typeof EtapaFinal>[0],
  "processoId" | "tipo" | "secoes" | "abertura" | "anexos" | "jaGerado" | "onIrParaSecao" | "onVisualizar"
>) {
  return (
    <div className="flex flex-col gap-4">
      <PreviaDoDocumento
        titulo="Texto do documento"
        blocos={[...corpoDoDocumento(secoes, tipo), ...anexos]}
        abertura={abertura}
      />
      <ConferenciasDoDocumento processoId={processoId} tipo={tipo} secoes={secoes} onIrParaSecao={onIrParaSecao} />
      {jaGerado && (
        <div className="flex justify-end">
          <Button variant="secondary" icon={<IconEye size={14} />} onClick={onVisualizar}>
            Visualizar Documento
          </Button>
        </div>
      )}
    </div>
  )
}
