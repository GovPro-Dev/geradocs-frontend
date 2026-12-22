"use client"

import { useState } from "react"

import { Button, Tag } from "@/components/ui"
import { IconPlus } from "@/components/ui/icons"
import { SecaoDaPagina } from "@/components/configuracoes/secao-da-pagina"
import { EmptyState, ErrorState, SkeletonRows } from "@/components/shared/estados"
import { CargoEMatricula, COLUNA_DE_PESSOAS, DetalhesDaPessoa, UltimoAcesso } from "@/components/shared/pessoas"
import { Th } from "@/components/shared/tabela"
import { useToast } from "@/components/shared/providers"
import { CadastroDeServidor, SEM_RECUSAS, type DadosDoCadastro } from "@/components/admin/cadastro-de-servidor"
import { CredenciaisIniciais } from "@/components/admin/credenciais-iniciais"
import { ApiError } from "@/lib/api/auth-client"
import { useConfigTenant, useCriarUsuario, useSessao, useUsuarios } from "@/lib/api/hooks"
import { avisoDeLimiteAtingido, limiteDeUsuariosAtingido } from "@/lib/dominio/entidade"
import { formatCPF } from "@/lib/auth/cpf"
import { esquecerRascunho, useAbrirComRascunho } from "@/lib/navegador/rascunho-local"
import { PERFIL_ACESSO_LABEL } from "@/lib/types"

/**
 * Usuários e permissões do órgão: quem entra e com qual perfil.
 *
 * <p>A senha de primeiro acesso é sorteada pelo servidor e só aparece uma vez —
 * por isso o aviso de credenciais vive fora do painel de cadastro, que fecha no
 * sucesso.
 *
 * É a segunda seção da Equipe (§163), depois das secretarias.
 */
export function UsuariosDoOrgao() {
  const showToast = useToast()
  const { data: sessao } = useSessao()
  const entidade = sessao?.entidade
  // A entidade lida por inteiro, e não a da sessão: só ela traz quantos
  // usuários ocupam vaga, que é o que decide se o cadastro abre (ADR-060 do back-end).
  const { data: entidadeComVagas } = useConfigTenant(entidade?.id)
  const lotada = entidadeComVagas !== undefined && limiteDeUsuariosAtingido(entidadeComVagas)
  const servidores = useUsuarios(entidade?.id)
  const criarServidor = useCriarUsuario()

  const [novoServidor, setNovoServidor] = useState(false)
  const [credenciais, setCredenciais] = useState<{
    nome: string
    chave: string
    senha: string
  } | null>(null)

  // O cadastro digitado e não enviado volta aberto depois de atualizar, sem o CPF (§150).
  const chaveDoCadastro = entidade ? `servidor-novo:${entidade.id}` : null
  useAbrirComRascunho(chaveDoCadastro, () => setNovoServidor(true))

  const abrirOuFecharCadastro = (aberto: boolean) => {
    // A recusa da tentativa anterior não vale para um painel que reabre vazio.
    criarServidor.reset()
    setNovoServidor(aberto)
  }

  const salvar = (dados: DadosDoCadastro) =>
    criarServidor.mutate(dados, {
      onSuccess: (criado) => {
        setCredenciais({
          // O CPF digitado, e não o da resposta: o servidor mascara de
          // propósito, e credencial pela metade não abre porta nenhuma.
          nome: criado.usuario.nome,
          chave: dados.cpf,
          senha: criado.senhaProvisoria,
        })
        showToast("Servidor cadastrado.")
        if (chaveDoCadastro) esquecerRascunho(chaveDoCadastro)
        setNovoServidor(false)
      },
      onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível cadastrar."),
    })

  return (
    <SecaoDaPagina
      id="usuarios"
      titulo="Usuários"
      descricao="Quem entra na plataforma e com qual perfil de acesso."
      acoes={
        <Button
          size="sm"
          icon={<IconPlus size={13} strokeWidth={2.5} />}
          // No limite o botão para e diz por quê; a API recusa de qualquer
          // jeito quem o reabilitar no navegador.
          disabled={lotada && !novoServidor}
          ariaDescribedBy={lotada ? "motivo-limite-de-usuarios" : undefined}
          onClick={() => abrirOuFecharCadastro(!novoServidor)}
        >
          Adicionar Servidor
        </Button>
      }
    >
      {/* Fora do painel de cadastro: ele fecha no sucesso, e o aviso nascia
          desmontado — o servidor era gravado e a senha nunca aparecia. */}
      {credenciais && (
        <div className="mb-4">
          <CredenciaisIniciais
            nome={credenciais.nome}
            chave={credenciais.chave}
            senha={credenciais.senha}
            titulo="Credenciais de Primeiro Acesso"
            onFechar={() => setCredenciais(null)}
          />
        </div>
      )}
      {novoServidor && (
        <div className="mb-4">
          {/* A mesma ficha de cadastro do administrador, com a entidade travada
              na do coordenador: ele só cadastra na própria. */}
          <CadastroDeServidor
            {...(chaveDoCadastro ? { chave: chaveDoCadastro } : {})}
            titulo="Adicionar Servidor à Entidade"
            entidade={{
              fixa: {
                id: entidade?.id ?? "",
                nome: entidade?.nome ?? "",
                limiteUsuarios: entidadeComVagas?.limiteUsuarios,
                usuariosAtivos: entidadeComVagas?.usuariosAtivos,
              },
            }}
            // Coordenadores são nomeados pelo administrador da plataforma.
            perfis="apenasServidor"
            salvando={criarServidor.isPending}
            recusas={criarServidor.error instanceof ApiError ? criarServidor.error.campos : SEM_RECUSAS}
            onCadastrar={salvar}
            onCancelar={() => abrirOuFecharCadastro(false)}
          />
        </div>
      )}

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        {entidadeComVagas?.limiteUsuarios !== undefined && entidadeComVagas.usuariosAtivos !== undefined && (
          <p className="m-0 border-b border-border-soft px-5 py-3 text-sm text-text-3">
            {entidadeComVagas.usuariosAtivos} de {entidadeComVagas.limiteUsuarios} usuários do plano
          </p>
        )}
        {lotada && entidadeComVagas?.limiteUsuarios !== undefined && (
          <p id="motivo-limite-de-usuarios" className="m-0 border-b border-border-soft px-5 py-3 text-sm text-text-3">
            {avisoDeLimiteAtingido(entidadeComVagas.limiteUsuarios)} Para cadastrar, desative um usuário
            ou peça ao administrador da plataforma para ampliar o limite.
          </p>
        )}
        {servidores.isPending && <SkeletonRows rows={4} />}
        {servidores.isError && <ErrorState onRetry={() => void servidores.refetch()} />}
        {servidores.isSuccess && servidores.data.length === 0 && (
          <EmptyState message="Nenhum servidor vinculado a esta entidade" />
        )}
        {servidores.isSuccess && servidores.data.length > 0 && (
          <div className="@container">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border bg-ice">
                  <Th>Servidor</Th>
                  <Th className={COLUNA_DE_PESSOAS.cargo}>Cargo e Matrícula</Th>
                  <Th className={COLUNA_DE_PESSOAS.perfil}>Perfil de Acesso</Th>
                  <Th className={COLUNA_DE_PESSOAS.acesso}>Último Acesso</Th>
                </tr>
              </thead>
              <tbody>
                {servidores.data.map((u, idx) => (
                  <tr
                    key={u.id}
                    className={idx < servidores.data.length - 1 ? "border-b border-ice" : ""}
                  >
                    <td className="px-4 py-3.25">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-7.5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-on-dark gradient-user">
                          {u.iniciais}
                        </span>
                        <div className="min-w-0">
                          <div className="text-base font-semibold break-words text-text-1">{u.nome}</div>
                          <div className="font-mono text-xs text-text-muted">
                            {u.cpf.includes("*") ? u.cpf : formatCPF(u.cpf)}
                          </div>
                        </div>
                      </div>
                      <DetalhesDaPessoa usuario={u} />
                    </td>
                    <td className={`px-4 py-3.25 text-sm text-text-3 ${COLUNA_DE_PESSOAS.cargo}`}>
                      <CargoEMatricula usuario={u} />
                    </td>
                    <td className={`px-4 py-3.25 ${COLUNA_DE_PESSOAS.perfil}`}>
                      <Tag tone={u.perfilAcesso === "coordenador" ? "success" : "neutral"}>
                        {PERFIL_ACESSO_LABEL[u.perfilAcesso]}
                      </Tag>
                    </td>
                    <td className={`px-4 py-3.25 text-sm text-text-muted ${COLUNA_DE_PESSOAS.acesso}`}>
                      <UltimoAcesso usuario={u} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </SecaoDaPagina>
  )
}
