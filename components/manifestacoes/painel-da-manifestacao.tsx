"use client"

import { useId, useState } from "react"

import { MenuDeOpcoes } from "@/components/shared/menu-de-opcoes"
import { Button, FileUpload, InfoBanner, Tag, Textarea, ValidationMsg } from "@/components/ui"
import { IconDownload } from "@/components/ui/icons"
import { useToast } from "@/components/shared/providers"
import { CamposDaManifestacao } from "@/components/manifestacoes/campos-da-manifestacao"
import { chaveDoArquivo, RecorteDoPdf } from "@/components/manifestacoes/recorte-do-pdf"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { baixarArquivoDaManifestacao } from "@/lib/api/manifestacoes-client"
import {
  useCorrigirManifestacao,
  useExcluirManifestacao,
  useTextoDaManifestacao,
  useTranscreverManifestacao,
  useTrocarArquivoDaManifestacao,
} from "@/lib/api/hooks"
import {
  precisaDeRecorte,
  recortavel,
  problemaNaTranscricao,
  problemaNoEnvioDoArquivo,
  problemaNoMotivoDaExclusao,
  problemaNosDadosDaManifestacao,
} from "@/lib/dominio"
import { formatarBytes, formatData, formatDataHora } from "@/lib/format"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"
import { useAbrirComRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { ArquivoDaManifestacao, DadosDaManifestacao, Manifestacao } from "@/lib/types"

type Edicao = "nenhuma" | "dados" | "arquivo" | "transcricao" | "exclusao"

function dadosDe(m: Manifestacao): DadosDaManifestacao {
  return {
    tipo: m.tipo,
    emissor: m.emissor,
    numeroDoEmissor: m.numeroDoEmissor ?? "",
    protocolo: m.protocolo ?? "",
    emitidaEm: m.emitidaEm ?? "",
    peca: m.peca ?? "",
  }
}

/** A mensagem do servidor, ou a de reserva. */
function mensagem(erro: unknown, reserva: string): string {
  return erro instanceof Error ? erro.message : reserva
}

/**
 * A manifestação aberta: os dados, o arquivo com as revisões, a transcrição
 * do arquivo sem texto e a exclusão. Processo encerrado ou manifestação
 * excluída mostram tudo e não mudam nada (ADR-111 do back-end).
 */
export function PainelDaManifestacao({
  processoId,
  manifestacao,
  arquivos,
  somenteLeitura,
  origem,
}: {
  processoId: string
  manifestacao: Manifestacao
  arquivos: ArquivoDaManifestacao[]
  somenteLeitura: boolean
  /** A manifestação em cujo arquivo esta veio, quando é a homologação ligada (ADR-112 do back-end). */
  origem?: { rotulo: string; onAbrir: () => void }
}) {
  const [edicao, setEdicao] = useState<Edicao>("nenhuma")
  const [verAnteriores, setVerAnteriores] = useState(false)
  const vigente = manifestacao.arquivoVigente
  const anteriores = arquivos.filter((a) => a.revisao !== vigente.revisao)
  // As Pendências internas são escritas pela plataforma (ADR-115 do back-end): nem dados, nem arquivo, nem exclusão.
  const podeMudar = !somenteLeitura && !manifestacao.excluida && !manifestacao.interna
  // A ligada usa o arquivo da de origem: trocar ou transcrever se faz lá.
  const podeMudarOArquivo = podeMudar && manifestacao.origem === undefined
  const fechar = () => setEdicao("nenhuma")
  // O que foi digitado e não salvo volta aberto depois de atualizar a página (decisão 150).
  useAbrirComRascunho(podeMudar ? `manifestacao:dados:${manifestacao.id}` : null, () => setEdicao("dados"))
  useAbrirComRascunho(podeMudar ? `manifestacao:exclusao:${manifestacao.id}` : null, () => setEdicao("exclusao"))
  useAbrirComRascunho(podeMudarOArquivo ? `manifestacao:transcricao:${manifestacao.id}` : null, () =>
    setEdicao("transcricao"),
  )
  const detalhes = [
    manifestacao.protocolo ? `Protocolo ${manifestacao.protocolo}` : null,
    manifestacao.emitidaEm ? `de ${formatData(manifestacao.emitidaEm)}` : null,
    manifestacao.peca ? manifestacao.peca : null,
  ].filter((d): d is string => d !== null)

  return (
    <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="neutral">{manifestacao.tipoRotulo}</Tag>
            {manifestacao.excluida && <Tag tone="danger">Excluída</Tag>}
          </div>
          <h2 className="m-0 mt-1.5 font-display text-md font-bold break-words text-text-1">{manifestacao.rotulo}</h2>
          {detalhes.length > 0 && <p className="m-0 mt-0.5 text-sm text-text-3">{detalhes.join(" · ")}</p>}
        </div>
        {podeMudar && edicao === "nenhuma" && (
          <MenuDeOpcoes
            rotulo="Mais Opções"
            de="da manifestação"
            lado="baixo"
            alinhar="direita"
            largo={false}
            opcoes={[
              { chave: "dados", rotulo: "Corrigir Dados", onEscolher: () => setEdicao("dados") },
              ...(podeMudarOArquivo
                ? [{ chave: "arquivo", rotulo: "Trocar Arquivo", onEscolher: () => setEdicao("arquivo") }]
                : []),
              { chave: "exclusao", rotulo: "Excluir", onEscolher: () => setEdicao("exclusao") },
            ]}
          />
        )}
      </div>

      {manifestacao.excluida && (
        <InfoBanner tone="warning">
          Excluída por {manifestacao.excluidaPor} em {formatDataHora(manifestacao.excluidaEm ?? "")}:{" "}
          {manifestacao.motivoDaExclusao}. Os apontamentos dela não contam como abertos.
        </InfoBanner>
      )}

      {edicao === "dados" && <CorrigirDados processoId={processoId} manifestacao={manifestacao} onFechar={fechar} />}
      {edicao === "exclusao" && <Excluir processoId={processoId} manifestacao={manifestacao} onFechar={fechar} />}

      {manifestacao.herdada ? (
        <InfoBanner tone="info">
          Escrita pela plataforma na abertura do processo novo, com os pontos de atenção herdados do processo antigo.
          Cada ponto funciona como os demais itens e avisa na geração de cada documento até ser marcado como atendido;
          o grupo não troca arquivo, não é corrigido nem excluído.
        </InfoBanner>
      ) : (
        manifestacao.interna && (
          <InfoBanner tone="info">
            Escrita pela plataforma com as frases levadas dos avisos do texto. Cada item funciona como os demais; o
            grupo não troca arquivo, não é corrigido nem excluído e fica fora do detalhe da retificação.
          </InfoBanner>
        )
      )}

      {manifestacao.origem && (
        <InfoBanner tone="info">
          Veio no arquivo de {origem ? origem.rotulo : "outra manifestação"}, revisão {manifestacao.origem.revisao}, e o
          texto dela começa onde a homologação começa. Trocar o arquivo, transcrever e ler com IA se faz na de origem.
          {origem && (
            <>
              {" "}
              <button
                type="button"
                onClick={origem.onAbrir}
                className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
              >
                Abrir a de origem
              </button>
            </>
          )}
        </InfoBanner>
      )}

      <div className="rounded-md border border-border bg-ice px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="m-0 text-sm font-semibold text-text-2">Arquivo · revisão {vigente.revisao}</p>
            <p className="m-0 text-base font-medium break-words text-text-1">{vigente.nomeDoArquivo}</p>
            <p className="m-0 text-sm text-text-3">
              {vigente.formato} · {formatarBytes(vigente.tamanho)} · anexado por {vigente.anexadoPor} em{" "}
              {formatDataHora(vigente.anexadoEm)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <BaixarArquivo processoId={processoId} manifestacaoId={manifestacao.id} arquivo={vigente} />
          </div>
        </div>
        {!vigente.temTexto && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {vigente.transcrito ? (
              <span className="text-sm text-text-3">
                {vigente.transcritoPelaIa
                  ? "Sem texto no arquivo. Transcrição lida da imagem pela IA, conferida por"
                  : "Sem texto no arquivo. Transcrição colada por"}{" "}
                {vigente.transcritoPor} em {formatDataHora(vigente.transcritoEm ?? "")}.
              </span>
            ) : (
              <span className="text-sm text-tint-warning-fg">
                O arquivo não tem texto. Cole a transcrição para registrar os apontamentos.
              </span>
            )}
            {podeMudarOArquivo && edicao === "nenhuma" && (
              <Button size="sm" variant="ghost" onClick={() => setEdicao("transcricao")}>
                {vigente.transcrito ? "Corrigir Transcrição" : "Colar Transcrição"}
              </Button>
            )}
          </div>
        )}
        {anteriores.length > 0 && (
          <div className="mt-2">
            <button
              type="button"
              aria-expanded={verAnteriores}
              onClick={() => setVerAnteriores((v) => !v)}
              className="cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-royal"
            >
              {verAnteriores ? "Ocultar revisões anteriores" : `Revisões anteriores (${anteriores.length})`}
            </button>
            {verAnteriores && (
              <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                {anteriores.map((a) => (
                  <li key={a.revisao} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-text-2">
                      Revisão {a.revisao} · {a.nomeDoArquivo} · {formatDataHora(a.anexadoEm)}
                    </span>
                    <BaixarArquivo processoId={processoId} manifestacaoId={manifestacao.id} arquivo={a} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {edicao === "arquivo" && <TrocarArquivo processoId={processoId} manifestacao={manifestacao} onFechar={fechar} />}
      {edicao === "transcricao" && (
        <Transcrever processoId={processoId} manifestacao={manifestacao} onFechar={fechar} />
      )}
    </div>
  )
}

/** Baixa a revisão pela requisição autenticada: uma âncora direta daria 401. */
function BaixarArquivo({
  processoId,
  manifestacaoId,
  arquivo,
}: {
  processoId: string
  manifestacaoId: string
  arquivo: ArquivoDaManifestacao
}) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarArquivoDaManifestacao(processoId, manifestacaoId, arquivo.revisao)
      salvarArquivo(conteudo, nomeSugerido ?? arquivo.nomeDoArquivo)
    } catch (erro) {
      showToast(mensagem(erro, "Não foi possível baixar o arquivo."))
    } finally {
      setBaixando(false)
    }
  }
  return (
    <button
      type="button"
      disabled={baixando}
      aria-label={`Baixar ${arquivo.nomeDoArquivo}, revisão ${arquivo.revisao}`}
      onClick={() => void baixar()}
      className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-xs font-semibold text-royal disabled:opacity-60"
    >
      <IconDownload size={13} strokeWidth={2.5} />
      {baixando ? "Baixando..." : "Baixar"}
    </button>
  )
}

function Rodape({
  problema,
  pendente,
  rotulo,
  rotuloPendente,
  onFechar,
  onConfirmar,
}: {
  problema: string | null
  pendente: boolean
  rotulo: string
  rotuloPendente: string
  onFechar: () => void
  onConfirmar: () => void
}) {
  const id = useId()
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {problema && (
        <span id={id} className="mr-auto text-sm text-text-3">
          {problema}
        </span>
      )}
      <Button size="sm" variant="ghost" disabled={pendente} onClick={onFechar}>
        Cancelar
      </Button>
      <Button
        size="sm"
        disabled={pendente || problema !== null}
        ariaDescribedBy={problema ? id : undefined}
        onClick={onConfirmar}
      >
        {pendente ? rotuloPendente : rotulo}
      </Button>
    </div>
  )
}

function CorrigirDados({
  processoId,
  manifestacao,
  onFechar,
}: {
  processoId: string
  manifestacao: Manifestacao
  onFechar: () => void
}) {
  const showToast = useToast()
  const corrigir = useCorrigirManifestacao(processoId, manifestacao.id)
  const [dados, setDados] = useState(() => dadosDe(manifestacao))
  const local = useRascunhoLocal(`manifestacao:dados:${manifestacao.id}`, dados, dadosDe(manifestacao), setDados)
  const problema = problemaNosDadosDaManifestacao(dados)
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <CamposDaManifestacao valor={dados} onChange={setDados} />
      <Rodape
        problema={problema}
        pendente={corrigir.isPending}
        rotulo="Salvar Dados"
        rotuloPendente="Salvando..."
        onFechar={() => {
          local.concluir()
          onFechar()
        }}
        onConfirmar={() =>
          corrigir.mutate(
            { dados, versao: manifestacao.versao },
            {
              onSuccess: () => {
                local.concluir()
                showToast("Dados da manifestação corrigidos.")
                onFechar()
              },
              onError: (erro) => showToast(mensagem(erro, "Não foi possível corrigir os dados.")),
            },
          )
        }
      />
    </div>
  )
}

function TrocarArquivo({
  processoId,
  manifestacao,
  onFechar,
}: {
  processoId: string
  manifestacao: Manifestacao
  onFechar: () => void
}) {
  const showToast = useToast()
  const trocar = useTrocarArquivoDaManifestacao(processoId, manifestacao.id)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [recorte, setRecorte] = useState<File | null>(null)
  const enviado = recorte ?? arquivo
  const problemaNoArquivo = arquivo ? problemaNoEnvioDoArquivo(arquivo, recorte) : null
  const escolher = (escolhido: File | null) => {
    setArquivo(escolhido)
    setRecorte(null)
  }
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
      <p className="m-0 text-sm text-text-3">
        O arquivo novo vira a revisão {manifestacao.arquivoVigente.revisao + 1}. Os apontamentos já registrados
        continuam conferidos na revisão em que foram feitos.
      </p>
      <FileUpload
        file={arquivo?.name ?? null}
        onChange={() => undefined}
        onArquivo={escolher}
        placeholder="Clique para selecionar o arquivo novo (PDF ou DOCX)"
      />
      {arquivo && recortavel(arquivo) && (
        <RecorteDoPdf key={chaveDoArquivo(arquivo)} arquivo={arquivo} onRecorte={setRecorte} />
      )}
      {arquivo && !recorte && problemaNoArquivo && !precisaDeRecorte(arquivo) && (
        <ValidationMsg type="error" msg={problemaNoArquivo} />
      )}
      <Rodape
        problema={arquivo ? problemaNoArquivo : "Escolha o arquivo novo."}
        pendente={trocar.isPending}
        rotulo="Trocar Arquivo"
        rotuloPendente="Enviando..."
        onFechar={onFechar}
        onConfirmar={() =>
          enviado &&
          trocar.mutate(
            { arquivo: enviado, versao: manifestacao.versao },
            {
              onSuccess: () => {
                showToast("Arquivo trocado.")
                onFechar()
              },
              onError: (erro) => showToast(mensagem(erro, "Não foi possível trocar o arquivo.")),
            },
          )
        }
      />
    </div>
  )
}

function Transcrever({
  processoId,
  manifestacao,
  onFechar,
}: {
  processoId: string
  manifestacao: Manifestacao
  onFechar: () => void
}) {
  const showToast = useToast()
  const id = useId()
  const texto = useTextoDaManifestacao(processoId, manifestacao.id)
  const transcrever = useTranscreverManifestacao(processoId, manifestacao.id)
  const [digitado, setDigitado] = useState<string | null>(null)
  const atual = texto.data?.fonte === "transcricao" ? texto.data.texto : ""
  const valor = digitado ?? atual
  // A caixa aparece antes de o texto chegar: o digitado é guardado desde a primeira letra.
  const local = useRascunhoLocal(
    `manifestacao:transcricao:${manifestacao.id}`,
    { digitado },
    { digitado: null as string | null },
    (valores) => setDigitado(valores.digitado),
  )
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <label htmlFor={id} className="text-sm font-semibold text-text-2">
        Transcrição da manifestação
      </label>
      <p className="m-0 text-sm text-text-3">
        Cole o texto do arquivo, no todo ou só a parte que interessa. Os trechos dos apontamentos são conferidos nele.
      </p>
      <Textarea id={id} rows={10} value={valor} onChange={(e) => setDigitado(e.target.value)} />
      <Rodape
        problema={texto.isPending ? "Carregando o texto." : problemaNaTranscricao(valor)}
        pendente={transcrever.isPending}
        rotulo="Salvar Transcrição"
        rotuloPendente="Salvando..."
        onFechar={() => {
          local.concluir()
          onFechar()
        }}
        onConfirmar={() =>
          transcrever.mutate(
            { transcricao: valor, versao: manifestacao.versao },
            {
              onSuccess: () => {
                local.concluir()
                showToast("Transcrição salva.")
                onFechar()
              },
              onError: (erro) => showToast(mensagem(erro, "Não foi possível salvar a transcrição.")),
            },
          )
        }
      />
    </div>
  )
}

function Excluir({
  processoId,
  manifestacao,
  onFechar,
}: {
  processoId: string
  manifestacao: Manifestacao
  onFechar: () => void
}) {
  const showToast = useToast()
  const id = useId()
  const excluir = useExcluirManifestacao(processoId, manifestacao.id)
  const [motivo, setMotivo] = useState("")
  const local = useRascunhoLocal(`manifestacao:exclusao:${manifestacao.id}`, { motivo }, { motivo: "" }, (valores) =>
    setMotivo(valores.motivo),
  )
  return (
    <div className="flex flex-col gap-3 rounded-md border border-tint-danger-border p-4">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <label htmlFor={id} className="text-sm font-semibold text-text-2">
        Por que a manifestação sai do processo?
      </label>
      <p className="m-0 text-sm text-text-3">
        Nada é apagado: a manifestação sai das listas ativas, os apontamentos dela deixam de contar como abertos e o
        motivo fica na trilha.
      </p>
      <Textarea id={id} rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <Rodape
        problema={problemaNoMotivoDaExclusao(motivo)}
        pendente={excluir.isPending}
        rotulo="Excluir Manifestação"
        rotuloPendente="Excluindo..."
        onFechar={() => {
          local.concluir()
          onFechar()
        }}
        onConfirmar={() =>
          excluir.mutate(
            { motivo, versao: manifestacao.versao },
            {
              onSuccess: () => {
                local.concluir()
                showToast("Manifestação excluída.")
                onFechar()
              },
              onError: (erro) => showToast(mensagem(erro, "Não foi possível excluir a manifestação.")),
            },
          )
        }
      />
    </div>
  )
}
