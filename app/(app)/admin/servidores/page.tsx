"use client"

import { useState } from "react"

import { Button, Dropdown, InfoBanner, Input, Tag } from "@/components/ui"
import { IconPlus, IconUserX } from "@/components/ui/icons"
import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"
import { EmptyState, ErrorState, SkeletonRows } from "@/components/shared/estados"
import { FotoDePerfil } from "@/components/shared/foto-de-perfil"
import { CargoEMatricula, COLUNA_DE_PESSOAS, DetalhesDaPessoa, UltimoAcesso } from "@/components/shared/pessoas"
import { Th } from "@/components/shared/tabela"
import { useToast } from "@/components/shared/providers"
import { CadastroDeServidor, SEM_RECUSAS, type DadosDoCadastro } from "@/components/admin/cadastro-de-servidor"
import { CredenciaisIniciais } from "@/components/admin/credenciais-iniciais"
import { FichaDoServidor } from "@/components/admin/ficha-do-servidor"
import { ApiError } from "@/lib/api/auth-client"
import { useCriarUsuario, useEntidades, useRemoverUsuario, useUsuarios } from "@/lib/api/hooks"
import { formatCPF } from "@/lib/auth/cpf"
import { esquecerRascunho, useAbrirComRascunho } from "@/lib/navegador/rascunho-local"
import { PERFIL_ACESSO_LABEL, type PerfilAcesso, type Usuario } from "@/lib/types"

/** Onde fica na aba o cadastro de servidor digitado e não enviado (§150). */
const CADASTRO_NOVO = "servidor-novo:admin"

/** Só os dois perfis de entidade: o admin geral não é listado aqui. */
const perfilTone = (p: PerfilAcesso) => (p === "coordenador" ? "success" : "neutral")

export default function AdminServidores() {
  const showToast = useToast()

  // Filtros da listagem
  const [filtroEntidade, setFiltroEntidade] = useState("")
  const [buscaServidor, setBuscaServidor] = useState("")
  const [filtroFuncao, setFiltroFuncao] = useState("")

  const usuarios = useUsuarios(undefined, buscaServidor)
  const entidades = useEntidades()
  const criar = useCriarUsuario()
  const remover = useRemoverUsuario()

  const [novo, setNovo] = useState(false)
  const [credenciais, setCredenciais] = useState<{ nome: string; chave: string; senha: string } | null>(null)
  const [fichaAberta, setFichaAberta] = useState<string | null>(null)
  // O cadastro digitado e não enviado volta aberto depois de atualizar, sem o CPF (§150).
  useAbrirComRascunho(CADASTRO_NOVO, () => setNovo(true))

  /**
   * Esta tela é a dos servidores das entidades.
   *
   * <p>O administrador geral da plataforma nasce com o banco (é ele quem está
   * logado aqui) e não pertence a entidade alguma. Listá-lo entre os servidores
   * ofereceria um botão de desativar a única conta capaz de administrar o
   * sistema — e cadastrá-lo de novo não é possível, por isso o perfil também
   * saiu do formulário.
   */
  const servidoresDasEntidades = (usuarios.data ?? []).filter(
    (u) => u.perfilAcesso !== "admin_geral",
  )

  // Nome e matrícula vão ao servidor (ele conhece a matrícula de quem não está
  // na página); entidade e função filtram o que já veio.
  const listaFiltrada = servidoresDasEntidades.filter((u) => {
    const okPref = filtroEntidade === "" || u.entidadeId === filtroEntidade
    const okFuncao = filtroFuncao === "" || u.perfilAcesso === filtroFuncao
    return okPref && okFuncao
  })

  const salvar = (dados: DadosDoCadastro) => {
    criar.mutate(dados, {
      onSuccess: (criado) => {
        // A senha volta uma única vez: guardá-la aqui é o que permite
        // mostrá-la para ser entregue. Fica **fora** do painel de cadastro,
        // que fecha na linha seguinte — a primeira versão a mostrava dentro
        // dele, e o aviso nascia desmontado.
        setCredenciais({
          nome: criado.usuario.nome,
          // O CPF que acabou de ser digitado, e não o da resposta: o servidor
          // devolve mascarado de propósito, e "***.***.***-74" não abre porta
          // nenhuma para quem recebe a credencial.
          chave: dados.cpf,
          senha: criado.senhaProvisoria,
        })
        showToast("Servidor cadastrado.")
        esquecerRascunho(CADASTRO_NOVO)
        setNovo(false)
      },
      onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível cadastrar."),
    })
  }

  // Da própria listagem: ela já traz tudo o que a ficha mostra, e uma leitura a
  // mais só produziria a chance de as duas divergirem na tela.
  const servidorDaFicha: Usuario | undefined =
    fichaAberta === null ? undefined : listaFiltrada.find((u) => u.id === fichaAberta)

  /**
   * O nome da entidade, nunca o identificador dela.
   *
   * <p>O `?? id` de antes fazia a coluna exibir um UUID sempre que a entidade
   * não estava na listagem — o que acontecia justamente com quem tinha ficado
   * órfão de uma entidade desativada. Mostrar o número não ajudava ninguém:
   * ele não é digitado em lugar nenhum do produto.
   */
  const nomeEntidade = (id: string | null) =>
    (id ? entidades.data?.find((e) => e.id === id)?.nome : null) ?? "Sem entidade"

  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <TituloDaPagina
        titulo="Servidores"
        descricao="Cadastre os servidores de cada entidade e defina o perfil de acesso de cada um."
      >
        <Button
          icon={<IconPlus size={14} strokeWidth={2.5} />}
          onClick={() => {
            // A recusa da tentativa anterior não vale para um painel que reabre vazio.
            criar.reset()
            // Fechar pelo mesmo botão é desistir, como o Cancelar.
            if (novo) esquecerRascunho(CADASTRO_NOVO)
            setNovo((v) => !v)
          }}
        >
          Novo Servidor
        </Button>
      </TituloDaPagina>

      {credenciais && (
        <div className="mb-5">
          <CredenciaisIniciais
            nome={credenciais.nome}
            chave={credenciais.chave}
            senha={credenciais.senha}
            titulo="Credenciais de Primeiro Acesso"
            onFechar={() => setCredenciais(null)}
          />
        </div>
      )}

      {/*
        Servidor com processo em andamento não é desativado, e quem sabe disso é
        o servidor: os processos vivem em outro módulo, e esta tela não os
        consulta. O que ela faz é repetir o motivo que veio de lá — "não foi
        possível" deixaria a pessoa sem saber o que fazer a seguir.
      */}
      {remover.isError && (
        <div className="mb-5">
          <InfoBanner tone="warning">
            {remover.error instanceof Error
              ? remover.error.message
              : "Não foi possível desativar o servidor."}
          </InfoBanner>
        </div>
      )}

      {servidorDaFicha && (
        <FichaDoServidor
          servidor={servidorDaFicha}
          entidade={nomeEntidade(servidorDaFicha.entidadeId)}
          onFechar={() => setFichaAberta(null)}
        />
      )}

      {novo && (
        <div className="mb-5">
          <CadastroDeServidor
            chave={CADASTRO_NOVO}
            titulo="Cadastrar Servidor"
            entidade={{ opcoes: entidades.data ?? [] }}
            salvando={criar.isPending}
            recusas={criar.error instanceof ApiError ? criar.error.campos : SEM_RECUSAS}
            onCadastrar={salvar}
            onCancelar={() => {
              criar.reset()
              setNovo(false)
            }}
          />
        </div>
      )}

      {/* Filtros da listagem — entidade, busca por servidor, função */}
      {usuarios.isSuccess && (servidoresDasEntidades.length > 0 || filtroEntidade !== "" || buscaServidor !== "" || filtroFuncao !== "") && (
        <div className="mb-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <Dropdown
            value={filtroEntidade}
            onChange={setFiltroEntidade}
            ariaLabel="Filtrar por entidade"
            options={[
              { value: "", label: "Todas as entidades" },
              ...(entidades.data ?? []).map((e) => ({ value: e.id, label: e.nome })),
            ]}
          />
          <Input
            value={buscaServidor}
            onChange={(e) => setBuscaServidor(e.target.value)}
            placeholder="Buscar por nome ou matrícula..."
            ariaLabel="Buscar por nome ou matrícula"
            className="h-9.5"
          />
          <Dropdown
            value={filtroFuncao}
            onChange={setFiltroFuncao}
            ariaLabel="Filtrar por função"
            options={[
              { value: "", label: "Todas as funções" },
              { value: "coordenador", label: PERFIL_ACESSO_LABEL.coordenador },
              { value: "servidor", label: PERFIL_ACESSO_LABEL.servidor },
            ]}
          />
        </div>
      )}

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        {usuarios.isPending && <SkeletonRows rows={5} />}
        {usuarios.isError && <ErrorState onRetry={() => void usuarios.refetch()} />}
        {usuarios.isSuccess && servidoresDasEntidades.length === 0 && <EmptyState message="Nenhum servidor cadastrado" />}
        {usuarios.isSuccess && servidoresDasEntidades.length > 0 && listaFiltrada.length === 0 && (
          <EmptyState message="Nenhum servidor encontrado para os filtros aplicados" />
        )}
        {usuarios.isSuccess && listaFiltrada.length > 0 && (
          <div className="@container">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-border bg-ice">
                  <Th>Servidor</Th>
                  <Th className={COLUNA_DE_PESSOAS.cargo}>Cargo e Matrícula</Th>
                  <Th className={COLUNA_DE_PESSOAS.entidade}>Entidade</Th>
                  <Th className={COLUNA_DE_PESSOAS.perfil}>Perfil</Th>
                  <Th className={COLUNA_DE_PESSOAS.acesso}>Último Acesso</Th>
                  <Th>
                    <span className="sr-only">Ações</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {listaFiltrada.map((u, i) => (
                  <tr
                    key={u.id}
                    // A linha inteira abre a ficha. O nome continua sendo um
                    // botão de verdade — sem ele, quem navega por teclado não
                    // teria como chegar aqui: `<tr>` não recebe foco.
                    onClick={() => setFichaAberta(fichaAberta === u.id ? null : u.id)}
                    className={`cursor-pointer transition-colors hover:bg-ice ${
                      fichaAberta === u.id ? "bg-ice" : ""
                    } ${i < listaFiltrada.length - 1 ? "border-b border-ice" : ""}`}
                  >
                    <td className="px-4 py-3.25">
                      <button
                        type="button"
                        // Sem `onClick` próprio: o clique — inclusive o que vem
                        // do Enter no teclado — sobe para a linha, que trata.
                        // Um handler aqui alternaria a ficha duas vezes.
                        aria-expanded={fichaAberta === u.id}
                        className="flex cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left"
                      >
                        <FotoDePerfil
                          usuarioId={u.id}
                          iniciais={u.iniciais}
                          tamanho={32}
                          className="shrink-0 text-xs"
                        />
                        <span className="block min-w-0">
                          <span className="block text-base font-semibold break-words text-text-1">{u.nome}</span>
                          <span className="block font-mono text-xs text-text-muted">
                            {u.cpf.includes("*") ? u.cpf : formatCPF(u.cpf)}
                          </span>
                        </span>
                      </button>
                      <DetalhesDaPessoa usuario={u} entidade={nomeEntidade(u.entidadeId)} />
                    </td>
                    <td className={`px-4 py-3.25 text-sm text-text-3 ${COLUNA_DE_PESSOAS.cargo}`}>
                      <CargoEMatricula usuario={u} />
                    </td>
                    <td className={`px-4 py-3.25 text-sm text-text-3 ${COLUNA_DE_PESSOAS.entidade}`}>
                      {nomeEntidade(u.entidadeId)}
                    </td>
                    <td className={`px-4 py-3.25 ${COLUNA_DE_PESSOAS.perfil}`}>
                      <Tag tone={perfilTone(u.perfilAcesso)}>{PERFIL_ACESSO_LABEL[u.perfilAcesso]}</Tag>
                    </td>
                    <td className={`px-4 py-3.25 text-sm text-text-3 ${COLUNA_DE_PESSOAS.acesso}`}>
                      <UltimoAcesso usuario={u} />
                    </td>
                    <td className="px-4 py-3.25">
                      <button
                        type="button"
                        aria-label={`Desativar ${u.nome}`}
                        disabled={remover.isPending}
                        onClick={(evento) => {
                          // Sem isto, desativar também abriria a ficha de quem
                          // acabou de ser desativado.
                          evento.stopPropagation()
                          // O erro não vai para o toast: quando a recusa é de
                          // regra — processo em andamento —, ela precisa ficar
                          // legível enquanto a pessoa decide o que fazer, e não
                          // sumir em três segundos.
                          remover.mutate(u.id, {
                            onSuccess: () => showToast(`${u.nome} desativado.`),
                          })
                        }}
                        // Rótulo escrito e pessoa riscada, não lixeira: desativar
                        // tira o acesso, mas a conta e a trilha dela continuam.
                        // A lixeira fazia o admin hesitar achando que apagava.
                        className="flex h-7 cursor-pointer items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 text-sm font-semibold whitespace-nowrap text-text-3 transition-colors hover:border-tint-danger-border-strong hover:bg-tint-danger-bg hover:text-danger disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <IconUserX size={13} />
                        Desativar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
