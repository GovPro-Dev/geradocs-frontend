"use client"

import { useState, type ReactNode } from "react"

import { AvisoDeSenhaProvisoria } from "@/components/layout/AvisoDeSenhaProvisoria"
import Sidebar from "@/components/layout/Sidebar"
import { IconMenu } from "@/components/ui/icons"

/**
 * Shell autenticado responsivo: no laptop (≥1024px) a sidebar é fixa de 240px;
 * abaixo disso vira drawer off-canvas aberto pelo hambúrguer, fechado ao
 * navegar ou tocar no backdrop.
 *
 * Não há barra superior (§163): o título é de cada página, a busca de
 * processos está na lista e "Novo Processo" está na tela de processos. Abaixo
 * de 1024px sobra só uma faixa fina com o hambúrguer, porque sem ela o celular
 * não teria como abrir o menu.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const [sidebarAberta, setSidebarAberta] = useState(false)

  return (
    <div className="flex h-dvh overflow-hidden bg-ice">
      <Sidebar aberta={sidebarAberta} onNavigate={() => setSidebarAberta(false)} />
      {sidebarAberta && (
        <div
          className="fixed inset-0 z-55 bg-navy/50 lg:hidden"
          onClick={() => setSidebarAberta(false)}
          aria-hidden
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-surface px-4 lg:hidden">
          <button
            type="button"
            aria-label="Abrir menu de navegação"
            onClick={() => setSidebarAberta(true)}
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-ice text-text-3"
          >
            <IconMenu size={18} />
          </button>
          <span className="font-display text-md font-extrabold tracking-heading text-text-1">GeraDocs</span>
        </div>
        <AvisoDeSenhaProvisoria />
        {/*
          `relative` não é enfeite: `sr-only` é `position: absolute`, e sem um
          ancestral posicionado o bloco de contenção dele vira a página inteira.
          Um aviso de leitor de tela no fim de um formulário longo escapava do
          `main`, esticava o documento e produzia uma segunda barra de rolagem
          com uma faixa branca no fim da página.
        */}
        <main className="relative flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  )
}
