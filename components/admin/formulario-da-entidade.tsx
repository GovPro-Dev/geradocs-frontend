"use client"

import { type FormEvent, useId, useState } from "react"

import { Button, FormField, Input, MoneyInput, ValidationMsg } from "@/components/ui"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import {
  useAtualizarEntidade,
  useDefinirEspacoExterno,
  useDefinirTetoDeIa,
  useEspacoExterno,
  useTetoDeIa,
} from "@/lib/api/hooks"
import { problemaNoTetoExterno } from "@/lib/dominio"
import { erroLimiteDeUsuarios } from "@/lib/dominio/entidade"
import { formatNumeroBR, parseValorBR } from "@/lib/format"
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import type { Tenant } from "@/lib/types"
import { erroNomeInstitucional } from "@/lib/validacao/campos"

/** Onde a edição digitada e não salva fica na aba (§150). */
export const chaveDaEntidade = (entidadeId: string) => `entidade:${entidadeId}`

interface Ficha {
  nome: string
  limite: string
  /** Em reais, com a máscara do campo; vazio é "sem teto definido". */
  teto: string
  /** Em megabytes. */
  espaco: string
}

/**
 * A edição da entidade, no lugar da linha dela: o nome, os usuários do plano, o
 * teto de IA e o espaço dos documentos de fora, com um salvar só (§163).
 */
export function FormularioDaEntidade({ entidade, onFechar }: { entidade: Tenant; onFechar: () => void }) {
  const teto = useTetoDeIa(entidade.id)
  const espaco = useEspacoExterno(entidade.id)
  if (teto.isPending || espaco.isPending) return <p className="m-0 text-sm text-text-3">Carregando...</p>
  return (
    <Campos
      entidade={entidade}
      onFechar={onFechar}
      salvo={{
        nome: entidade.nome,
        limite: String(entidade.limiteUsuarios ?? ""),
        teto: teto.data?.teto === undefined ? "" : formatNumeroBR(teto.data.teto),
        espaco: espaco.data ? String(Math.floor(espaco.data.teto / (1024 * 1024))) : "",
      }}
      semTeto={teto.isError}
      semEspaco={espaco.isError}
    />
  )
}

function Campos({
  entidade,
  salvo,
  semTeto,
  semEspaco,
  onFechar,
}: {
  entidade: Tenant
  salvo: Ficha
  /** A leitura falhou: sem saber o valor atual, o campo não aparece. */
  semTeto: boolean
  semEspaco: boolean
  onFechar: () => void
}) {
  const id = useId()
  const showToast = useToast()
  const [ficha, setFicha] = useState(salvo)
  const atualizar = useAtualizarEntidade()
  const definirTeto = useDefinirTetoDeIa()
  const definirEspaco = useDefinirEspacoExterno()
  const local = useRascunhoLocal(chaveDaEntidade(entidade.id), ficha, salvo, setFicha)
  const mudar = (parte: Partial<Ficha>) => setFicha((atual) => ({ ...atual, ...parte }))

  // Só o que mudou é conferido e enviado: um nome antigo fora da regra não impede mudar o limite.
  const mudou = (campo: keyof Ficha) => ficha[campo].trim() !== salvo[campo]
  const erros = {
    nome: mudou("nome")
      ? ficha.nome.trim() === ""
        ? "Informe o nome da entidade."
        : erroNomeInstitucional(ficha.nome, "O nome da entidade")
      : undefined,
    limite: mudou("limite") ? erroLimiteDeUsuarios(ficha.limite) : undefined,
    teto: mudou("teto") && ficha.teto.trim() === "" ? "Informe o teto. Zero desliga a IA." : undefined,
    espaco: mudou("espaco") ? (problemaNoTetoExterno(ficha.espaco) ?? undefined) : undefined,
  }
  const comErro = Object.values(erros).some((erro) => erro !== undefined)
  const salvando = atualizar.isPending || definirTeto.isPending || definirEspaco.isPending

  const fechar = () => {
    local.concluir()
    onFechar()
  }

  const salvar = async (evento: FormEvent) => {
    evento.preventDefault()
    if (comErro || salvando) return
    const alterada = (Object.keys(salvo) as (keyof Ficha)[]).some(mudou)
    try {
      // São três gravações no servidor. A que falha deixa a ficha aberta, e o que já entrou não vai de novo.
      if (mudou("nome") || mudou("limite")) {
        await atualizar.mutateAsync({
          id: entidade.id,
          ...(mudou("nome") ? { nome: ficha.nome.trim() } : {}),
          ...(mudou("limite") ? { limiteUsuarios: Number(ficha.limite) } : {}),
        })
      }
      if (mudou("teto")) await definirTeto.mutateAsync({ entidadeId: entidade.id, teto: parseValorBR(ficha.teto) })
      if (mudou("espaco")) {
        await definirEspaco.mutateAsync({ entidadeId: entidade.id, megabytes: Number(ficha.espaco.trim()) })
      }
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível salvar a entidade.")
      return
    }
    if (alterada) showToast(`${ficha.nome.trim()} atualizada.`)
    fechar()
  }

  const recado = (campo: keyof Ficha) =>
    erros[campo] !== undefined && <ValidationMsg type="error" msg={erros[campo]} />

  return (
    <form
      onSubmit={(evento) => void salvar(evento)}
      onKeyDown={(evento) => {
        // Esc desiste de onde estiver o foco, sem precisar caçar o botão.
        if (evento.key === "Escape" && !salvando) fechar()
      }}
      aria-label={`Editar ${entidade.nome}`}
      noValidate
    >
      <h2 className="m-0 mb-4 font-display text-md font-bold text-text-1">Editar Entidade</h2>
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} className="mb-4" />
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <FormField label="Nome da Entidade" required>
            <Input value={ficha.nome} onChange={(e) => mudar({ nome: e.target.value })} autoFocus />
          </FormField>
          {recado("nome")}
        </div>
        <div>
          <FormField label="Limite de Usuários" required hint="De 1 a 999, conforme o plano.">
            <Input
              value={ficha.limite}
              onChange={(e) => mudar({ limite: e.target.value.replace(/\D/g, "").slice(0, 3) })}
              inputMode="numeric"
            />
          </FormField>
          {recado("limite")}
        </div>
        <div>
          <FormField label="Teto Mensal de IA" hint={semTeto ? undefined : "Por mês. Zero desliga a IA."}>
            {semTeto ? (
              <p className="m-0 py-2 text-sm text-text-3">Indisponível agora.</p>
            ) : (
              <MoneyInput value={ficha.teto} onChange={(teto) => mudar({ teto })} />
            )}
          </FormField>
          {recado("teto")}
        </div>
        <div>
          <FormField
            label="Documentos de Fora, em MB"
            hint={semEspaco ? undefined : "De 0 a 4.096. Zero desliga o envio."}
          >
            {semEspaco ? (
              <p className="m-0 py-2 text-sm text-text-3">Indisponível agora.</p>
            ) : (
              <Input value={ficha.espaco} onChange={(e) => mudar({ espaco: e.target.value })} inputMode="numeric" />
            )}
          </FormField>
          {recado("espaco")}
        </div>
      </div>
      <p id={`${id}-motivo`} className="sr-only">
        {comErro ? "Corrija os campos indicados." : "As alterações estão sendo salvas."}
      </p>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <Button
          variant="secondary"
          disabled={salvando}
          ariaDescribedBy={salvando ? `${id}-motivo` : undefined}
          onClick={fechar}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={comErro || salvando} ariaDescribedBy={comErro || salvando ? `${id}-motivo` : undefined}>
          {salvando ? "Salvando..." : "Salvar"}
        </Button>
      </div>
    </form>
  )
}
