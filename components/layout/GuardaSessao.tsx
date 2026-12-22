"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useEffect, useLayoutEffect, type ReactNode } from "react"

import { MarcaCarregando } from "@/components/shared/marca-carregando"
import { Button } from "@/components/ui"
import { aoExpirarSessao } from "@/lib/api/client"
import { chaves, useSessao } from "@/lib/api/hooks"
import { rotaInicial, rotaPermitida } from "@/lib/auth/acesso"
import { entrarNaAba } from "@/lib/navegador/rascunho-local"

import { useRotaAtual } from "./use-rota-atual"

/**
 * Guarda do shell autenticado. Sem sessão → /login. Com sessão mas sem acesso à
 * rota (RBAC) → vai para a primeira tela do perfil. Enquanto resolve a sessão, mostra um splash.
 * É client-side porque o access token vive somente na memória do navegador.
 */
export default function GuardaSessao({ children }: { children: ReactNode }) {
  const router = useRouter()
  const pathname = useRotaAtual()
  const sessao = useSessao()
  const queryClient = useQueryClient()

  // Sessão que cai com a tela aberta (limite de 10h ou 2h sem uso): os dados
  // da pessoa saem da memória e a sessão vira "ninguém logado", o que leva ao
  // login pelo mesmo caminho de quem nunca entrou. A tela de login diz o motivo.
  useEffect(
    () =>
      aoExpirarSessao(() => {
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== chaves.sessao[0] })
        queryClient.setQueryData(chaves.sessao, null)
      }),
    [queryClient],
  )

  // Os rascunhos da aba são de quem os digitou (decisão 150). O efeito de layout
  // roda antes dos efeitos das telas, que são os que recolocam o rascunho.
  const usuarioId = sessao.data?.usuario.id
  useLayoutEffect(() => {
    if (usuarioId) entrarNaAba(usuarioId)
  }, [usuarioId])

  const perfil = sessao.data?.usuario.perfilAcesso
  const semSessao = sessao.isSuccess && sessao.data === null
  const semAcesso = perfil !== undefined && !rotaPermitida(perfil, pathname)

  useEffect(() => {
    if (semSessao) router.replace("/login")
    else if (semAcesso && perfil) router.replace(rotaInicial(perfil))
  }, [semSessao, semAcesso, perfil, router])

  if (sessao.isPending || semSessao || semAcesso) {
    return (
      <div className="flex h-dvh items-center justify-center bg-ice">
        <div className="flex flex-col items-center gap-3">
          <MarcaCarregando tamanho={56} />
          <span className="text-sm text-text-3" role="status">Carregando…</span>
        </div>
      </div>
    )
  }

  if (sessao.isError) {
    return (
      <div className="flex h-dvh items-center justify-center bg-ice px-4">
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <h1 className="m-0 font-display text-lg font-extrabold text-text-1">Servidor Indisponível</h1>
          <p className="m-0 text-sm text-text-3">
            Não foi possível validar sua sessão. Tente novamente.
          </p>
          <Button variant="secondary" onClick={() => void sessao.refetch()}>Tentar Novamente</Button>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
