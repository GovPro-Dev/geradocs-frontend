"use client"

import { useId, useState } from "react"

import { InlineSpinner } from "@/components/shared/estados"
import { Lista } from "@/components/shared/lista"
import { Button, Dropdown, FormField } from "@/components/ui"
import { IconSearch } from "@/components/ui/icons"
import type { TipoDoCatalogo } from "@/lib/api/busca-de-precos-client"
import { useProcurarNoCatalogo } from "@/lib/api/hooks"
import { procuravelNoCatalogo, TIPOS_DO_CATALOGO } from "@/lib/dominio/busca-de-precos"
import { fraseDoErro } from "@/lib/dominio/pesquisa-de-precos"

/** Quantas sugestões aparecem antes de "Mostrar Todas". */
const A_VISTA = 5

/**
 * O código CATMAT ou CATSER sugerido pela descrição do item da demanda (§199).
 *
 * <p>Só procura quando o servidor pede, e o que ele escolhe só preenche o campo: gravar continua sendo salvar o item.
 * Material e serviço vêm juntos, cada um com a sua etiqueta, porque a descrição sozinha não diz qual dos dois é. Com o
 * catálogo sem carga ou fora do ar, o código digitado segue valendo.
 */
export function SugestaoDoCodigo({ descricao, onUsar }: { descricao: string; onUsar: (codigo: string) => void }) {
  /** A descrição de quando a pessoa pediu: digitar depois não procura de novo. Vazia com o quadro fechado. */
  const [procurada, setProcurada] = useState("")
  const [tipo, setTipo] = useState<TipoDoCatalogo | "">("")
  const [todas, setTodas] = useState(false)
  const catalogo = useProcurarNoCatalogo(procurada, tipo)
  const oQueFalta = useId()
  const procuravel = procuravelNoCatalogo(descricao)

  const sugerir = () => {
    const texto = descricao.trim()
    setTodas(false)
    // O mesmo texto depois de uma falha é a nova tentativa.
    if (texto === procurada) void catalogo.refetch()
    else setProcurada(texto)
  }

  const semCarga = catalogo.data?.semCarga ?? []
  const nadaCarregado = tipo ? semCarga.includes(tipo) : semCarga.length === TIPOS_DO_CATALOGO.length
  const itens = catalogo.data?.itens ?? []

  return (
    <div className="mt-2.5 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          size="sm"
          variant="secondary"
          icon={<IconSearch size={13} />}
          disabled={!procuravel || catalogo.isFetching}
          ariaDescribedBy={oQueFalta}
          onClick={sugerir}
        >
          Sugerir Código
        </Button>
        <p id={oQueFalta} className={procuravel ? "sr-only" : "m-0 text-xs text-text-muted"}>
          {procuravel ? "Procura no catálogo de compras do governo pela descrição." : "Descreva o item para sugerir o código."}
        </p>
      </div>

      {procurada !== "" && (
        <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-ice p-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <FormField label="Tipo do Código">
              <Dropdown
                value={tipo}
                onChange={(valor) => {
                  setTipo(valor as TipoDoCatalogo | "")
                  setTodas(false)
                }}
                ariaLabel="Tipo do Código"
                options={[{ value: "", label: "Material ou serviço" }, ...TIPOS_DO_CATALOGO]}
              />
            </FormField>
            <Button size="sm" variant="secondary" onClick={() => setProcurada("")}>
              Fechar Sugestões
            </Button>
          </div>

          {catalogo.isFetching ? (
            <InlineSpinner label="Procurando no catálogo..." />
          ) : catalogo.isError ? (
            <p role="status" className="m-0 text-sm text-danger">
              {fraseDoErro("Não foi possível procurar no catálogo. Informe o código no campo acima.", catalogo.error)}
            </p>
          ) : nadaCarregado && itens.length === 0 ? (
            <p role="status" className="m-0 text-sm text-text-muted">
              O catálogo ainda não foi carregado nesta instalação. Informe o código no campo acima.
            </p>
          ) : (
            <>
              {itens.length === 0 ? (
                <p role="status" className="m-0 text-sm text-text-muted">
                  Nenhum código casa com “{procurada}”. Mude a descrição ou informe o código no campo acima.
                </p>
              ) : (
                <Lista dentro rotulo="Sugestões de Código">
                  {(todas ? itens : itens.slice(0, A_VISTA)).map((item) => (
                    <li key={`${item.tipo}:${item.codigo}`} className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="m-0 text-sm text-text-1">
                          <span className="font-mono font-semibold">{item.codigo}</span> · {item.nome}
                        </p>
                        <p className="m-0 mt-0.5 line-clamp-2 text-xs text-text-3">
                          {item.tipo === "SERVICE" ? "Serviço" : "Material"}
                          {item.descricao !== "" && item.descricao !== item.nome && ` · ${item.descricao}`}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setProcurada("")
                          onUsar(item.codigo)
                        }}
                      >
                        Usar o Código {item.codigo}
                      </Button>
                    </li>
                  ))}
                </Lista>
              )}
              {!tipo && semCarga.length === 1 && (
                <p className="m-0 text-sm text-text-muted">
                  O catálogo de {semCarga[0] === "SERVICE" ? "serviços" : "materiais"} ainda não foi carregado.
                </p>
              )}
              {!todas && itens.length > A_VISTA && (
                <div>
                  <Button size="sm" variant="secondary" onClick={() => setTodas(true)}>
                    Mostrar Todas ({itens.length})
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
