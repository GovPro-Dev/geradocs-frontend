"use client"

import { useId, useState } from "react"

import { Button, Dropdown, FileButton, FormField, InfoBanner, Tag } from "@/components/ui"
import { IconCheck, IconDownload, IconFile } from "@/components/ui/icons"
import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { Lista } from "@/components/shared/lista"
import { InlineSpinner } from "@/components/shared/estados"
import { useToast } from "@/components/shared/providers"
import { usePlanosPca } from "@/lib/api/hooks"
import { baixarPlanoPca } from "@/lib/api/client"
import { anoBrasilia, formatData, formatarBytes } from "@/lib/format"
import type { PlanoPca } from "@/lib/api/pca-client"

/** O que a plataforma lê: as planilhas que os órgãos usam (§230). */
const FORMATOS = [
  ".xlsx", ".xls", ".ods", ".csv", "text/csv", "application/vnd.ms-excel",
  "application/vnd.oasis.opendocument.spreadsheet",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
].join(",")

/**
 * O PCA do órgão: anexar, indexar e ver o que ficou procurável.
 *
 * O número que importa é **itens indexados**, e não "arquivo anexado". É ele que
 * separa "guardei o plano" de "a plataforma consegue procurar nele" — e é a
 * busca que a seção do inciso II precisa para demonstrar a previsão.
 *
 * A planilha como ela sai do PNCP, do Excel, do LibreOffice e do sistema do
 * órgão, com as colunas e as abas que ele usa. O que a plataforma não lê está escrito na tela: aceitar PDF e dizer "carregado
 * com sucesso" seria afirmar ter lido um arquivo que ninguém leu.
 *
 * **Um plano por exercício, e todos ficam.** O PCA de um ano descreve o que o
 * órgão pretende contratar naquele ano (Art. 12, VII, da Lei 14.133/21), e é
 * contra o plano do **exercício do processo** que a previsão é demonstrada.
 * Guardar os anteriores é o que permite gerar de novo, em 2028, o documento de
 * um processo de 2026 e obter a mesma citação.
 */
export function ImportarPca({ anos }: { anos: { value: string; label: string }[] }) {
  const { planos, importar } = usePlanosPca()
  const showToast = useToast()
  const exercicioCorrente = anoBrasilia()
  const [ano, setAno] = useState(String(exercicioCorrente))
  const [arquivo, setArquivo] = useState<File | null>(null)
  const motivoId = useId()

  const lista = planos.data ?? []
  const doExercicio = lista.find((p) => p.ano === exercicioCorrente)
  const substituira = lista.find((p) => p.ano === Number(ano))

  return (
    <div className="flex flex-col gap-8">
      <SecaoDaPagina id="importar" titulo="Importar Plano" descricao="Planilha do órgão ou CSV do PNCP. Usado no inciso II do ETP.">
        <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
          <div className="flex flex-wrap items-end gap-4">
            <FormField label="Exercício">
              <Dropdown
                value={ano}
                onChange={setAno}
                options={anos}
                ariaLabel="Exercício do PCA"
                className="w-40"
              />
            </FormField>
            <FileButton
              accept={FORMATOS}
              ariaLabel="Planilha do PCA"
              onArquivo={(escolhido) => {
                setArquivo(escolhido)
                // O motivo da recusa é da planilha anterior.
                importar.reset()
              }}
            >
              {arquivo ? "Trocar planilha" : "Escolher planilha"}
            </FileButton>
            {arquivo && (
              <span className="text-sm text-text-2">
                {arquivo.name} · {formatarBytes(arquivo.size)}
              </span>
            )}
          </div>

          {/* Importar de novo o mesmo exercício substitui o plano inteiro. Dizer
              isso antes do clique é o que evita a surpresa de um plano trocado —
              e a troca vai para a trilha do órgão com o que saiu e o que entrou. */}
          {substituira && (
            <InfoBanner tone="warning">
              <div className="font-semibold">Já existe um PCA de {ano}.</div>
              <p className="m-0 mt-1">
                {substituira.arquivo} · {itens(substituira.itensIndexados)} · importado por{" "}
                {substituira.importadoPor} em {formatData(substituira.importadoEm)}. Importar
                substitui esse plano.
              </p>
            </InfoBanner>
          )}

          <p className="m-0 text-xs text-text-muted">
            XLSX, XLS, ODS ou CSV, com uma coluna de <code>descrição</code> ou <code>objeto</code>.
          </p>
          {importar.isError && (
            <InfoBanner tone="warning">
              {/* A mensagem do servidor aponta a linha do problema; repeti-la é o
                  que permite corrigir a planilha em vez de adivinhar. */}
              {importar.error instanceof Error
                ? importar.error.message
                : "Não foi possível importar o plano."}
            </InfoBanner>
          )}

          {importar.data && importar.data.avisos.length > 0 && (
            <InfoBanner tone="warning">
              <div className="font-semibold">PCA {importar.data.ano} importado. Confira:</div>
              <ul className="m-0 mt-1 list-disc pl-5">
                {importar.data.avisos.map((aviso) => (
                  <li key={aviso} className="break-words">{aviso}</li>
                ))}
              </ul>
            </InfoBanner>
          )}

          <div className="flex gap-2.5">
            <p id={motivoId} className="sr-only">
              Escolha a planilha do PCA para indexar.
            </p>
            <Button
              disabled={!arquivo || importar.isPending}
              ariaDescribedBy={arquivo ? undefined : motivoId}
              onClick={() => {
                if (!arquivo) return
                importar.mutate(
                  { ano: Number(ano), arquivo },
                  {
                    onSuccess: (importado) => {
                      setArquivo(null)
                      showToast(`PCA ${importado.ano} indexado: ${itens(importado.itensIndexados)}.`)
                    },
                  },
                )
              }}
            >
              {importar.isPending ? "Indexando..." : "Importar e indexar"}
            </Button>
          </div>
        </div>
      </SecaoDaPagina>
      <SecaoDaPagina id="planos" titulo="Planos Anexados" descricao="Um plano por exercício.">
        {planos.isPending ? (
          <InlineSpinner label="Consultando os planos do órgão..." />
        ) : lista.length === 0 ? (
          <InfoBanner tone="info">
            Nenhum PCA importado ainda.
          </InfoBanner>
        ) : (
          <Lista como="div">
            {lista.map((plano) => (
              <LinhaDoPlano
                key={plano.ano}
                plano={plano}
                doExercicioCorrente={plano.ano === exercicioCorrente}
              />
            ))}
          </Lista>
        )}

        {/* O aviso que a tela não dava: ter PCA de 2026 não cobre um processo
            aberto em 2027, e descobrir isso no painel do inciso II, processo a
            processo, é tarde demais. */}
        {!planos.isPending && lista.length > 0 && !doExercicio && (
          <div className="mt-4">
            <InfoBanner tone="warning">
              Falta o PCA de {exercicioCorrente}, usado pelos processos deste ano.
            </InfoBanner>
          </div>
        )}
      </SecaoDaPagina>

    </div>
  )
}

function itens(quantidade: number) {
  return quantidade === 1 ? "1 item" : `${quantidade} itens`
}

/** Um exercício já importado, com o que dele ficou procurável e o arquivo. */
function LinhaDoPlano({
  plano,
  doExercicioCorrente,
}: {
  plano: PlanoPca
  doExercicioCorrente: boolean
}) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)

  const baixar = async () => {
    setBaixando(true)
    try {
      const { conteudo, nomeSugerido } = await baixarPlanoPca(plano.ano)
      const endereco = URL.createObjectURL(conteudo)
      const ancora = document.createElement("a")
      ancora.href = endereco
      ancora.download = nomeSugerido ?? plano.arquivo
      ancora.click()
      // Sem revogar, cada download deixa o arquivo inteiro preso em memória.
      URL.revokeObjectURL(endereco)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível baixar a planilha.")
    } finally {
      setBaixando(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-tint-royal-bg text-royal">
        <IconFile size={18} />
      </span>
      <span className="block min-w-0 flex-[1_1_12rem]">
        <span className="block font-display text-md font-bold text-text-1">PCA {plano.ano}</span>
        {/* Quem importou fica na linha: substituir um plano é ato de gestão, e a
            tela precisa dizer de quem foi sem obrigar a abrir a trilha. */}
        {/* Sem truncar: quem importou e quando é o que responde "de onde veio
            este plano", e meia frase não responde. */}
        <span className="mt-0.5 block text-xs break-words text-text-muted">
          {plano.arquivo} · importado por {plano.importadoPor} em {formatData(plano.importadoEm)}
        </span>
      </span>
      {/* Itens indexados, e não "arquivo anexado": é o número que diz se a
          plataforma consegue procurar. */}
      <span className="flex items-center gap-1.5 text-sm font-semibold text-text-2">
        <IconCheck size={14} strokeWidth={2.5} />
        {itens(plano.itensIndexados)} {plano.itensIndexados === 1 ? "indexado" : "indexados"}
      </span>
      {doExercicioCorrente && <Tag tone="success">Exercício corrente</Tag>}
      {plano.arquivoGuardado ? (
        <Button
          size="sm"
          variant="secondary"
          icon={<IconDownload size={13} />}
          disabled={baixando}
          onClick={() => void baixar()}
        >
          {baixando ? "Baixando..." : "Baixar"}
        </Button>
      ) : (
        // Plano importado antes de a plataforma guardar o arquivo: oferecer o
        // download prometeria um arquivo que não existe.
        <span className="text-xs text-text-muted">Arquivo não guardado</span>
      )}
    </div>
  )
}
