"use client"

import type { ReactNode } from "react"

import { ChoiceCard, Dropdown, FormField, InfoBanner, MoneyInput, Textarea } from "@/components/ui"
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

/**
 * O resultado da análise da necessidade (decisão 206; ADR-197 do back-end): a recomendação, as perguntas que faltam e
 * os caminhos em três grupos, cada um com o motivo e o artigo.
 */
export function CaminhosDaContratacao({
  analise,
  respostas,
  onResponder,
  valorEstimado,
  onValorEstimado,
  selecionada,
  onEscolher,
  iconeDe,
}: {
  analise: AnaliseDosCaminhos
  respostas: RespostasDoEnquadramento
  onResponder: (respostas: RespostasDoEnquadramento) => void
  valorEstimado: string
  onValorEstimado: (valor: string) => void
  selecionada?: Modalidade
  onEscolher: (modalidade: Modalidade) => void
  iconeDe: (modalidade: Modalidade) => ReactNode
}) {
  const pergunta = (codigo: PerguntaDoEnquadramento) => analise.perguntas.find((item) => item.codigo === codigo)?.texto
  const responder = (mudanca: Partial<RespostasDoEnquadramento>) => onResponder({ ...respostas, ...mudanca })
  // A pergunta respondida continua na tela, para poder mudar a resposta.
  const unico = respostas.fornecedorUnico || (analise.fornecedorUnico ? "sim" : "")
  const recomendado = analise.caminhos.find((caminho) => caminho.modalidade === analise.recomendado)

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Perguntas da Análise" className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
        <TipoDaDemandaSugerido analise={analise} valor={respostas.tipo} onChange={(tipo) => responder({ tipo })} />
        {(pergunta("USUAL_STANDARD") || respostas.padraoUsual) && (
          <FormField label="O mercado especifica isto de forma usual, com qualidade que dá para medir?">
            <Dropdown
              value={respostas.padraoUsual}
              onChange={(escolha) => responder({ padraoUsual: escolha as RespostasDoEnquadramento["padraoUsual"] })}
              ariaLabel="Especificação usual de mercado"
              options={SIM_OU_NAO}
            />
          </FormField>
        )}
        {(pergunta("SOLE_SUPPLIER") || unico) && (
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
        {(pergunta("ESTIMATED_VALUE") || pergunta("YEAR_SPEND") || respostas.gastoNoExercicio) && (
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

      {analise.caminhos.length > 0 && (
        <InfoBanner tone={recomendado ? "success" : "info"}>
          {recomendado ? (
            <>
              <strong>Recomendado: {MODALIDADE_LABEL[recomendado.modalidade]}.</strong> {recomendado.motivo}{" "}
              {recomendado.fundamento}. A decisão é sua.
            </>
          ) : (
            "Nenhum caminho pode ser recomendado ainda. Veja as condições de cada um."
          )}
        </InfoBanner>
      )}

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
        <ul
          aria-label={`Condições: ${MODALIDADE_LABEL[caminho.modalidade]}`}
          className="m-0 mt-1.5 flex list-disc flex-col gap-0.5 pl-9 text-sm text-text-3"
        >
          {caminho.condicoes.map((condicao) => (
            <li key={condicao}>{condicao}</li>
          ))}
        </ul>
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
