"use client"

import { useId, useState, type ReactNode } from "react"

import { Button, ChoiceCard, Dropdown, FormField, InfoBanner, MoneyInput, Textarea } from "@/components/ui"
import { IconChevronDown, IconChevronRight } from "@/components/ui/icons"
import type {
  AnaliseDosCaminhos,
  CaminhoAnalisado,
  EstadoDoCaminho,
  PerguntaDoEnquadramento,
  TipoDaDemanda,
} from "@/lib/api/enquadramento-client"
import { MODALIDADE_LABEL, type Modalidade } from "@/lib/types"

/** O que o servidor respondeu sobre a demanda; vazio é sem resposta. O valor estimado é o da Identificação. */
export interface RespostasDoEnquadramento {
  tipo: TipoDaDemanda | ""
  padraoUsual: "" | "sim" | "nao"
  fornecedorUnico: "" | "sim" | "nao"
  gastoNoExercicio: string
}

export const SEM_RESPOSTAS: RespostasDoEnquadramento = {
  tipo: "",
  padraoUsual: "",
  fornecedorUnico: "",
  gastoNoExercicio: "",
}

const GRUPOS: { titulo: string; estados: EstadoDoCaminho[]; explicacao: string }[] = [
  { titulo: "Caminhos Possíveis", estados: ["APPLICABLE"], explicacao: "Os requisitos da lei estão atendidos." },
  {
    titulo: "Caminhos com Condição",
    estados: ["CONDITIONAL", "MISSING_INFORMATION"],
    explicacao: "Dependem de prova ou de uma resposta que ainda falta.",
  },
  {
    titulo: "Caminhos Inadequados",
    estados: ["NOT_APPLICABLE"],
    explicacao: "Falta um requisito da lei. Escolher um deles pede justificativa.",
  },
]

const SIM_OU_NAO = [
  { value: "", label: "Não sei ainda" },
  { value: "sim", label: "Sim" },
  { value: "nao", label: "Não" },
]

/** O tipo da demanda: sugerido pelo texto, e sempre do servidor. */
export function TipoDaDemandaSugerido({
  analise,
  valor,
  onChange,
}: {
  analise: AnaliseDosCaminhos
  valor: TipoDaDemanda | ""
  onChange: (tipo: TipoDaDemanda | "") => void
}) {
  return (
    <FormField
      label="Tipo da Demanda"
      hint={
        analise.tipoSugerido
          ? "Sugerido pelo que você escreveu. Confira e troque se não for este."
          : analise.tipo
            ? undefined
            : "O texto não deixa claro. Escolha para ver os caminhos."
      }
    >
      <Dropdown
        value={valor || (analise.tipo ?? "")}
        onChange={(escolha) => onChange(escolha as TipoDaDemanda | "")}
        ariaLabel="Tipo da demanda"
        options={analise.tipos.map((tipo) => ({ value: tipo.valor, label: tipo.rotulo }))}
      />
    </FormField>
  )
}

/** Os tipos que respondem pela maioria dos pedidos; os outros ficam em Ver Outros Tipos. */
const TIPOS_COMUNS: TipoDaDemanda[] = ["PURCHASE", "SERVICE", "WORKS", "ENGINEERING_SERVICE", "RENTAL", "REAL_ESTATE"]

/** A lista curta de tipos, para quando nem as regras nem a IA reconhecem o pedido (decisão 214). */
export function EscolhaDoTipo({
  tipos,
  onEscolher,
}: {
  tipos: AnaliseDosCaminhos["tipos"]
  onEscolher: (tipo: TipoDaDemanda) => void
}) {
  const [todos, setTodos] = useState(false)
  const visiveis = todos ? tipos : tipos.filter((tipo) => TIPOS_COMUNS.includes(tipo.valor))
  return (
    <section aria-label="Escolha o Tipo da Demanda">
      <h3 className="m-0 mb-2.5 text-base font-semibold text-text-2">Qual destes é o seu caso?</h3>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {visiveis.map((tipo) => (
          <ChoiceCard
            key={tipo.valor}
            size="small"
            title={tipo.rotulo}
            selected={false}
            onClick={() => onEscolher(tipo.valor)}
          />
        ))}
      </div>
      {visiveis.length < tipos.length && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setTodos(true)}>
          Ver Outros Tipos
        </Button>
      )}
    </section>
  )
}

/** O tipo que a IA propôs: só vale depois que o servidor confirma. */
export function ConfirmarTipo({
  rotulo,
  onConfirmar,
  onRecusar,
}: {
  rotulo: string
  onConfirmar: () => void
  onRecusar: () => void
}) {
  return (
    <section
      aria-label="Confirme o Tipo da Demanda"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <p role="status" className="m-0 text-md text-text-1">
        A IA entendeu que o pedido é: <strong>{rotulo}</strong>. Está certo?
      </p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={onConfirmar}>Sim, É Isso</Button>
        <Button variant="secondary" onClick={onRecusar}>
          Não, Escolher Outro
        </Button>
      </div>
    </section>
  )
}

/**
 * O resultado da análise da necessidade (decisões 206 e 214; ADR-197 do back-end): o caminho indicado com o motivo e um
 * botão. As perguntas, os outros caminhos e os artigos ficam em Ver Outros Caminhos, que abre sozinho quando nenhum é
 * indicado ou quando o servidor já escolheu outro.
 */
export function CaminhosDaContratacao({
  analise,
  respostas,
  onResponder,
  valorEstimado,
  onValorEstimado,
  selecionada,
  onEscolher,
  onSeguir,
  iconeDe,
}: {
  analise: AnaliseDosCaminhos
  respostas: RespostasDoEnquadramento
  onResponder: (respostas: RespostasDoEnquadramento) => void
  valorEstimado: string
  onValorEstimado: (valor: string) => void
  selecionada?: Modalidade
  onEscolher: (modalidade: Modalidade) => void
  /** Escolhe o caminho indicado e vai para o passo seguinte. */
  onSeguir: (modalidade: Modalidade) => void
  iconeDe: (modalidade: Modalidade) => ReactNode
}) {
  const [trocando, setTrocando] = useState(false)
  const [abertura, setAbertura] = useState<boolean>()
  const outrosId = useId()
  const responder = (mudanca: Partial<RespostasDoEnquadramento>) => onResponder({ ...respostas, ...mudanca })
  const recomendado = analise.caminhos.find((caminho) => caminho.modalidade === analise.recomendado)
  const aberto = abertura ?? (!recomendado || (selecionada !== undefined && selecionada !== recomendado.modalidade))
  const tipo = analise.tipos.find((item) => item.valor === analise.tipo)

  return (
    <div className="flex flex-col gap-5">
      {trocando ? (
        <TipoDaDemandaSugerido analise={analise} valor={respostas.tipo} onChange={(novo) => responder({ tipo: novo })} />
      ) : (
        <p className="m-0 text-md text-text-2">
          Tipo da demanda: <strong>{tipo?.rotulo}</strong>{" "}
          <button
            type="button"
            aria-label="Trocar o tipo da demanda"
            onClick={() => setTrocando(true)}
            className="cursor-pointer border-none bg-transparent p-0 font-semibold text-royal"
          >
            Trocar
          </button>
        </p>
      )}

      {recomendado ? (
        <section
          aria-label="Caminho Indicado"
          className="flex flex-col items-start gap-3 rounded-card border-2 border-royal bg-surface p-5"
        >
          <div>
            <p className="m-0 text-sm font-semibold text-text-3">Caminho Indicado</p>
            <h3 className="m-0 mt-0.5 font-display text-xl font-bold text-text-1">
              {MODALIDADE_LABEL[recomendado.modalidade]}
            </h3>
            <p className="m-0 mt-1 text-md text-text-2">{recomendado.motivo}</p>
          </div>
          {recomendado.estado === "CONDITIONAL" && <Condicoes caminho={recomendado} />}
          <Button size="lg" onClick={() => onSeguir(recomendado.modalidade)}>
            Seguir por Este Caminho →
          </Button>
        </section>
      ) : (
        <InfoBanner>Nenhum caminho pode ser indicado ainda. Veja as condições de cada um.</InfoBanner>
      )}

      <div>
        <button
          type="button"
          aria-expanded={aberto}
          aria-controls={outrosId}
          onClick={() => setAbertura(!aberto)}
          className="flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-base font-semibold text-royal"
        >
          {aberto ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
          {aberto ? "Ocultar Outros Caminhos" : "Ver Outros Caminhos"}
        </button>
        {!aberto && (
          <p className="m-0 mt-1 text-sm text-text-3">
            Dispensa, inexigibilidade e as outras modalidades, com os artigos da lei. A decisão é sua.
          </p>
        )}
      </div>

      {aberto && (
        <div id={outrosId} className="flex flex-col gap-6">
          <PerguntasDaAnalise
            analise={analise}
            respostas={respostas}
            responder={responder}
            valorEstimado={valorEstimado}
            onValorEstimado={onValorEstimado}
          />
          {GRUPOS.map((grupo) => {
            const caminhos = analise.caminhos.filter((caminho) => grupo.estados.includes(caminho.estado))
            return (
              caminhos.length > 0 && (
                <section key={grupo.titulo} aria-label={grupo.titulo} className="flex flex-col gap-2.5">
                  <div>
                    <h3 className="m-0 text-base font-semibold text-text-2">{grupo.titulo}</h3>
                    <p className="m-0 mt-0.5 text-sm text-text-3">{grupo.explicacao}</p>
                  </div>
                  {caminhos.map((caminho) => (
                    <Caminho
                      key={caminho.modalidade}
                      caminho={caminho}
                      icone={iconeDe(caminho.modalidade)}
                      selecionado={selecionada === caminho.modalidade}
                      onEscolher={() => onEscolher(caminho.modalidade)}
                    />
                  ))}
                </section>
              )
            )
          })}

          {analise.conferencias.length > 0 && (
            <section aria-label="Confira em Qualquer Caminho">
              <h3 className="m-0 text-base font-semibold text-text-2">Confira em Qualquer Caminho</h3>
              <ul className="m-0 mt-1.5 flex list-disc flex-col gap-1 pl-5 text-sm text-text-2">
                {analise.conferencias.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  )
}

/** As perguntas que mudam o resultado. A respondida continua na tela, para poder mudar a resposta. */
function PerguntasDaAnalise({
  analise,
  respostas,
  responder,
  valorEstimado,
  onValorEstimado,
}: {
  analise: AnaliseDosCaminhos
  respostas: RespostasDoEnquadramento
  responder: (mudanca: Partial<RespostasDoEnquadramento>) => void
  valorEstimado: string
  onValorEstimado: (valor: string) => void
}) {
  const pergunta = (codigo: PerguntaDoEnquadramento) => analise.perguntas.some((item) => item.codigo === codigo)
  const unico = respostas.fornecedorUnico || (analise.fornecedorUnico ? "sim" : "")
  const padrao = pergunta("USUAL_STANDARD") || respostas.padraoUsual !== ""
  const fornecedor = pergunta("SOLE_SUPPLIER") || unico !== ""
  const valores = pergunta("ESTIMATED_VALUE") || pergunta("YEAR_SPEND") || respostas.gastoNoExercicio !== ""
  if (!padrao && !fornecedor && !valores) return null
  return (
    <section
      aria-label="Perguntas da Análise"
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4"
    >
      <p className="m-0 text-sm text-text-3">Responda o que souber: a lista de caminhos se ajusta.</p>
      {padrao && (
        <FormField label="O mercado especifica isto de forma usual, com qualidade que dá para medir?">
          <Dropdown
            value={respostas.padraoUsual}
            onChange={(escolha) => responder({ padraoUsual: escolha as RespostasDoEnquadramento["padraoUsual"] })}
            ariaLabel="Especificação usual de mercado"
            options={SIM_OU_NAO}
          />
        </FormField>
      )}
      {fornecedor && (
        <FormField label="Só existe um fornecedor capaz de atender?">
          <Dropdown
            value={unico}
            onChange={(escolha) =>
              responder({ fornecedorUnico: escolha as RespostasDoEnquadramento["fornecedorUnico"] })
            }
            ariaLabel="Fornecedor único"
            // Dito no texto, só um "não" desfaz.
            options={analise.fornecedorUnico && !respostas.fornecedorUnico ? SIM_OU_NAO.slice(1) : SIM_OU_NAO}
          />
        </FormField>
      )}
      {valores && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Valor Estimado" hint="Só conta para a dispensa por valor.">
            <MoneyInput value={valorEstimado} onChange={onValorEstimado} />
          </FormField>
          <FormField
            label="Já Gasto no Exercício"
            hint="Da unidade gestora, com objetos do mesmo ramo (Art. 75, § 1º). Sem gasto, escreva 0."
          >
            <MoneyInput
              value={respostas.gastoNoExercicio}
              onChange={(gastoNoExercicio) => responder({ gastoNoExercicio })}
            />
          </FormField>
        </div>
      )}
    </section>
  )
}

function Condicoes({ caminho }: { caminho: CaminhoAnalisado }) {
  return (
    <ul
      aria-label={`Condições: ${MODALIDADE_LABEL[caminho.modalidade]}`}
      className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-sm text-text-3"
    >
      {caminho.condicoes.map((condicao) => (
        <li key={condicao}>{condicao}</li>
      ))}
    </ul>
  )
}

function Caminho({
  caminho,
  icone,
  selecionado,
  onEscolher,
}: {
  caminho: CaminhoAnalisado
  icone: ReactNode
  selecionado: boolean
  onEscolher: () => void
}) {
  return (
    <div>
      <ChoiceCard
        selected={selecionado}
        onClick={onEscolher}
        icon={icone}
        title={MODALIDADE_LABEL[caminho.modalidade]}
        desc={`${caminho.motivo} ${caminho.fundamento}.`}
      />
      {caminho.condicoes.length > 0 && (
        <div className="mt-1.5 pl-4">
          <Condicoes caminho={caminho} />
        </div>
      )}
    </div>
  )
}

/** O caminho escolhido que a análise deu como inadequado: corrigir o tipo, trocar de caminho ou justificar. */
export function CaminhoInadequado({
  id,
  caminho,
  analise,
  tipo,
  onTipo,
  justificativa,
  onJustificativa,
}: {
  /** O id do motivo, para o botão desabilitado apontar. */
  id: string
  caminho: CaminhoAnalisado
  analise: AnaliseDosCaminhos
  tipo: TipoDaDemanda | ""
  /** Ausente quando o tipo já está na tela, nas perguntas da análise. */
  onTipo?: (tipo: TipoDaDemanda | "") => void
  justificativa: string
  onJustificativa: (texto: string) => void
}) {
  return (
    <section
      aria-label="Caminho Inadequado"
      className="flex w-full flex-col gap-4 rounded-card border border-border bg-surface p-4"
    >
      <InfoBanner tone="warning">
        <span id={id}>
          <strong>{MODALIDADE_LABEL[caminho.modalidade]} não atende a um requisito da lei.</strong> {caminho.motivo}{" "}
          {caminho.fundamento}. Troque o caminho, corrija o tipo da demanda ou justifique para seguir.
        </span>
      </InfoBanner>
      {onTipo && <TipoDaDemandaSugerido analise={analise} valor={tipo} onChange={onTipo} />}
      <FormField label="Justificativa para Seguir por Este Caminho" hint="Fica registrada na trilha do processo.">
        <Textarea
          value={justificativa}
          onChange={(evento) => onJustificativa(evento.target.value.slice(0, 1000))}
          rows={2}
        />
      </FormField>
    </section>
  )
}
