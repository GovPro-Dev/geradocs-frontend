"use client"

import { useState } from "react"

import { Button, DateInput, Dropdown, FileUpload, FormField, Input, Textarea, ValidationMsg } from "@/components/ui"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { ESPECIES_DE_NORMA, type DadosDaNorma, type EspecieNorma, type Norma } from "@/lib/api/regulation-client"
import { dataBrasiliaISO } from "@/lib/format"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import { FORMATOS_DA_NORMA, citacaoDaNorma, eALeiGeral, errosDaNorma } from "@/lib/normas/norma"

const NENHUMA = ""

/**
 * Cadastro e correção da norma.
 *
 * <p>No cadastro o arquivo é obrigatório — norma sem o texto publicado não
 * serve à IA nem a quem confere. Na correção ele não aparece: trocar o arquivo
 * é outra ação, que guarda a versão anterior.
 */
export function FormularioDeNorma({
  chave,
  modo,
  inicial,
  pendente,
  substituiveis = [],
  onEnviar,
  onCancelar,
}: {
  /** Onde o digitado fica guardado na aba (§150); o arquivo não é guardado. */
  chave?: string
  modo: "cadastro" | "correcao"
  inicial: DadosDaNorma
  pendente: boolean
  /** As normas vigentes que a nova pode substituir, só no cadastro (ADR-100 do back-end). */
  substituiveis?: Norma[]
  onEnviar: (dados: DadosDaNorma, arquivo: File | null, substitui?: string) => void
  onCancelar: () => void
}) {
  const [substitui, setSubstitui] = useState(NENHUMA)
  const [dados, setDados] = useState<DadosDaNorma>(inicial)
  const [nomeDoArquivo, setNomeDoArquivo] = useState<string | null>(null)
  const [arquivo, setArquivo] = useState<File | null>(null)
  // Os erros aparecem depois da primeira tentativa: apontar campo vazio antes
  // de a pessoa começar a preencher é reclamar do que ela ainda vai fazer.
  const [tentou, setTentou] = useState(false)
  const local = useRascunhoLocal(chave ?? null, { dados, substitui }, { dados: inicial, substitui: NENHUMA }, (valores) => {
    setDados(valores.dados)
    setSubstitui(valores.substitui)
  })

  const erros = errosDaNorma(dados, modo === "cadastro" ? arquivo : undefined)
  const jurisprudencia = dados.especie === "JURISPRUDENCE"
  const temErro = Object.keys(erros).length > 0
  const alterar = (campo: keyof DadosDaNorma, valor: string) => setDados((d) => ({ ...d, [campo]: valor }))

  const enviar = () => {
    setTentou(true)
    if (!temErro) onEnviar(dados, arquivo, substitui === NENHUMA ? undefined : substitui)
  }

  return (
    <div className="flex flex-col gap-4">
      {local.recuperado && <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <FormField label="Espécie" required>
          <Dropdown
            value={dados.especie}
            onChange={(v) => alterar("especie", v as EspecieNorma)}
            ariaLabel="Espécie da norma"
            options={Object.entries(ESPECIES_DE_NORMA).map(([value, label]) => ({ value, label }))}
          />
        </FormField>
        <FormField label="Número">
          <Input
            value={dados.numero}
            onChange={(e) => alterar("numero", e.target.value)}
            placeholder={jurisprudencia ? "Ex.: Acórdão 1.234/2024-TCU-Plenário" : "Ex.: 10.210/2025"}
          />
          {jurisprudencia && (
            <p className="m-0 mt-1 text-xs text-text-3">Como o tribunal escreve; é assim que a norma é citada.</p>
          )}
          {tentou && erros.numero && <ValidationMsg type="error" msg={erros.numero} />}
          {eALeiGeral(dados.especie, dados.numero) && (
            <p className="m-0 mt-1 text-xs text-text-3">
              A Lei nº 14.133/2021 já vem com a plataforma, em Normas gerais: não precisa cadastrá-la.
            </p>
          )}
        </FormField>
        <FormField label="Data de publicação">
          <DateInput
            value={dados.publicadaEm}
            onChange={(valor) => alterar("publicadaEm", valor)}
            min="1900-01-01"
            max={dataBrasiliaISO()}
            ariaLabel="Data de publicação"
          />
          {tentou && erros.publicadaEm && <ValidationMsg type="error" msg={erros.publicadaEm} />}
        </FormField>
      </div>

      <FormField label="Ementa ou assunto" required>
        <Textarea
          value={dados.ementa}
          onChange={(e) => alterar("ementa", e.target.value)}
          rows={2}
          placeholder="Ex.: Regulamenta a Lei nº 14.133/2021 no âmbito do Município"
        />
        {tentou && erros.ementa && <ValidationMsg type="error" msg={erros.ementa} />}
      </FormField>

      <FormField label="Observação">
        <Textarea
          value={dados.observacao}
          onChange={(e) => alterar("observacao", e.target.value)}
          rows={2}
          placeholder="Ex.: aplica-se somente às contratações de obras."
        />
        {tentou && erros.observacao && <ValidationMsg type="error" msg={erros.observacao} />}
      </FormField>

      {modo === "cadastro" && substituiveis.length > 0 && (
        <FormField label="Substitui a norma">
          <Dropdown
            value={substitui}
            onChange={setSubstitui}
            ariaLabel="Norma que esta substitui"
            options={[
              { value: NENHUMA, label: "Nenhuma" },
              ...substituiveis.map((norma) => ({ value: norma.id, label: citacaoDaNorma(norma) })),
            ]}
          />
          {substitui !== NENHUMA && (
            <p className="m-0 mt-1 text-xs text-text-3">
              Ao cadastrar, a substituída é revogada e os documentos em elaboração que a citam recebem aviso.
            </p>
          )}
        </FormField>
      )}

      {modo === "cadastro" && (
        <FormField label="Arquivo da norma" required>
          <FileUpload
            file={nomeDoArquivo}
            onChange={setNomeDoArquivo}
            onArquivo={setArquivo}
            accept={FORMATOS_DA_NORMA}
            placeholder="Clique para selecionar a norma (até 10 MB) ou arraste o arquivo aqui"
          />
          {tentou && erros.arquivo && <ValidationMsg type="error" msg={erros.arquivo} />}
        </FormField>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="secondary"
          disabled={pendente}
          onClick={() => {
            local.concluir()
            onCancelar()
          }}
        >
          Cancelar
        </Button>
        <Button disabled={pendente} onClick={enviar}>
          {pendente ? "Enviando..." : modo === "cadastro" ? "Cadastrar Norma" : "Salvar Alterações"}
        </Button>
      </div>
    </div>
  )
}
