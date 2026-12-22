"use client";

import { useState } from "react";

import { Button, Dropdown, FormField, Input, Toggle } from "@/components/ui";
import { IconPlus } from "@/components/ui/icons";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/shared/estados";
import { Lista } from "@/components/shared/lista";
import { CartaoDaEntidade } from "@/components/admin/cartao-da-entidade";
import { chaveDaEntidade, FormularioDaEntidade } from "@/components/admin/formulario-da-entidade";
import { TituloDaPagina } from "@/components/layout/titulo-da-pagina";
import { useToast } from "@/components/shared/providers";
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado";
import {
  useCriarEntidade,
  useEntidades,
  useRemoverEntidade,
  useUsuarios,
} from "@/lib/api/hooks";
import { erroLimiteDeUsuarios } from "@/lib/dominio/entidade";
import {
  esquecerRascunho,
  useAbrirComRascunho,
  useAbrirOQueTemRascunho,
  useRascunhoLocal,
} from "@/lib/navegador/rascunho-local";
import { TIPO_ENTIDADE_LABEL, type Tenant, type TipoEntidade } from "@/lib/types";
import { erroNomeInstitucional } from "@/lib/validacao/campos";

const TIPOS = Object.entries(TIPO_ENTIDADE_LABEL).map(([value, label]) => ({ value, label }));

/** Onde fica na aba a entidade digitada e não cadastrada (§150). */
const ENTIDADE_NOVA = "entidade-nova";
const SEM_ENTIDADE_DIGITADA = { nome: "", limite: "", tipo: "prefeitura" as TipoEntidade, agenciaExecutiva: false };

/**
 * Entidades clientes da plataforma.
 *
 * <p>Entidade, e não prefeitura: quem contrata o GeraDocs também pode ser uma
 * câmara, uma autarquia ou um consórcio, e uma tela que só sabe dizer
 * "prefeitura" obriga metade dos clientes a se reconhecer no nome errado.
 *
 * <p>O cadastro pede **o nome e o tipo**, e nada mais. Secretarias, timbre e PCA
 * são configuração de quem opera a entidade, e quem os conhece é o coordenador
 * dela — pedi-los aqui seria pedir ao administrador da plataforma que
 * adivinhasse.
 *
 * <p>O tipo não é enfeite: sem ele o servidor grava toda entidade como
 * `PREFEITURA`, e a câmara cadastrada aqui viraria prefeitura no banco.
 *
 * <p>O **limite de usuários** é o plano contratado (ADR-060 do back-end): só o
 * administrador da plataforma o define e o altera, e ele vale para todo
 * cadastro naquela entidade — o do coordenador e o daqui.
 */
export default function AdminEntidades() {
  const showToast = useToast();
  const entidades = useEntidades();
  const usuarios = useUsuarios();
  const criar = useCriarEntidade();
  const remover = useRemoverEntidade();

  const [novo, setNovo] = useState(false);
  const [nome, setNome] = useState("");
  // Texto, e não número: é o que a pessoa digita, e a validação explica o que
  // não serve em vez de engolir em silêncio.
  const [limite, setLimite] = useState("");
  const [tipo, setTipo] = useState<TipoEntidade>("prefeitura");
  /*
    A qualificação como agência executiva dobra os limites de dispensa
    (Art. 75, § 2º). Declarada e não deduzida do tipo: nem toda autarquia a tem,
    e presumir que sim liberaria o dobro para quem não tem direito a ele (§78).
  */
  const [agenciaExecutiva, setAgenciaExecutiva] = useState(false);
  const qualificavel = tipo === "autarquia" || tipo === "fundacao";

  // O cadastro e a edição digitados e não salvos voltam abertos depois de atualizar (§150).
  const localDaEntidade = useRascunhoLocal(
    novo ? ENTIDADE_NOVA : null,
    { nome, limite, tipo, agenciaExecutiva },
    SEM_ENTIDADE_DIGITADA,
    (valores) => {
      setNome(valores.nome);
      setLimite(valores.limite);
      setTipo(valores.tipo);
      setAgenciaExecutiva(valores.agenciaExecutiva);
    },
  );
  useAbrirComRascunho(ENTIDADE_NOVA, () => setNovo(true));
  const [editando, setEditando] = useState<string | null>(null);
  useAbrirOQueTemRascunho(
    entidades.data,
    (entidade) => chaveDaEntidade(entidade.id),
    (entidade) => setEditando(entidade.id),
  );
  const fecharCadastro = () => {
    esquecerRascunho(ENTIDADE_NOVA);
    setNovo(false);
  };

  const ordenadas = [...(entidades.data ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const erroDoNome = erroNomeInstitucional(nome, "O nome da entidade");
  // Vazio não acusa erro antes de a pessoa digitar; o botão só não habilita.
  const erroDoLimite = limite === "" ? undefined : erroLimiteDeUsuarios(limite);
  const podeSalvar =
    nome.trim() !== "" && erroDoNome === undefined && limite !== "" && erroDoLimite === undefined;

  const salvar = () => {
    if (!podeSalvar) return;
    criar.mutate(
      { nome, tipo, agenciaExecutiva: qualificavel && agenciaExecutiva, limiteUsuarios: Number(limite) },
      {
        onSuccess: () => {
          showToast("Entidade cadastrada.");
          fecharCadastro();
          setNome("");
          setLimite("");
          setTipo("prefeitura");
          setAgenciaExecutiva(false);
        },
        onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível cadastrar."),
      },
    );
  };

  const desativar = (entidade: Tenant) => {
    remover.mutate(entidade.id, {
      onSuccess: () => showToast(`${entidade.nome} desativada.`),
      onError: (e) => showToast(e instanceof Error ? e.message : "Não foi possível desativar."),
    });
  };

  const servidoresDe = (id: string) => (usuarios.data ?? []).filter((u) => u.entidadeId === id).length;

  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <TituloDaPagina titulo="Entidades" descricao="Prefeituras, câmaras, autarquias e consórcios clientes.">
        <Button
          icon={<IconPlus size={14} strokeWidth={2.5} />}
          // Fechar pelo mesmo botão é desistir, como o Cancelar.
          onClick={() => (novo ? fecharCadastro() : setNovo(true))}
        >
          Nova Entidade
        </Button>
      </TituloDaPagina>

      {novo && (
        <div className="mb-5 rounded-card border border-border bg-surface p-5">
          <h2 className="m-0 mb-4 font-display text-md font-bold text-text-1">Cadastrar Entidade</h2>
          <RascunhoRecuperado
            recuperado={localDaEntidade.recuperado}
            onDescartar={localDaEntidade.descartar}
            className="mb-4"
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_220px_180px]">
            <FormField
              label="Nome da Entidade"
              required
              hint={
                erroDoNome ??
                "O restante o coordenador configura depois."
              }
            >
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Prefeitura de Vila Velha"
                onKeyDown={(e) => {
                  // Formulário curto: Enter cadastra, como em qualquer outro.
                  // Obrigar o mouse aqui seria atrito sem motivo.
                  if (e.key === "Enter" && podeSalvar && !criar.isPending) salvar();
                }}
              />
            </FormField>
            {/* Perguntado, e não assumido: sem este campo o servidor grava toda
                entidade como prefeitura. */}
            <FormField label="Tipo" required>
              <Dropdown
                value={tipo}
                onChange={(v) => setTipo(v as TipoEntidade)}
                ariaLabel="Tipo da entidade"
                options={TIPOS}
              />
            </FormField>
            {/* O plano contratado: quantos usuários a entidade pode ter ativos. */}
            <FormField label="Limite de Usuários" required hint={erroDoLimite ?? "De 1 a 999, conforme o plano."}>
              <Input
                value={limite}
                onChange={(e) => setLimite(e.target.value.replace(/\D/g, "").slice(0, 3))}
                inputMode="numeric"
                placeholder="Ex: 10"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && podeSalvar && !criar.isPending) salvar();
                }}
              />
            </FormField>
          </div>
          {/*
            Só a autarquia e a fundação podem ser qualificadas: o consórcio já
            dobra pelo próprio tipo, que a lei nomeia sem condição, e prefeitura
            não entra no parágrafo de jeito nenhum.
          */}
          {qualificavel && (
            <div className="mt-4">
              <Toggle
                checked={agenciaExecutiva}
                onChange={setAgenciaExecutiva}
                label="Qualificada como agência executiva"
              />
              <p className="m-0 mt-1 text-xs text-text-3">
                Dobra os limites de dispensa por valor (Art. 75, § 2º).
              </p>
            </div>
          )}
          <div className="mt-4 flex gap-2.5">
            <Button variant="secondary" onClick={fecharCadastro}>
              Cancelar
            </Button>
            <p id="motivo-criar-entidade" className="sr-only">
              O nome da entidade é obrigatório e precisa ter letras, sem símbolos como dois-pontos ou sublinhado.
              O limite de usuários é obrigatório, de 1 a 999.
            </p>
            <Button
              disabled={criar.isPending || !podeSalvar}
              ariaDescribedBy="motivo-criar-entidade"
              onClick={salvar}
            >
              {criar.isPending ? "Salvando..." : "Cadastrar"}
            </Button>
          </div>
        </div>
      )}

      {entidades.isSuccess && entidades.data.length > 0 ? (
        <>
          <p className="m-0 mb-3 text-sm text-text-3">
            {ordenadas.length === 1 ? "1 entidade" : `${ordenadas.length} entidades`}
          </p>
          <Lista como="div">
            {ordenadas.map((entidade) =>
              editando === entidade.id ? (
                <div key={entidade.id}>
                  <FormularioDaEntidade entidade={entidade} onFechar={() => setEditando(null)} />
                </div>
              ) : (
                <CartaoDaEntidade
                  key={entidade.id}
                  entidade={entidade}
                  servidores={servidoresDe(entidade.id)}
                  pendente={remover.isPending}
                  onEditar={() => setEditando(entidade.id)}
                  onDesativar={() => desativar(entidade)}
                />
              ),
            )}
          </Lista>
        </>
      ) : (
        <div className="rounded-card border border-border bg-surface">
          {entidades.isPending && <SkeletonRows rows={4} />}
          {entidades.isError && <ErrorState onRetry={() => void entidades.refetch()} />}
          {entidades.isSuccess && <EmptyState message="Nenhuma entidade cadastrada" />}
        </div>
      )}
    </div>
  );
}
