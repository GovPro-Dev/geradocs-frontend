"use client"

import { useState } from "react"

import { Button, ValidationMsg } from "@/components/ui"
import { IconSparkles } from "@/components/ui/icons"
import { IaTrabalhando, TextoRevelado } from "@/components/shared/ia-magica"
import { MenuDeOpcoes } from "@/components/shared/menu-de-opcoes"
import { LinhaDeAtencao } from "@/components/shared/linha-de-atencao"
import { ApiError } from "@/lib/api/auth-client"
import { useEscreverDemanda, useEstadoDaIa, useMelhorarSituacaoProblema, type EstadoDaIa } from "@/lib/api/hooks"
import { ehLimiteDaIa } from "@/lib/api/limite-da-ia"
import type { PerguntaDaDemanda } from "@/lib/api/text-improvement-client"
import { ETAPAS_DA_DEMANDA, ETAPAS_DA_MELHORIA } from "@/lib/dominio/revelacao"

/** O limite do campo no servidor: a sugestão também precisa caber nele. */
const LIMITE = 2000

/** Por que o botão está desligado, escrito antes do clique (guarda-corpo nº 7). */
function motivoDoEstado(estado: EstadoDaIa): string | null {
  switch (estado) {
    case "verificando":
      return "Verificando a IA..."
    case "sem-modelo":
      return "Nenhum modelo de IA configurado nesta instalação."
    case "sem-teto":
      return "A IA não está liberada para esta entidade. Fale com o administrador da plataforma."
    case "disponivel":
      return null
  }
}

/**
 * O que a tela diz quando a IA não entrega a sugestão. A recusa do servidor
 * (`AI_GENERATED_DRAFT_REJECTED`) quer dizer que a IA não conseguiu melhorar o texto
 * sem mudar o que ele diz — e a mensagem do servidor, que fala em "rascunho",
 * não ajuda quem escreveu uma situação-problema.
 */
function mensagemDoErro(erro: Error, pedido: Pedido): string {
  if (erro instanceof ApiError && erro.code === "AI_GENERATED_DRAFT_REJECTED") {
    return pedido === "melhorar"
      ? "Não foi possível melhorar este texto sem mudar o que ele diz. O seu texto foi mantido."
      : "Não foi possível escrever a demanda sem acrescentar o que você não informou. O seu texto foi mantido. Conte um pouco mais e peça de novo."
  }
  return erro.message
}

type Pedido = "melhorar" | "escrever"

interface Sugestao {
  texto: string
  perguntas: PerguntaDaDemanda[]
  /** O que o texto diz diferente do processo. */
  avisos?: string[]
  /** O texto já foi para o campo; ficam as perguntas, para a pessoa responder. */
  usada?: boolean
}

/** Sem espaço de sobra nem diferença de linha: dois textos "iguais" para quem lê. */
const normalizar = (texto: string) => texto.replace(/\s+/g, " ").trim()

/**
 * A IA na situação-problema do DFD (ADR-072 do back-end).
 *
 * <p>A IA só reescreve o que a pessoa escreveu, com a mesma informação. A tela
 * mostra a sugestão ao lado do que há no campo, e quem escreveu decide: usar,
 * ou descartar. Nada é gravado aqui — o texto só entra no DFD quando a pessoa o
 * salva, como sempre.
 *
 * <p>"Escrever a partir da frase" (ADR-198 do back-end) é para quem só tem uma
 * frase: a IA monta o texto e lista o que falta saber, com onde achar. As duas
 * formas ficam num botão só (decisão 216).
 */
export function MelhorarRedacao({
  processoId,
  unidade,
  texto,
  onUsar,
}: {
  processoId: string
  /** A secretaria escolhida no DFD; sem ela, vale a do processo. */
  unidade?: string
  /** O que está escrito no campo agora. */
  texto: string
  /** Põe a sugestão no campo; quem chama continua dono do estado dele. */
  onUsar: (sugestao: string) => void
}) {
  const estado = useEstadoDaIa()
  const melhorar = useMelhorarSituacaoProblema(processoId)
  const escrever = useEscreverDemanda(processoId)
  const [sugestao, setSugestao] = useState<Sugestao | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const motivo = motivoDoEstado(estado)
  const vazio = texto.trim() === ""
  const longo = texto.length > LIMITE
  const idDoMotivo = `motivo-melhorar-${processoId}`
  const bloqueio =
    motivo ?? (vazio ? "Escreva em uma frase o que a unidade precisa. A IA monta o texto a partir dela." : longo ? "O texto passa de 2000 caracteres." : null)

  const ocupada = melhorar.isPending || escrever.isPending

  const pedir = (pedido: Pedido) => {
    // Sem guarda de "já está pedindo": o botão fica desligado enquanto a IA responde.
    setErro(null)
    setSugestao(null)
    // O limite do plano tem aviso próprio, que abre sozinho (§109).
    const onError = (falha: Error) => {
      if (!ehLimiteDaIa(falha)) setErro(mensagemDoErro(falha, pedido))
    }
    if (pedido === "melhorar") {
      melhorar.mutate(texto, { onSuccess: (resposta) => setSugestao({ ...resposta, perguntas: [] }), onError })
    } else {
      escrever.mutate({ frase: texto, unidade }, { onSuccess: setSugestao, onError })
    }
  }

  const igual = sugestao !== null && normalizar(sugestao.texto) === normalizar(texto)

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2.5">
        <MenuDeOpcoes
          rotulo={ocupada ? "Trabalhando..." : "Escrever com IA"}
          icone={<IconSparkles size={13} />}
          disabled={bloqueio !== null || ocupada}
          ariaDescribedBy={idDoMotivo}
          opcoes={[
            {
              chave: "escrever",
              rotulo: "Escrever a Partir da Frase",
              descricao: "A IA monta o texto e lista o que falta saber",
              onEscolher: () => pedir("escrever"),
            },
            {
              chave: "melhorar",
              rotulo: "Melhorar a Redação",
              descricao: "Só melhora a escrita do texto que você já tem",
              onEscolher: () => pedir("melhorar"),
            },
          ]}
        />
        <span id={idDoMotivo} className="text-xs text-text-3">
          {bloqueio ?? "Você decide se usa o que ela escrever."}
        </span>
      </div>

      {melhorar.isPending && <IaTrabalhando etapas={ETAPAS_DA_MELHORIA} anuncio="Melhorando a redação com IA." />}
      {escrever.isPending && <IaTrabalhando etapas={ETAPAS_DA_DEMANDA} anuncio="Escrevendo a demanda com IA." />}

      {erro && <ValidationMsg type="error" msg={erro} />}

      {sugestao !== null && (
        <div
          className="flex animate-ia-surgir flex-col gap-2 rounded-xl border border-border bg-ice px-4 py-3.5"
          role="region"
          aria-label="Sugestão de redação"
        >
          {!sugestao.usada && (
            <span className="text-2xs font-semibold tracking-caps text-text-muted uppercase">Sugestão de redação</span>
          )}
          {sugestao.usada ? null : igual ? (
            <p className="m-0 text-sm text-text-2">A IA não sugeriu mudanças: devolveu o mesmo texto que você escreveu. Isso não quer dizer que ele esteja bem escrito. Se tem gírias ou abreviações, reescreva essas partes e peça de novo.</p>
          ) : (
            <>
              {/* A sugestão aparece escrita (§107); "Usar" leva o texto inteiro. */}
              <TextoRevelado texto={sugestao.texto} className="m-0 text-sm whitespace-pre-wrap text-text-1" />
              <p className="m-0 text-xs text-text-3">Confira se nenhum fato mudou antes de usar.</p>
            </>
          )}
          {sugestao.avisos?.map((aviso) => <LinhaDeAtencao key={aviso} fraseLonga>{aviso}</LinhaDeAtencao>)}
          {sugestao.perguntas.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-2xs font-semibold tracking-caps text-text-muted uppercase">O que falta saber</span>
              <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-text-1">
                {sugestao.perguntas.map((item) => (
                  <li key={item.pergunta}>
                    {item.pergunta}
                    {item.ondeAchar && <span className="block text-xs text-text-3">Onde achar: {item.ondeAchar}</span>}
                  </li>
                ))}
              </ul>
              <p className="m-0 text-xs text-text-3">
                Acrescente ao texto o que você já souber. O que ficar sem resposta não impede salvar o DFD.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {!igual && !sugestao.usada && (
              <Button
                size="sm"
                onClick={() => {
                  onUsar(sugestao.texto)
                  // As perguntas ficam à vista: é agora que a pessoa as responde no campo.
                  setSugestao(sugestao.perguntas.length > 0 ? { ...sugestao, usada: true } : null)
                }}
              >
                Usar sugestão
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => setSugestao(null)}>
              {igual || sugestao.usada ? "Fechar" : "Descartar"}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
