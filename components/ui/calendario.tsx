"use client"

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from "react"
import { createPortal } from "react-dom"

import { Button } from "@/components/ui/actions"
import { controleBase, useRotuloDoCampo } from "@/components/ui/forms"
import { IconCalendar, IconChevronLeft, IconChevronRight } from "@/components/ui/icons"
import {
  anoDe,
  anoForaDoIntervalo,
  DIAS_DA_SEMANA,
  diaDaSemana,
  diaDe,
  diaDoCampoDeDataHora,
  diaPorExtenso,
  ehDiaISO,
  foraDoIntervalo,
  horaDoCampoDeDataHora,
  inicioDaPaginaDeAnos,
  limitar,
  mesDe,
  mesForaDoIntervalo,
  NOMES_DOS_MESES,
  semanasDoMes,
  somarDias,
  somarMeses,
  textoDoCampoDeData,
  textoDoCampoDeDataHora,
  valorDoCampoDeData,
  valorDoCampoDeDataHora,
} from "@/lib/calendario"
import { dataBrasiliaISO, dataHoraBrasiliaISO } from "@/lib/format"

/** Largura do calendário e a altura máxima dele, para decidir se abre para cima. */
const LARGURA = 288
const ALTURA = 372

interface PropsDoCampoDeData {
  /**
   * "AAAA-MM-DD" (ou "AAAA-MM-DDTHH:mm" com hora), vazio, ou o texto pela
   * metade que o próprio campo devolveu. Veja `lib/calendario.ts`.
   */
  value: string
  /** Recebe o valor já tratado, e não o evento, como o `MoneyInput`. */
  onChange: (valor: string) => void
  /** Primeiro dia que o calendário deixa escolher, "AAAA-MM-DD". */
  min?: string
  /** Último dia que o calendário deixa escolher, "AAAA-MM-DD". */
  max?: string
  id?: string
  /** O nome do campo, quando ele está fora de um `FormField`. */
  ariaLabel?: string
  ariaDescribedBy?: string
  /** Foco ao montar. Para campo que aparece **em resposta a um clique**. */
  autoFocus?: boolean
  disabled?: boolean
  /** Teclas no campo de texto (Enter para gravar na edição em linha). Esc com o calendário aberto só o fecha. */
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void
  className?: string
}

/**
 * Campo de data da plataforma: digita-se "dd/mm/aaaa" (as barras entram
 * sozinhas) ou escolhe-se no calendário do botão ao lado. Devolve "AAAA-MM-DD",
 * como o campo nativo. Especificação: `design_system/components/forms/DateInput.prompt.md`.
 */
export function DateInput(props: PropsDoCampoDeData) {
  return <CampoDeCalendario {...props} comHora={false} />
}

/** O mesmo campo com a hora: "dd/mm/aaaa hh:mm", devolvendo "AAAA-MM-DDTHH:mm". */
export function DateTimeInput(props: PropsDoCampoDeData) {
  return <CampoDeCalendario {...props} comHora />
}

function CampoDeCalendario({
  value,
  onChange,
  min,
  max,
  id,
  ariaLabel,
  ariaDescribedBy,
  autoFocus,
  disabled,
  onKeyDown,
  className = "",
  comHora,
}: PropsDoCampoDeData & { comHora: boolean }) {
  const rotulo = useRotuloDoCampo(ariaLabel)
  const [aberto, setAberto] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  const campo = useRef<HTMLInputElement>(null)
  /** Depois de escolher o dia sem hora, o cursor vai para o fim do texto, onde a hora entra. */
  const cursorNoFim = useRef(false)
  const idDoCalendario = useId()

  const texto = comHora ? textoDoCampoDeDataHora(value) : textoDoCampoDeData(value)
  const escolhido = comHora ? diaDoCampoDeDataHora(value) : ehDiaISO(value) ? value : ""

  useEffect(() => {
    if (!aberto) return
    const aoClicarFora = (e: PointerEvent) => {
      const alvo = e.target as Node
      if (!raiz.current?.contains(alvo) && !popover.current?.contains(alvo)) setAberto(false)
    }
    document.addEventListener("pointerdown", aoClicarFora)
    return () => document.removeEventListener("pointerdown", aoClicarFora)
  }, [aberto])

  useEffect(() => {
    if (!cursorNoFim.current || !campo.current) return
    cursorNoFim.current = false
    const fim = campo.current.value.length
    campo.current.focus()
    campo.current.setSelectionRange(fim, fim)
  }, [value])

  const fechar = (devolverFoco: boolean) => {
    setAberto(false)
    if (devolverFoco) campo.current?.focus()
  }

  const escolher = (dia: string) => {
    setAberto(false)
    if (!comHora) {
      onChange(dia)
      campo.current?.focus()
      return
    }
    const hora = horaDoCampoDeDataHora(value)
    if (hora) {
      onChange(`${dia}T${hora}`)
      campo.current?.focus()
      return
    }
    // Sem hora ainda: a data entra e o cursor espera a hora, em vez de o
    // calendário inventar uma (a hora da coleta é exigida pela IN 65/2021).
    cursorNoFim.current = true
    onChange(`${textoDoCampoDeData(dia)} `)
  }

  /**
   * Foco saindo para fora do campo e do calendário (Tab) fecha o calendário. O
   * calendário vive num portal, mas os eventos do React sobem pela árvore dos
   * componentes, então o foco que sai dele também passa por aqui.
   */
  const aoSairDoFoco = (e: FocusEvent) => {
    const destino = e.relatedTarget as Node | null
    if (destino && !raiz.current?.contains(destino) && !popover.current?.contains(destino)) setAberto(false)
  }

  return (
    <div ref={raiz} className={`relative ${className}`} onBlur={aoSairDoFoco}>
      <input
        ref={campo}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-labelledby={rotulo}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        autoFocus={autoFocus}
        disabled={disabled}
        placeholder={comHora ? "dd/mm/aaaa hh:mm" : "dd/mm/aaaa"}
        maxLength={comHora ? 16 : 10}
        value={texto}
        onChange={(e) =>
          onChange(comHora ? valorDoCampoDeDataHora(e.target.value) : valorDoCampoDeData(e.target.value))
        }
        onKeyDown={(e) => {
          if (e.altKey && e.key === "ArrowDown") {
            e.preventDefault()
            setAberto(true)
            return
          }
          if (aberto && e.key === "Escape") {
            e.preventDefault()
            e.stopPropagation()
            setAberto(false)
            return
          }
          onKeyDown?.(e)
        }}
        className={`${controleBase} pr-10 ${disabled ? "cursor-not-allowed disabled:bg-ice text-text-3" : ""}`}
      />
      <button
        type="button"
        aria-label={comHora ? "Abrir calendário da data e hora" : "Abrir calendário"}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-controls={aberto ? idDoCalendario : undefined}
        disabled={disabled}
        onClick={() => setAberto((a) => !a)}
        className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-ice hover:text-royal disabled:cursor-not-allowed disabled:hover:bg-transparent"
      >
        <IconCalendar size={16} />
      </button>
      {aberto &&
        createPortal(
          <Calendario
            ref={popover}
            id={idDoCalendario}
            ancora={raiz}
            escolhido={escolhido}
            min={min}
            max={max}
            comHora={comHora}
            onEscolher={escolher}
            onAgora={() => {
              setAberto(false)
              onChange(dataHoraBrasiliaISO().slice(0, 16))
              campo.current?.focus()
            }}
            onLimpar={() => {
              setAberto(false)
              onChange("")
              campo.current?.focus()
            }}
            onFechar={fechar}
          />,
          document.body,
        )}
    </div>
  )
}

type Visao = "dias" | "meses" | "anos"

const botaoDeNavegacao =
  "flex size-8 cursor-pointer items-center justify-center rounded-md text-text-3 transition-colors hover:bg-ice hover:text-royal disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"

function Calendario({
  ref,
  id,
  ancora,
  escolhido,
  min,
  max,
  comHora,
  onEscolher,
  onAgora,
  onLimpar,
  onFechar,
}: {
  ref: RefObject<HTMLDivElement | null>
  id: string
  ancora: RefObject<HTMLDivElement | null>
  /** O dia já no campo, "AAAA-MM-DD", ou vazio. */
  escolhido: string
  min?: string
  max?: string
  comHora: boolean
  onEscolher: (dia: string) => void
  onAgora: () => void
  onLimpar: () => void
  onFechar: (devolverFoco: boolean) => void
}) {
  const [hoje] = useState(dataBrasiliaISO)
  const [foco, setFoco] = useState(() => limitar(escolhido || hoje, min, max))
  const [visao, setVisao] = useState<Visao>("dias")
  const [anoDaVisao, setAnoDaVisao] = useState(() => anoDe(foco))
  const [posicao, setPosicao] = useState<CSSProperties>({ top: 0, left: 0 })
  /** Ao abrir e ao andar pelo teclado, o foco vai para o dia; pelas setas do cabeçalho, fica nelas. */
  const focarDia = useRef(true)
  const grade = useRef<HTMLTableElement>(null)
  const idDoTitulo = useId()
  const idDoMotivo = useId()
  const hojeFora = foraDoIntervalo(hoje, min, max)

  useLayoutEffect(() => {
    const posicionar = () => {
      const caixa = ancora.current?.getBoundingClientRect()
      if (!caixa) return
      const left = Math.max(8, Math.min(caixa.left, window.innerWidth - LARGURA - 8))
      const cabeAbaixo = window.innerHeight - caixa.bottom >= ALTURA + 8
      // Abre para cima só quando lá em cima cabe; senão, abaixo e a página rola.
      setPosicao(
        cabeAbaixo || caixa.top < ALTURA + 8
          ? { top: caixa.bottom + 4, left }
          : { bottom: window.innerHeight - caixa.top + 4, left },
      )
    }
    posicionar()
    window.addEventListener("resize", posicionar)
    window.addEventListener("scroll", posicionar, true)
    return () => {
      window.removeEventListener("resize", posicionar)
      window.removeEventListener("scroll", posicionar, true)
    }
  }, [ancora])

  useEffect(() => {
    if (!focarDia.current || visao !== "dias") return
    focarDia.current = false
    grade.current?.querySelector<HTMLElement>('[data-foco="true"]')?.focus()
  }, [foco, visao])

  const ano = anoDe(foco)
  const mes = mesDe(foco)

  const andar = (novo: string) => {
    focarDia.current = true
    setFoco(limitar(novo, min, max))
  }

  const aoTeclarNaGrade = (e: KeyboardEvent<HTMLTableElement>) => {
    const passos: Record<string, () => string> = {
      ArrowLeft: () => somarDias(foco, -1),
      ArrowRight: () => somarDias(foco, 1),
      ArrowUp: () => somarDias(foco, -7),
      ArrowDown: () => somarDias(foco, 7),
      PageUp: () => somarMeses(foco, e.shiftKey ? -12 : -1),
      PageDown: () => somarMeses(foco, e.shiftKey ? 12 : 1),
      Home: () => somarDias(foco, -diaDaSemana(foco)),
      End: () => somarDias(foco, 6 - diaDaSemana(foco)),
    }
    const passo = passos[e.key]
    if (!passo) return
    e.preventDefault()
    andar(passo())
  }

  const trocarDeMes = (meses: number) => setFoco(limitar(somarMeses(foco, meses), min, max))

  const paginaDeAnos = inicioDaPaginaDeAnos(anoDaVisao)

  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      aria-label={comHora ? "Calendário da data e hora" : "Calendário"}
      style={{ ...posicao, width: LARGURA }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return
        // Esc fecha só o calendário, e não a janela em que o campo está.
        e.preventDefault()
        e.stopPropagation()
        onFechar(true)
      }}
      className="fixed z-80 rounded-card border border-border bg-surface p-3 shadow-md"
    >
      {visao === "dias" && (
        <>
          <div className="mb-2 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label="Mês anterior"
              disabled={mesForaDoIntervalo(anoDe(somarMeses(foco, -1)), mesDe(somarMeses(foco, -1)), min, max)}
              onClick={() => trocarDeMes(-1)}
              className={botaoDeNavegacao}
            >
              <IconChevronLeft size={16} />
            </button>
            <button
              type="button"
              id={idDoTitulo}
              aria-live="polite"
              aria-label={`${NOMES_DOS_MESES[mes - 1]} de ${ano}. Escolher o mês`}
              onClick={() => {
                setAnoDaVisao(ano)
                setVisao("meses")
              }}
              className="cursor-pointer rounded-md px-2 py-1 font-display text-base font-bold text-text-1 transition-colors hover:bg-ice hover:text-royal"
            >
              {NOMES_DOS_MESES[mes - 1]} de {ano}
            </button>
            <button
              type="button"
              aria-label="Próximo mês"
              disabled={mesForaDoIntervalo(anoDe(somarMeses(foco, 1)), mesDe(somarMeses(foco, 1)), min, max)}
              onClick={() => trocarDeMes(1)}
              className={botaoDeNavegacao}
            >
              <IconChevronRight size={16} />
            </button>
          </div>
          <table
            ref={grade}
            role="grid"
            aria-labelledby={idDoTitulo}
            onKeyDown={aoTeclarNaGrade}
            className="w-full table-fixed border-collapse"
          >
            <thead>
              <tr>
                {DIAS_DA_SEMANA.map((dia) => (
                  <th key={dia.nome} scope="col" className="pb-1 text-center text-xs font-semibold text-text-muted">
                    <span aria-hidden="true">{dia.curto}</span>
                    <span className="sr-only">{dia.nome}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {semanasDoMes(ano, mes).map((semana) => (
                <tr key={semana.find((dia) => dia !== null)}>
                  {semana.map((dia, coluna) => {
                    if (dia === null) return <td key={`vazio-${coluna}`} role="gridcell" className="p-0.5" />
                    const selecionado = dia === escolhido
                    const ehHoje = dia === hoje
                    const fora = foraDoIntervalo(dia, min, max)
                    return (
                      <td key={dia} role="gridcell" className="p-0.5 text-center" aria-selected={selecionado}>
                        <button
                          type="button"
                          tabIndex={dia === foco ? 0 : -1}
                          data-foco={dia === foco}
                          disabled={fora}
                          aria-label={`${diaPorExtenso(dia)}${ehHoje ? ", hoje" : ""}`}
                          aria-current={ehHoje ? "date" : undefined}
                          onClick={() => onEscolher(dia)}
                          onFocus={() => setFoco(dia)}
                          className={`mx-auto flex size-8 cursor-pointer items-center justify-center rounded-md text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                            selecionado
                              ? "bg-royal font-semibold text-surface"
                              : ehHoje
                                ? "border border-royal font-semibold text-royal hover:bg-tint-royal-bg"
                                : "text-text-1 hover:bg-ice disabled:hover:bg-transparent"
                          }`}
                        >
                          {Number(dia.slice(8, 10))}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {visao === "meses" && (
        <>
          <div className="mb-2 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label="Ano anterior"
              disabled={anoForaDoIntervalo(anoDaVisao - 1, min, max)}
              onClick={() => setAnoDaVisao((a) => a - 1)}
              className={botaoDeNavegacao}
            >
              <IconChevronLeft size={16} />
            </button>
            <button
              type="button"
              aria-live="polite"
              aria-label={`${anoDaVisao}. Escolher o ano`}
              onClick={() => setVisao("anos")}
              className="cursor-pointer rounded-md px-2 py-1 font-display text-base font-bold text-text-1 transition-colors hover:bg-ice hover:text-royal"
            >
              {anoDaVisao}
            </button>
            <button
              type="button"
              aria-label="Próximo ano"
              disabled={anoForaDoIntervalo(anoDaVisao + 1, min, max)}
              onClick={() => setAnoDaVisao((a) => a + 1)}
              className={botaoDeNavegacao}
            >
              <IconChevronRight size={16} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {NOMES_DOS_MESES.map((nome, indice) => {
              const numero = indice + 1
              const selecionado = escolhido !== "" && anoDe(escolhido) === anoDaVisao && mesDe(escolhido) === numero
              const atual = anoDe(hoje) === anoDaVisao && mesDe(hoje) === numero
              return (
                <button
                  key={nome}
                  type="button"
                  aria-label={`${nome} de ${anoDaVisao}`}
                  aria-pressed={selecionado}
                  disabled={mesForaDoIntervalo(anoDaVisao, numero, min, max)}
                  onClick={() => {
                    focarDia.current = true
                    setFoco(limitar(diaDe(anoDaVisao, numero, Number(foco.slice(8, 10))), min, max))
                    setVisao("dias")
                  }}
                  className={celulaGrande(selecionado, atual)}
                >
                  {nome.slice(0, 3)}
                </button>
              )
            })}
          </div>
        </>
      )}

      {visao === "anos" && (
        <>
          <div className="mb-2 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label="Anos anteriores"
              disabled={anoForaDoIntervalo(paginaDeAnos - 1, min, max)}
              onClick={() => setAnoDaVisao((a) => a - 12)}
              className={botaoDeNavegacao}
            >
              <IconChevronLeft size={16} />
            </button>
            <span aria-live="polite" className="font-display text-base font-bold text-text-1">
              {paginaDeAnos} a {paginaDeAnos + 11}
            </span>
            <button
              type="button"
              aria-label="Próximos anos"
              disabled={anoForaDoIntervalo(paginaDeAnos + 12, min, max)}
              onClick={() => setAnoDaVisao((a) => a + 12)}
              className={botaoDeNavegacao}
            >
              <IconChevronRight size={16} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {Array.from({ length: 12 }, (_, i) => paginaDeAnos + i).map((opcao) => (
              <button
                key={opcao}
                type="button"
                aria-pressed={escolhido !== "" && anoDe(escolhido) === opcao}
                disabled={anoForaDoIntervalo(opcao, min, max)}
                onClick={() => {
                  setAnoDaVisao(opcao)
                  setVisao("meses")
                }}
                className={celulaGrande(escolhido !== "" && anoDe(escolhido) === opcao, anoDe(hoje) === opcao)}
              >
                {opcao}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="mt-2 flex items-center justify-between border-t border-border-soft pt-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={hojeFora}
          ariaDescribedBy={hojeFora ? idDoMotivo : undefined}
          onClick={comHora ? onAgora : () => onEscolher(hoje)}
        >
          {comHora ? "Agora" : "Hoje"}
        </Button>
        {hojeFora && (
          <span id={idDoMotivo} className="sr-only">
            Hoje fica fora das datas aceitas neste campo.
          </span>
        )}
        <Button size="sm" variant="ghost" onClick={onLimpar}>
          Limpar
        </Button>
      </div>
    </div>
  )
}

function celulaGrande(selecionado: boolean, atual: boolean): string {
  const base =
    "h-10 cursor-pointer rounded-md text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent"
  if (selecionado) return `${base} bg-royal font-semibold text-surface`
  if (atual) return `${base} border border-royal font-semibold text-royal hover:bg-tint-royal-bg`
  return `${base} text-text-1 hover:bg-ice`
}
