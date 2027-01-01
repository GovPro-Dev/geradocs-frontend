"use client"

import { useState } from "react"

import { Button, SearchInput } from "@/components/ui"

/** Quantos itens a lista mostra antes de Ver Todos (decisão 215). */
const PRIMEIROS = 10

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()

/** A lista longa mostra os primeiros, com busca e Ver Todos. A curta não muda em nada. */
export function useListaCurta<T>(itens: readonly T[], textoDe: (item: T) => string) {
  const [busca, setBusca] = useState("")
  const [todos, setTodos] = useState(false)
  const longa = itens.length > PRIMEIROS
  const termo = semAcento(busca.trim())
  const achados = longa && termo ? itens.filter((item) => semAcento(textoDe(item)).includes(termo)) : itens
  return {
    visiveis: longa && !todos ? achados.slice(0, PRIMEIROS) : achados,
    achados: achados.length,
    longa,
    busca,
    setBusca,
    todos,
    setTodos,
  }
}

type ListaCurta = Omit<ReturnType<typeof useListaCurta>, "visiveis">

export function BuscaNaLista({ lista, rotulo }: { lista: ListaCurta; rotulo: string }) {
  if (!lista.longa) return null
  return (
    <div className="mb-2.5">
      <SearchInput placeholder={rotulo} value={lista.busca} onChange={(e) => lista.setBusca(e.target.value)} grow />
    </div>
  )
}

export function VerTodos({ lista }: { lista: ListaCurta }) {
  if (!lista.longa) return null
  if (lista.achados === 0) {
    return <p className="m-0 mt-2.5 text-sm text-text-3">Nenhum item com “{lista.busca.trim()}”.</p>
  }
  if (lista.achados <= PRIMEIROS) return null
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm text-text-3">
      {!lista.todos && `Mostrando ${PRIMEIROS} de ${lista.achados}.`}
      <Button size="sm" variant="ghost" onClick={() => lista.setTodos(!lista.todos)}>
        {lista.todos ? `Mostrar Só ${PRIMEIROS}` : "Ver Todos"}
      </Button>
    </div>
  )
}
