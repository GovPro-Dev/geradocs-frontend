"use client"

import { useId, useState } from "react"

import { Button, Dropdown, FormField, Input, MoneyInput, QuantityInput } from "@/components/ui"
import { IconCheck, IconPencil, IconPlus, IconTrash, IconX } from "@/components/ui/icons"
import { SugestaoDoCodigo } from "@/components/processos/sugestao-do-codigo"
import { CampoDeUnidade } from "@/components/shared/campo-de-unidade"
import { Th } from "@/components/shared/tabela"
import { useToast } from "@/components/shared/providers"
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { BuscaNaLista, useListaCurta, VerTodos } from "@/components/shared/lista-curta"
import { useSomenteLeitura } from "@/components/shared/somente-leitura"
import { useAtualizarItensDoDfd, useDfdsDoProcesso } from "@/lib/api/hooks"
import type { DfdAnexado, ItemDoDfd } from "@/lib/api/procurement-client"
import { rotuloDaUnidade } from "@/lib/dominio/unidades"
import { focoNaRolagem } from "@/lib/navegador/foco-na-rolagem"
import {
  esquecerRascunho,
  useAbrirComRascunho,
  useAbrirOQueTemRascunho,
  useRascunhoLocal,
} from "@/lib/navegador/rascunho-local"

/** Um item da demanda com o DFD a que ele pertence. */
interface ItemVinculado {
  item: ItemDoDfd
  dfd: DfdAnexado
  /** Posição dentro do DFD — é o que identifica o item na hora de trocá-lo. */
  indice: number
}

/** Onde fica na aba o item digitado e não salvo (§150): o novo, por processo, ou o editado, pela posição no DFD. */
const chaveDoItem = (processoId: string, alvo: ItemVinculado | null) =>
  alvo ? `item:${alvo.dfd.id}:${alvo.indice}` : `item-novo:${processoId}`

/**
 * Os itens da demanda, com o DFD de cada um.
 *
 * <p><b>Cadastrar item é uma operação à parte de registrar o DFD.</b> O item
 * chega depois — às vezes muito depois —, e o que ele precisa declarar é a
 * quantidade e <b>a qual DFD ela pertence</b>: é o documento assinado por aquela
 * secretaria que responde por aquele número (ADR-036).
 *
 * <p>Itens não saem do PDF: ler item de documento assinado é OCR, e a plataforma
 * não adivinha quantidade em papel que vira edital. Eles são informados aqui, e é
 * daqui que saem a consolidação, o painel de quantidades do ETP e a Cotação.
 *
 * <p>A gravação passa pela lista inteira do DFD alvo (`PUT .../items`): a tela
 * monta a lista nova a partir da que está lá e a envia completa, o que mantém
 * a troca atômica por DFD.
 */
export function ItensDaDemanda({ processoId }: { processoId: string }) {
  const dfds = useDfdsDoProcesso(processoId)
  const trocarItens = useAtualizarItensDoDfd(processoId)
  const showToast = useToast()
  const somenteLeitura = useSomenteLeitura()

  const [formularioAberto, setFormularioAberto] = useState(false)
  const [editando, setEditando] = useState<ItemVinculado | null>(null)
  const [removendo, setRemovendo] = useState<string | null>(null)

  const vinculados: ItemVinculado[] = (dfds.data ?? []).flatMap((dfd) =>
    dfd.itens.map((item, indice) => ({ item, dfd, indice })),
  )
  // O item que estava sendo digitado volta aberto depois de atualizar (§150).
  const abrirItem = (alvo: ItemVinculado | null) => {
    setEditando(alvo)
    setFormularioAberto(true)
  }
  useAbrirComRascunho(!somenteLeitura && dfds.data && dfds.data.length > 0 ? chaveDoItem(processoId, null) : null, () =>
    abrirItem(null),
  )
  useAbrirOQueTemRascunho(dfds.data && !somenteLeitura ? vinculados : null, (alvo) => chaveDoItem(processoId, alvo), abrirItem)

  const lista = useListaCurta(
    vinculados,
    ({ item, dfd }) => `${item.descricao} ${item.codigoCatalogo ?? ""} ${dfd.nomeDoArquivo} ${dfd.secretaria}`,
  )

  if (dfds.isPending || dfds.isError) return null

  const registrados = dfds.data

  const aviso = (erro: unknown) =>
    showToast(erro instanceof Error ? erro.message : "Não foi possível salvar o item.")

  /** Grava a lista nova de um DFD, e a do anterior quando o vínculo mudou. */
  const gravar = (
    destino: DfdAnexado,
    itensDoDestino: ItemDoDfd[],
    origem: DfdAnexado | null,
    itensDaOrigem: ItemDoDfd[],
    mensagem: string,
  ) => {
    // O formulário fecha ao salvar; a cópia da aba só sai quando o servidor aceitar,
    // e se ele recusar o item volta ao reabrir o formulário.
    const chave = chaveDoItem(processoId, editando)
    const pronto = () => {
      esquecerRascunho(chave)
      showToast(mensagem)
    }
    trocarItens.mutate(
      { dfdId: destino.id, itens: itensDoDestino, dataPrevista: destino.dataPrevista },
      {
        onSuccess: () => {
          if (origem && origem.id !== destino.id) {
            // Mudar o vínculo é tirar de um DFD e pôr no outro: sem a segunda
            // gravação o item ficaria contado duas vezes na consolidação.
            trocarItens.mutate(
              { dfdId: origem.id, itens: itensDaOrigem, dataPrevista: origem.dataPrevista },
              { onSuccess: pronto, onError: aviso },
            )
            return
          }
          pronto()
        },
        onError: aviso,
      },
    )
  }

  const salvar = (dados: ItemDoDfd, destino: DfdAnexado) => {
    const anterior = editando
    if (anterior && anterior.dfd.id === destino.id) {
      gravar(
        destino,
        destino.itens.map((item, i) => (i === anterior.indice ? dados : item)),
        null,
        [],
        `${dados.descricao} atualizado.`,
      )
    } else if (anterior) {
      gravar(
        destino,
        [...destino.itens, dados],
        anterior.dfd,
        anterior.dfd.itens.filter((_, i) => i !== anterior.indice),
        `${dados.descricao} passou para ${destino.nomeDoArquivo}.`,
      )
    } else {
      gravar(
        destino,
        [...destino.itens, dados],
        null,
        [],
        `${dados.descricao} vinculado a ${destino.nomeDoArquivo}.`,
      )
    }
    setFormularioAberto(false)
    setEditando(null)
  }

  const remover = (alvo: ItemVinculado) =>
    trocarItens.mutate(
      {
        dfdId: alvo.dfd.id,
        itens: alvo.dfd.itens.filter((_, i) => i !== alvo.indice),
        dataPrevista: alvo.dfd.dataPrevista,
      },
      {
        onSuccess: () => {
          showToast(`${alvo.item.descricao} removido de ${alvo.dfd.nomeDoArquivo}.`)
          setRemovendo(null)
        },
        onError: aviso,
      },
    )

  return (
    /* Sem moldura própria: é uma seção do cartão da demanda, não outro cartão. */
    <div className="border-t border-border-soft pt-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="m-0 font-display text-base font-bold text-text-1">
            Itens da demanda ({vinculados.length})
          </h3>
        </div>
        {!somenteLeitura && registrados.length > 0 && !formularioAberto && (
          <Button
            size="sm"
            variant="secondary"
            icon={<IconPlus size={13} strokeWidth={2.5} />}
            onClick={() => {
              setEditando(null)
              setFormularioAberto(true)
            }}
          >
            Adicionar item
          </Button>
        )}
      </div>

      {registrados.length === 0 ? (
        /*
          Sem DFD não há a que vincular: um item solto não teria como dizer qual
          secretaria o pediu, que é a pergunta que a consolidação responde.
        */
        <p className="m-0 rounded-lg border border-dashed border-border bg-surface px-3.5 py-3 text-sm text-text-muted">
          {somenteLeitura ? "Nenhum item cadastrado." : "Registre um DFD para cadastrar itens."}
        </p>
      ) : (
        <>
          {formularioAberto && !somenteLeitura && (
            <FormularioDoItem
              key={editando ? `${editando.dfd.id}-${editando.indice}` : "novo"}
              chave={chaveDoItem(processoId, editando)}
              dfds={registrados}
              inicial={editando}
              salvando={trocarItens.isPending}
              onSalvar={salvar}
              onCancelar={() => {
                setFormularioAberto(false)
                setEditando(null)
              }}
            />
          )}

          {vinculados.length === 0 ? (
            <p className="m-0 rounded-lg border border-dashed border-border bg-surface px-3.5 py-3 text-sm text-text-muted">
              {somenteLeitura ? "Nenhum item cadastrado." : "Nenhum item cadastrado ainda."}
            </p>
          ) : (
            <>
            <BuscaNaLista lista={lista} rotulo="Buscar item da demanda" />
            <div ref={focoNaRolagem} className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <Th>Item</Th>
                    <Th>Unidade</Th>
                    <Th>Quantidade</Th>
                    <Th>Valor unitário</Th>
                    <Th>DFD de origem</Th>
                    {!somenteLeitura && <Th> </Th>}
                  </tr>
                </thead>
                <tbody>
                  {lista.visiveis.map((vinculado) => {
                    const chave = `${vinculado.dfd.id}-${vinculado.indice}`
                    return (
                      <tr key={chave} className="border-b border-border-soft last:border-b-0">
                        <td className="px-2.5 py-2 font-medium text-text-1">
                          {vinculado.item.descricao}
                          {vinculado.item.codigoCatalogo && (
                            <span className="block font-mono text-2xs font-normal text-text-muted">
                              Código do catálogo {vinculado.item.codigoCatalogo}
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2 text-xs text-text-3">
                          {/* Unidade fora da lista aparece como foi gravada. */}
                          {rotuloDaUnidade(vinculado.item.unidade)}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-xs text-text-1">
                          {vinculado.item.quantidade}
                        </td>
                        <td className="px-2.5 py-2 font-mono text-xs text-text-3">
                          {/* "Não estimado" e não "R$ 0,00": não estimado é diferente de zero. */}
                          {vinculado.item.valorUnitario
                            ? `R$ ${vinculado.item.valorUnitario}`
                            : "Não estimado"}
                        </td>
                        <td className="px-2.5 py-2 text-xs text-text-3">
                          <span className="block font-mono text-text-1">
                            {vinculado.dfd.nomeDoArquivo}
                          </span>
                          {vinculado.dfd.secretaria}
                        </td>
                        {!somenteLeitura && (
                          <td className="px-2.5 py-2">
                            {removendo === chave ? (
                              <span className="flex flex-wrap items-center justify-end gap-2">
                                <span className="text-xs text-text-3">Remover?</span>
                                <Button
                                  size="sm"
                                  variant="danger-soft"
                                  icon={<IconCheck size={13} strokeWidth={2.5} />}
                                  disabled={trocarItens.isPending}
                                  onClick={() => remover(vinculado)}
                                >
                                  Confirmar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon={<IconX size={13} />}
                                  onClick={() => setRemovendo(null)}
                                >
                                  Cancelar
                                </Button>
                              </span>
                            ) : (
                              <span className="flex items-center justify-end gap-2">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon={<IconPencil size={13} />}
                                  onClick={() => {
                                    setEditando(vinculado)
                                    setFormularioAberto(true)
                                  }}
                                >
                                  Editar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon={<IconTrash size={13} />}
                                  onClick={() => setRemovendo(chave)}
                                >
                                  Remover
                                </Button>
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <VerTodos lista={lista} />
            </>
          )}
        </>
      )}
    </div>
  )
}

/** O item e o DFD a que ele pertence — os mesmos campos para incluir e editar. */
function FormularioDoItem({
  chave,
  dfds,
  inicial,
  salvando,
  onSalvar,
  onCancelar,
}: {
  chave: string
  dfds: DfdAnexado[]
  /** O item que está sendo editado; ausente inclui um novo. */
  inicial: ItemVinculado | null
  salvando: boolean
  onSalvar: (item: ItemDoDfd, dfd: DfdAnexado) => void
  onCancelar: () => void
}) {
  const [descricao, setDescricao] = useState(inicial?.item.descricao ?? "")
  const [unidade, setUnidade] = useState(inicial?.item.unidade ?? "")
  const [quantidade, setQuantidade] = useState(inicial?.item.quantidade ?? "")
  const [valorUnitario, setValorUnitario] = useState(inicial?.item.valorUnitario ?? "")
  const [codigoCatalogo, setCodigoCatalogo] = useState(inicial?.item.codigoCatalogo ?? "")
  const campoDoCodigo = useId()
  // Com um DFD só não há escolha a fazer, e deixar o campo em branco seria
  // pedir à pessoa que confirmasse o óbvio.
  const [dfdId, setDfdId] = useState(inicial?.dfd.id ?? (dfds.length === 1 ? dfds[0]!.id : ""))
  const [base] = useState(() => ({ descricao, unidade, quantidade, valorUnitario, codigoCatalogo, dfdId }))
  const local = useRascunhoLocal(
    chave,
    { descricao, unidade, quantidade, valorUnitario, codigoCatalogo, dfdId },
    base,
    (valores) => {
      setDescricao(valores.descricao)
      setUnidade(valores.unidade)
      setQuantidade(valores.quantidade)
      setValorUnitario(valores.valorUnitario)
      setCodigoCatalogo(valores.codigoCatalogo)
      setDfdId(valores.dfdId)
    },
  )

  const destino = dfds.find((dfd) => dfd.id === dfdId) ?? null
  const impedimento =
    descricao.trim() === ""
      ? "Informe a descrição do item."
      : unidade.trim() === ""
        ? // Sem unidade não há consolidação possível: somar 10 do que não se sabe
          // se é caixa ou resma produz um número que ninguém pode usar.
          "Informe a unidade de medida."
        : quantidade === ""
          ? "Informe a quantidade."
          : destino === null
            ? "Escolha o DFD em que este item foi pedido."
            : null

  return (
    <div className="mb-3 rounded-lg border border-royal bg-surface p-4">
      <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} className="mb-2.5" />
      <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <FormField label="Descrição do item" required>
          <Input
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex: Papel A4 75 g/m2"
            autoFocus
          />
        </FormField>
        <FormField label="Unidade" required>
          {/*
            A mesma lista do painel de quantidades do ETP: é a unidade do item
            que vai para a seção, e duas listas faziam "UN" e "Unidade"
            aparecerem como divergência entre secretarias.
          */}
          <CampoDeUnidade value={unidade} onChange={setUnidade} ariaLabel="Unidade" />
        </FormField>
        <FormField label="Quantidade" required>
          <QuantityInput value={quantidade} onChange={setQuantidade} />
        </FormField>
        <FormField label="Valor unitário">
          <MoneyInput value={valorUnitario} onChange={setValorUnitario} />
        </FormField>
      </div>

      <div className="mt-2.5 grid grid-cols-1 items-start gap-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <FormField label="DFD em que foi pedido" required>
          <Dropdown
            value={dfdId}
            onChange={setDfdId}
            ariaLabel="DFD em que foi pedido"
            options={[
              { value: "", label: "Selecione o DFD..." },
              ...dfds.map((dfd) => ({
                value: dfd.id,
                label: `${dfd.nomeDoArquivo} · ${dfd.secretaria}`,
              })),
            ]}
          />
        </FormField>
        {/*
          O código do catálogo federal: CATMAT (material) ou CATSER (serviço).
          É a coluna que a minuta da AGU pede na tabela do objeto, e o que o
          Painel de Preços usa para achar o mesmo item. Só dígitos, até nove.
        */}
        <FormField label="Código do Catálogo">
          <Input
            id={campoDoCodigo}
            value={codigoCatalogo}
            onChange={(e) => setCodigoCatalogo(e.target.value.replace(/\D/g, "").slice(0, 9))}
            inputMode="numeric"
            placeholder="Ex: 461777"
          />
        </FormField>
      </div>

      <SugestaoDoCodigo
        descricao={descricao}
        onUsar={(codigo) => {
          setCodigoCatalogo(codigo)
          // O quadro fecha e leva o botão clicado: o foco vai ao campo que ele preencheu.
          document.getElementById(campoDoCodigo)?.focus()
        }}
      />

      {/*
        Os botões vêm primeiro e o motivo ao lado deles: com o texto na frente,
        ele aparecia e sumia empurrando os botões pela linha — e o que estava
        embaixo do ponteiro deixava de estar.
      */}
      <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
        <Button
          size="sm"
          disabled={impedimento !== null || salvando}
          ariaDescribedBy="motivo-item"
          onClick={() =>
            destino &&
            onSalvar(
              {
                descricao: descricao.trim(),
                unidade: unidade.trim(),
                quantidade,
                // Vazio é "não estimado", e não zero: zero é um preço.
                ...(valorUnitario === "" ? {} : { valorUnitario }),
                ...(codigoCatalogo === "" ? {} : { codigoCatalogo }),
              },
              destino,
            )
          }
        >
          {salvando ? "Salvando..." : inicial ? "Salvar item" : "Adicionar item"}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            local.concluir()
            onCancelar()
          }}
        >
          Cancelar
        </Button>
        <p
          id="motivo-item"
          className={impedimento ? "m-0 text-xs text-text-muted" : "sr-only"}
        >
          {impedimento ?? "Tudo certo para salvar."}
        </p>
      </div>
    </div>
  )
}
