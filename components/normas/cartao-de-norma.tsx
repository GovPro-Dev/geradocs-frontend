"use client"

import { useState } from "react"

import { Button, FileUpload, InfoBanner, Tag, Textarea, ValidationMsg } from "@/components/ui"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { useToast } from "@/components/shared/providers"
import { MenuDeAcoes, type AcaoDoMenu } from "@/components/shared/suspenso"
import { useNormas, useVersoesDaNorma } from "@/lib/api/hooks"
import type { DadosDaNorma, Norma } from "@/lib/api/regulation-client"
import { formatData, formatDataHora, formatarBytes } from "@/lib/format"
import { esquecerRascunho, useAbrirOQueTemRascunho, useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import { FORMATOS_DA_NORMA, citacaoDaNorma, dadosDe } from "@/lib/normas/norma"

import { BaixarNorma } from "./baixar-norma"
import { FormularioDeNorma } from "./formulario-de-norma"

type Painel = "nenhum" | "corrigir" | "arquivo" | "revogar" | "excluir"

/** Os painéis com texto digitado, que voltam abertos depois de atualizar (§150). */
const PAINEIS_COM_TEXTO = ["corrigir", "revogar", "excluir"] as const

const mensagem = (erro: unknown, padrao: string) => (erro instanceof Error ? erro.message : padrao)

/**
 * Uma norma do acervo, numa linha da lista (§163): o que é, o arquivo e, à
 * direita, baixar e as demais ações atrás dos três pontos.
 *
 * <p>Todo servidor vê e baixa. As ações de alterar só aparecem para o
 * coordenador — o servidor também as recusaria, mas botão que leva a "acesso
 * negado" é botão que não deveria estar ali.
 */
export function CartaoDeNorma({ norma, coordenador }: { norma: Norma; coordenador: boolean }) {
  const showToast = useToast()
  const { corrigir, trocarArquivo, revogar, restabelecer, excluir } = useNormas()
  const [painel, setPainel] = useState<Painel>("nenhum")
  const [versoesAbertas, setVersoesAbertas] = useState(false)
  const versoes = useVersoesDaNorma(norma.id, versoesAbertas)
  const [texto, setTexto] = useState("")
  const [nomeDoArquivo, setNomeDoArquivo] = useState<string | null>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [tentou, setTentou] = useState(false)
  const chaveDo = (qual: Painel) => `norma:${norma.id}:${qual}`
  const local = useRascunhoLocal(
    painel === "revogar" || painel === "excluir" ? chaveDo(painel) : null,
    { texto },
    { texto: "" },
    (valores) => setTexto(valores.texto),
  )
  useAbrirOQueTemRascunho(coordenador ? PAINEIS_COM_TEXTO : null, chaveDo, setPainel)

  const abrir = (qual: Painel) => {
    esquecerRascunho(chaveDo(painel))
    setPainel(qual)
    setTexto("")
    setNomeDoArquivo(null)
    setArquivo(null)
    setTentou(false)
  }
  const fechar = () => abrir("nenhum")

  const salvarCorrecao = (dados: DadosDaNorma) =>
    corrigir.mutate(
      { id: norma.id, versao: norma.versao, dados },
      {
        onSuccess: () => {
          fechar()
          showToast("Dados da norma atualizados.")
        },
        onError: (erro) => showToast(mensagem(erro, "Não foi possível salvar as alterações.")),
      },
    )

  const enviarArquivo = () => {
    setTentou(true)
    if (!arquivo) return
    trocarArquivo.mutate(
      { id: norma.id, arquivo },
      {
        onSuccess: (atualizada) => {
          fechar()
          showToast(`Arquivo substituído pela versão ${atualizada.arquivo.versao}. A anterior continua guardada.`)
        },
        onError: (erro) => showToast(mensagem(erro, "Não foi possível enviar o arquivo.")),
      },
    )
  }

  const confirmarRevogacao = () =>
    revogar.mutate(
      { id: norma.id, observacao: texto },
      {
        onSuccess: () => {
          fechar()
          showToast("Norma revogada. Ela continua no acervo, marcada como revogada.")
        },
        onError: (erro) => showToast(mensagem(erro, "Não foi possível revogar a norma.")),
      },
    )

  const justificativaCurta = texto.trim().length < 10
  const confirmarExclusao = () => {
    setTentou(true)
    if (justificativaCurta) return
    excluir.mutate(
      { id: norma.id, justificativa: texto.trim() },
      {
        onSuccess: () => showToast("Norma excluída do acervo. O registro fica na trilha."),
        onError: (erro) => showToast(mensagem(erro, "Não foi possível excluir a norma.")),
      },
    )
  }

  const acoes: AcaoDoMenu[] = [
    { rotulo: "Editar dados", aoEscolher: () => abrir("corrigir") },
    { rotulo: "Trocar arquivo", aoEscolher: () => abrir("arquivo") },
    norma.vigente
      ? { rotulo: "Revogar", aoEscolher: () => abrir("revogar") }
      : {
          rotulo: "Desfazer revogação",
          desligada: restabelecer.isPending,
          aoEscolher: () =>
            restabelecer.mutate(norma.id, {
              onSuccess: () => showToast("Revogação desfeita: a norma voltou a ser vigente."),
              onError: (erro) => showToast(mensagem(erro, "Não foi possível desfazer a revogação.")),
            }),
        },
    { rotulo: "Excluir", aoEscolher: () => abrir("excluir"), perigo: true },
  ]

  return (
    <article aria-label={citacaoDaNorma(norma)} className="px-5 py-3.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="m-0 text-base font-semibold text-text-1">{citacaoDaNorma(norma)}</h3>
            {norma.vigente ? <Tag tone="success">Vigente</Tag> : <Tag tone="neutral">Revogada</Tag>}
          </div>
          <p className="m-0 mt-0.5 text-sm break-words text-text-2">{norma.ementa}</p>
          {norma.observacao && <p className="m-0 mt-0.5 text-sm break-words text-text-3">{norma.observacao}</p>}
          {!norma.vigente && (
            <p className="m-0 mt-0.5 text-sm text-text-3">
              Revogada em {formatData(norma.revogadaEm ?? norma.atualizadaEm)}
              {norma.observacaoDaRevogacao ? `: ${norma.observacaoDaRevogacao}` : ""}.
            </p>
          )}
          <p className="m-0 mt-1 text-xs break-words text-text-muted">
            {norma.arquivo.nomeDoArquivo} · {formatarBytes(norma.arquivo.bytes)} · v{norma.arquivo.versao} · atualizada em{" "}
            {formatData(norma.atualizadaEm)}
            {norma.arquivo.versao > 1 && (
              <>
                {" · "}
                <button
                  type="button"
                  aria-expanded={versoesAbertas}
                  onClick={() => setVersoesAbertas((v) => !v)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-xs font-semibold text-royal"
                >
                  {versoesAbertas ? "Ocultar versões" : `Versões anteriores (${norma.arquivo.versao - 1})`}
                </button>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <BaixarNorma normaId={norma.id} versao={norma.arquivo.versao} nomeDoArquivo={norma.arquivo.nomeDoArquivo} />
          {coordenador && painel === "nenhum" && (
            <MenuDeAcoes rotulo={`Ações de ${citacaoDaNorma(norma)}`} acoes={acoes} />
          )}
        </div>
      </div>

      {!norma.arquivo.textoDisponivel && (
        <InfoBanner tone="warning" className="mt-2.5">
          Arquivo sem texto legível (PDF digitalizado?): a IA não consegue lê-lo.
          {coordenador ? " Envie uma versão com texto." : ""}
        </InfoBanner>
      )}

      {versoesAbertas && (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {(versoes.data ?? [])
            .filter((v) => !v.vigente)
            .map((v) => (
              <li key={v.versao} className="flex flex-wrap items-center gap-2.5 text-sm text-text-3">
                <span className="font-mono text-xs">v{v.versao}</span>
                <span className="min-w-0 flex-1 truncate">{v.nomeDoArquivo}</span>
                <span className="text-xs">enviada em {formatDataHora(v.enviadoEm)}</span>
                <BaixarNorma normaId={norma.id} versao={v.versao} nomeDoArquivo={v.nomeDoArquivo} />
              </li>
            ))}
          {versoes.isPending && <li className="text-sm text-text-muted">Carregando versões...</li>}
        </ul>
      )}

      {painel === "corrigir" && (
        <div className="mt-4 border-t border-border pt-4">
          <FormularioDeNorma
            chave={chaveDo("corrigir")}
            modo="correcao"
            inicial={dadosDe(norma)}
            pendente={corrigir.isPending}
            onEnviar={(dados) => salvarCorrecao(dados)}
            onCancelar={fechar}
          />
        </div>
      )}

      {painel === "arquivo" && (
        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
          <p className="m-0 text-sm text-text-3">
            O atual fica guardado como versão {norma.arquivo.versao}.
          </p>
          <FileUpload
            file={nomeDoArquivo}
            onChange={setNomeDoArquivo}
            onArquivo={setArquivo}
            accept={FORMATOS_DA_NORMA}
            placeholder="Clique para selecionar o arquivo novo"
          />
          {tentou && !arquivo && <ValidationMsg type="error" msg="Escolha o arquivo novo." />}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={trocarArquivo.isPending} onClick={fechar}>
              Cancelar
            </Button>
            <Button disabled={trocarArquivo.isPending} onClick={enviarArquivo}>
              {trocarArquivo.isPending ? "Enviando..." : "Enviar Arquivo"}
            </Button>
          </div>
        </div>
      )}

      {painel === "revogar" && (
        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
          <p className="m-0 text-sm text-text-3">
            A norma continua no acervo, marcada como revogada.
          </p>
          <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={2}
            ariaLabel="Motivo da revogação"
            placeholder="Opcional. Ex.: revogada pelo Decreto nº 11.002/2026"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={revogar.isPending} onClick={fechar}>
              Cancelar
            </Button>
            <Button disabled={revogar.isPending} onClick={confirmarRevogacao}>
              {revogar.isPending ? "Revogando..." : "Confirmar Revogação"}
            </Button>
          </div>
        </div>
      )}

      {painel === "excluir" && (
        <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
          <p className="m-0 text-sm text-text-3">
            Só para cadastro feito por engano. Se deixou de valer, <strong>revogue</strong>.
          </p>
          <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
          <Textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={2}
            ariaLabel="Motivo da exclusão"
            placeholder="Por que esta norma está sendo excluída?"
          />
          {tentou && justificativaCurta && (
            <ValidationMsg type="error" msg="Explique o motivo em ao menos 10 caracteres." />
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={excluir.isPending} onClick={fechar}>
              Cancelar
            </Button>
            <Button variant="danger-soft" disabled={excluir.isPending} onClick={confirmarExclusao}>
              {excluir.isPending ? "Excluindo..." : "Excluir Norma"}
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}
