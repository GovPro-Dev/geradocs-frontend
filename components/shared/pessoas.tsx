import { Tag } from "@/components/ui"
import { formatData, formatDataHora } from "@/lib/format"
import { PERFIL_ACESSO_LABEL, type Usuario } from "@/lib/types"

/**
 * As colunas das tabelas de pessoas (Servidores e Usuários) aparecem pela
 * largura do cartão, como na lista de processos, e a tabela nunca rola na
 * horizontal: o que não tem coluna vem embaixo do nome (`DetalhesDaPessoa`).
 */
export const COLUNA_DE_PESSOAS = {
  perfil: "hidden @lg:table-cell",
  entidade: "hidden @2xl:table-cell",
  cargo: "hidden @4xl:table-cell",
  acesso: "hidden @min-[60rem]:table-cell",
} as const

export function CargoEMatricula({ usuario }: { usuario: Usuario }) {
  return (
    <>
      {usuario.cargo && <span className="block">{usuario.cargo}</span>}
      <span className="block font-mono text-xs text-text-muted">{usuario.matricula ?? "Sem matrícula"}</span>
    </>
  )
}

/** O dia do último acesso; a hora fica na dica, como na lista de processos. */
export function UltimoAcesso({ usuario }: { usuario: Usuario }) {
  if (!usuario.ultimoAcesso) return <>Nunca acessou</>
  return (
    <span className="whitespace-nowrap" title={formatDataHora(usuario.ultimoAcesso)}>
      {formatData(usuario.ultimoAcesso)}
    </span>
  )
}

/** O que as colunas recolhidas diriam, embaixo do nome. Cada linha some quando a coluna dela aparece. */
export function DetalhesDaPessoa({ usuario, entidade }: { usuario: Usuario; entidade?: string }) {
  return (
    <div className="mt-1.5 flex flex-col pl-10 items-start gap-1 text-xs text-text-3 @min-[60rem]:hidden">
      <span className="@lg:hidden">
        <Tag tone={usuario.perfilAcesso === "coordenador" ? "success" : "neutral"}>
          {PERFIL_ACESSO_LABEL[usuario.perfilAcesso]}
        </Tag>
      </span>
      {entidade && <span className="@2xl:hidden">{`Entidade: ${entidade}`}</span>}
      <span className="@4xl:hidden">
        {[usuario.cargo, usuario.matricula ? `Matrícula ${usuario.matricula}` : "Sem matrícula"].filter(Boolean).join(" · ")}
      </span>
      <span>
        {usuario.ultimoAcesso && "Último acesso: "}
        <UltimoAcesso usuario={usuario} />
      </span>
    </div>
  )
}
