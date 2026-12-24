"use client"

import { createContext, useContext } from "react"

const Contexto = createContext(false)

/**
 * A tela do processo em somente leitura (§183): o editor e a capa do processo encerrado.
 *
 * <p>A tela diz uma vez, no topo, que o processo está encerrado, e cada componente que grava pergunta aqui se
 * ainda pode. É a mesma regra da prop `somenteLeitura` dos painéis da Cotação e das manifestações, sem repassá-la
 * por todos os níveis. Fora de uma tela que a declare, vale a edição.
 */
export const SomenteLeitura = Contexto.Provider

export const useSomenteLeitura = () => useContext(Contexto)
