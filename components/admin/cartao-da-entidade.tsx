"use client"

import Link from "next/link"
import { type ReactNode, useState } from "react"

import { Button, Tag } from "@/components/ui"
import { IconBuilding, IconPencil } from "@/components/ui/icons"
import { AproveitamentoDaIa } from "@/components/admin/aproveitamento-da-ia"
import { EspacoDeFora } from "@/components/admin/espaco-de-fora"
import { TetoDeIa } from "@/components/admin/teto-de-ia"
import { MenuDeAcoes } from "@/components/shared/suspenso"
import { limiteDeUsuariosAtingido } from "@/lib/dominio/entidade"
import { SEM_VALOR } from "@/lib/format"
import { TIPO_ENTIDADE_LABEL, type Tenant } from "@/lib/types"

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs font-semibold tracking-caps text-text-muted uppercase">{rotulo}</dt>
      <dd className="m-0 mt-0.5">{children}</dd>
    </div>
  )
}

/**
 * Uma entidade da lista, com a ficha à vista, como as secretarias (§163): o que
 * o plano dá, o que já foi usado e, à direita, editar e desativar.
 *
 * <p>Entidade com servidor vinculado não é desativada: os servidores dela
 * ficariam apontando para uma entidade fora da lista e os processos, órfãos. O
 * servidor recusa; a tela diz por quê antes, e leva a quem resolve.
 */
export function CartaoDaEntidade({
  entidade,
  servidores,
  pendente,
  onEditar,
  onDesativar,
}: {
  entidade: Tenant
  /** Quantos servidores ela tem vinculados. */
  servidores: number
  /** A desativação em andamento. */
  pendente: boolean
  onEditar: () => void
  onDesativar: () => void
}) {
  const [confirmando, setConfirmando] = useState(false)
  const tituloId = `entidade-${entidade.id}`
  const lotada = limiteDeUsuariosAtingido(entidade)

  return (
    <article aria-labelledby={tituloId}>
      <header className="flex flex-wrap items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-tint-royal-bg text-royal">
          <IconBuilding size={15} />
        </span>
        <div className="flex min-w-48 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1 pt-1">
          {/* Só o nome: o identificador é assunto do servidor, e ninguém o digita. */}
          <h2 id={tituloId} className="m-0 min-w-0 text-base leading-snug font-semibold break-words text-text-1">
            {entidade.nome}
          </h2>
          <Tag tone="neutral">{TIPO_ENTIDADE_LABEL[entidade.tipo]}</Tag>
        </div>
        {!confirmando && (
          <div className="ml-auto flex items-center gap-1">
            <Button variant="secondary" size="sm" icon={<IconPencil size={13} />} onClick={onEditar}>
              Editar
            </Button>
            <MenuDeAcoes
              rotulo={`Ações de ${entidade.nome}`}
              acoes={[{ rotulo: "Desativar", aoEscolher: () => setConfirmando(true), perigo: true }]}
            />
          </div>
        )}
      </header>

      <dl className="m-0 mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:pl-11 xl:grid-cols-4">
        <Dado rotulo="Usuários do plano">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-sm text-text-1">
            {entidade.limiteUsuarios === undefined
              ? SEM_VALOR
              : `${entidade.usuariosAtivos ?? 0} de ${entidade.limiteUsuarios}`}
            {lotada && <Tag tone="warning">Limite atingido</Tag>}
          </span>
        </Dado>
        <Dado rotulo="Teto mensal de IA">
          <TetoDeIa entidadeId={entidade.id} />
        </Dado>
        <Dado rotulo="Aproveitamento da IA">
          <AproveitamentoDaIa entidadeId={entidade.id} />
        </Dado>
        <Dado rotulo="Documentos de fora">
          <EspacoDeFora entidadeId={entidade.id} />
        </Dado>
      </dl>

      {confirmando &&
        (servidores > 0 ? (
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 rounded-md bg-ice px-3 py-2">
            <span className="mr-auto text-sm text-text-2">
              {servidores === 1 ? "Há 1 servidor vinculado." : `Há ${servidores} servidores vinculados.`} Desative-os
              antes de desativar a entidade.
            </span>
            <Link href="/admin/servidores" className="px-2 text-sm font-semibold text-royal no-underline hover:underline">
              Abrir Servidores
            </Link>
            <Button variant="secondary" size="sm" onClick={() => setConfirmando(false)}>
              Fechar
            </Button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 rounded-md bg-tint-danger-bg px-3 py-2">
            <span className="mr-auto text-sm text-text-2">
              Desativar esta entidade? Ela sai da lista, e o que ela produziu fica guardado.
            </span>
            <Button variant="secondary" size="sm" onClick={() => setConfirmando(false)}>
              Manter
            </Button>
            <Button variant="danger-soft" size="sm" disabled={pendente} onClick={onDesativar}>
              {pendente ? "Desativando..." : "Desativar"}
            </Button>
          </div>
        ))}
    </article>
  )
}
