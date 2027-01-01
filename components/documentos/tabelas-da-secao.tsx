"use client"

import { useContext, useId, useState } from "react"

import { Button, Input } from "@/components/ui"
import { IconInfo, IconPencil, IconPlus, IconTrash, IconX } from "@/components/ui/icons"
import { OrientacaoDaIaContexto } from "@/components/documentos/orientacao-da-ia"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { inserirTabela, problemaDaTabela, substituirTabela, tabelaEmBranco, tabelasDoTexto } from "@/lib/dominio/tabela"
import { focoNaRolagem } from "@/lib/navegador/foco-na-rolagem"
import { type RascunhoLocal, useRascunhoLocal } from "@/lib/navegador/rascunho-local"

type GradeAberta = { indice: number | null; linhas: string[][] }

/**
 * O editor de tabela da seção (§101).
 *
 * <p>A tabela continua sendo texto, uma linha por linha da tabela e as células
 * separadas por "|" (ADR-062 do back-end). Quem prefere corrige ali mesmo; quem
 * não quer contar barras abre a tabela aqui, em grade, e o editor devolve ao
 * texto no mesmo formato. Fica numa linha só embaixo do campo, porque é
 * complemento: o campo de texto continua sendo a seção.
 */
export function TabelasDaSecao({ texto, onChange }: { texto: string; onChange: (texto: string) => void }) {
  const tabelas = tabelasDoTexto(texto)
  const editor = useContext(OrientacaoDaIaContexto)
  const notas = editor?.notasDaMinuta ?? []
  const chave = editor?.chaveDasTabelas ?? null
  const [notasAbertas, setNotasAbertas] = useState(false)
  const notasId = useId()
  // `indice` nulo é a tabela nova, que ainda não está no texto.
  const [editando, setEditando] = useState<GradeAberta | null>(null)
  // Outra seção é outra grade: a aberta não passa de uma seção para a outra.
  const [chaveDaGrade, setChaveDaGrade] = useState(chave)
  if (chaveDaGrade !== chave) {
    setChaveDaGrade(chave)
    setEditando(null)
  }
  // A grade aberta, com o digitado, volta depois de atualizar; fechá-la a tira da aba (§150).
  const local = useRascunhoLocal(chave, { editando }, { editando: null }, (valores) => setEditando(valores.editando))

  if (editando) {
    // A tabela que saiu do texto depois de aberta volta como nova, e não some.
    const indice = editando.indice !== null && editando.indice < tabelas.length ? editando.indice : null
    return (
      <EditorDeTabela
        linhas={editando.linhas}
        onLinhas={(linhas) => setEditando((atual) => (atual ? { ...atual, linhas } : atual))}
        nova={indice === null}
        local={local}
        onCancelar={() => setEditando(null)}
        onSalvar={(linhas) => {
          onChange(indice === null ? inserirTabela(texto, linhas) : substituirTabela(texto, indice, linhas))
          setEditando(null)
        }}
        onExcluir={() => {
          if (indice !== null) onChange(substituirTabela(texto, indice, null))
          setEditando(null)
        }}
      />
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      {/*
        As ferramentas do texto (§112): o ícone alinha com a borda do campo
        acima, e não com o recuo do botão. As notas da minuta ficam na mesma
        linha, à direita, recolhidas (§114).
      */}
      <div className="-mx-3.5 flex flex-wrap items-center gap-1">
        {tabelas.map((tabela, i) => (
          <Button
            key={tabela.inicio}
            size="sm"
            variant="ghost"
            icon={<IconPencil size={13} />}
            title={tabela.linhas[0]?.join(" · ")}
            onClick={() => setEditando({ indice: i, linhas: tabela.linhas.map((linha) => [...linha]) })}
          >
            {`Editar tabela ${i + 1}`}
          </Button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          icon={<IconPlus size={13} />}
          onClick={() => setEditando({ indice: null, linhas: tabelaEmBranco() })}
        >
          Inserir tabela
        </Button>
        {notas.length > 0 && (
          <span className="ml-auto">
            <Button
              size="sm"
              variant="ghost"
              icon={<IconInfo size={13} />}
              ariaExpanded={notasAbertas}
              ariaControls={notasId}
              onClick={() => setNotasAbertas((estavam) => !estavam)}
            >
              {`Notas da AGU (${notas.length})`}
            </Button>
          </span>
        )}
      </div>
      {notasAbertas && (
        <ul
          ref={focoNaRolagem}
          id={notasId}
          aria-label="Notas da AGU"
          className="m-0 flex max-h-48 list-disc flex-col gap-1 overflow-y-auto rounded-md bg-ice py-2 pr-3 pl-7 text-xs text-text-3"
        >
          {notas.map((nota) => (
            <li key={nota}>{nota}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** A grade: cabeçalho e linhas, com acrescentar e tirar linha e coluna. */
function EditorDeTabela({
  linhas,
  onLinhas,
  nova,
  local,
  onSalvar,
  onCancelar,
  onExcluir,
}: {
  linhas: string[][]
  onLinhas: (linhas: string[][]) => void
  nova: boolean
  local: RascunhoLocal
  onSalvar: (linhas: string[][]) => void
  onCancelar: () => void
  onExcluir: () => void
}) {
  const setLinhas = (mudar: (atuais: string[][]) => string[][]) => onLinhas(mudar(linhas))
  const [excluindo, setExcluindo] = useState(false)
  const motivoId = useId()
  const colunas = linhas[0]?.length ?? 0
  const problema = problemaDaTabela(linhas)

  const trocar = (l: number, c: number, valor: string) =>
    setLinhas((atuais) => atuais.map((linha, i) => (i === l ? linha.map((cel, j) => (j === c ? valor : cel)) : linha)))
  const maisLinha = () => setLinhas((atuais) => [...atuais, Array<string>(colunas).fill("")])
  const maisColuna = () =>
    setLinhas((atuais) => atuais.map((linha, i) => [...linha, i === 0 ? `Coluna ${linha.length + 1}` : ""]))
  const semLinha = (l: number) => setLinhas((atuais) => atuais.filter((_, i) => i !== l))
  const semColuna = (c: number) => setLinhas((atuais) => atuais.map((linha) => linha.filter((_, j) => j !== c)))

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-royal bg-surface p-3">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} />
      <div className="text-sm font-semibold text-text-1">{nova ? "Nova tabela" : "Editar tabela"}</div>
      <div className="overflow-x-auto">
        <table className="border-collapse text-xs">
          <tbody>
            {linhas.map((linha, l) => (
              <tr key={l}>
                {linha.map((celula, c) => (
                  <td key={c} className="min-w-28 p-0.5 align-top">
                    <Input
                      value={celula}
                      onChange={(e) => trocar(l, c, e.target.value)}
                      ariaLabel={l === 0 ? `Cabeçalho da coluna ${c + 1}` : `Linha ${l}, coluna ${c + 1}`}
                      className={l === 0 ? "font-semibold" : ""}
                    />
                  </td>
                ))}
                <td className="p-0.5 align-middle">
                  {l > 0 && linhas.length > 2 && (
                    <Acao rotulo={`Tirar a linha ${l}`} onClick={() => semLinha(l)}>
                      <IconX size={13} />
                    </Acao>
                  )}
                </td>
              </tr>
            ))}
            {colunas > 2 && (
              <tr>
                {linhas[0]?.map((_, c) => (
                  <td key={c} className="p-0.5 text-center">
                    <Acao rotulo={`Tirar a coluna ${c + 1}`} onClick={() => semColuna(c)}>
                      <IconX size={13} />
                    </Acao>
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {/* Uma linha só de botões: a grade acima já ocupa o espaço. */}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" icon={<IconPlus size={13} />} onClick={maisLinha}>
          Linha
        </Button>
        <Button size="sm" variant="secondary" icon={<IconPlus size={13} />} onClick={maisColuna}>
          Coluna
        </Button>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
        <Button size="sm" disabled={problema !== null} ariaDescribedBy={motivoId} onClick={() => onSalvar(linhas)}>
          {nova ? "Inserir no texto" : "Salvar tabela"}
        </Button>
        <Button size="sm" variant="secondary" onClick={onCancelar}>
          Cancelar
        </Button>
        {!nova &&
          (excluindo ? (
            <>
              <span className="text-xs text-text-3">Tirar a tabela do texto?</span>
              <Button size="sm" variant="danger-soft" onClick={onExcluir}>
                Confirmar
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setExcluindo(false)}>
                Manter
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" icon={<IconTrash size={13} />} onClick={() => setExcluindo(true)}>
              Excluir tabela
            </Button>
          ))}
      </div>
      <p id={motivoId} className={problema ? "m-0 text-xs text-text-muted" : "sr-only"}>
        {problema ?? "A tabela volta ao texto da seção. Salve a seção para gravar."}
      </p>
    </div>
  )
}

/** Ação de ícone, com o nome para quem não vê o ícone. */
function Acao({ rotulo, onClick, children }: { rotulo: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      onClick={onClick}
      className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-sm text-text-3 transition-colors hover:bg-ice hover:text-royal"
    >
      {children}
    </button>
  )
}
