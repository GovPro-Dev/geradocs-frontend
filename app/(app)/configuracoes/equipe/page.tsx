"use client"

import { CabecalhoComSecoes } from "@/components/configuracoes/cabecalho-com-secoes"
import { SecretariasDoOrgao } from "@/components/configuracoes/secretarias-do-orgao"
import { UsuariosDoOrgao } from "@/components/configuracoes/usuarios-do-orgao"

const SECOES = [
  { id: "secretarias", rotulo: "Secretarias" },
  { id: "usuarios", rotulo: "Usuários" },
]

/**
 * Equipe (§163): as secretarias do órgão e as pessoas que usam a plataforma.
 *
 * Eram dois menus, Secretarias e Usuários. As secretarias reúnem as pessoas, e
 * os usuários são essas pessoas: viraram uma tela, com as secretarias antes.
 * Os endereços antigos levam à seção correspondente.
 */
export default function Equipe() {
  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <CabecalhoComSecoes
        titulo="Equipe"
        descricao="As secretarias do órgão e as pessoas que usam a plataforma."
        secoes={SECOES}
      />
      <div className="flex flex-col gap-8">
        <SecretariasDoOrgao />
        <UsuariosDoOrgao />
      </div>
    </div>
  )
}
