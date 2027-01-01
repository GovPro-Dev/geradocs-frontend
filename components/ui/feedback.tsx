import type { ComponentType, ReactNode } from "react"

import { IconInfo, type IconProps } from "@/components/ui/icons"
import { STATUS_PROCESSO_LABEL, type StatusDocumento, type StatusProcesso } from "@/lib/types"

/**
 * Estilo do badge por status. **O rótulo não mora aqui**: vem de
 * `STATUS_PROCESSO_LABEL`, que é o vocabulário normativo. Manter uma cópia local
 * faria o badge continuar exibindo status que o domínio deixou de ter.
 */
const statusCfg: Record<StatusProcesso, { pill: string; dot: string }> = {
  rascunho: { pill: "bg-status-draft-bg text-status-draft-fg", dot: "bg-status-draft-dot" },
  em_elaboracao: { pill: "bg-status-progress-bg text-status-progress-fg", dot: "bg-status-progress-dot" },
  pronto_para_encerrar: { pill: "bg-status-ready-bg text-status-ready-fg", dot: "bg-status-ready-dot" },
  concluido: { pill: "bg-status-done-bg text-status-done-fg", dot: "bg-status-done-dot" },
}

export function StatusBadge({
  status,
  size = "md",
  desfecho,
}: {
  status: StatusProcesso
  size?: "sm" | "md"
  /**
   * Como terminou o processo encerrado sem contratação ("Revogado", "Anulado",
   * "Arquivado"): toma o lugar do rótulo, em cinza. O verde fica para o que deu certo.
   */
  desfecho?: string
}) {
  const c = desfecho ? statusCfg.rascunho : statusCfg[status]
  return (
    <span
      className={`inline-flex items-center gap-1.25 rounded-full font-semibold tracking-badge whitespace-nowrap ${c.pill} ${
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-0.75 text-sm"
      }`}
    >
      <span className={`size-1.25 shrink-0 rounded-full ${c.dot}`} />
      {desfecho ?? STATUS_PROCESSO_LABEL[status]}
    </span>
  )
}

/** Pill quadrada para estados de documento (colunas ETP/TR) — vocabulário fixo. */
const docCfg: Record<StatusDocumento, string> = {
  "Completo": "bg-tint-success-bg text-tint-success-fg",
  "Em andamento": "bg-tint-royal-bg text-royal-hover",
  "Em revisão": "bg-tint-warning-chip-bg text-tint-warning-fg",
  "Rejeitado": "bg-tint-danger-bg text-tint-danger-fg",
  "Não iniciado": "bg-border-soft text-slate-strong",
}

export function DocPill({ status, classes, nome }: { status: string; classes?: string; nome?: string }) {
  const cor = classes ?? docCfg[status as StatusDocumento] ?? docCfg["Não iniciado"]
  return (
    <span title={nome} className={`inline-block rounded-sm px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${cor}`}>
      {status}
    </span>
  )
}

/** Micro tag: Obrigatório / Opcional / Recomendado / Urgente etc. */
const tagTones = {
  info: "bg-tint-royal-bg text-royal-hover",
  success: "bg-tint-success-bg text-tint-success-fg",
  warning: "bg-tint-warning-chip-bg text-tint-warning-fg",
  danger: "bg-tint-danger-bg text-tint-danger-fg",
  violet: "bg-tint-violet-bg text-tint-violet-fg",
  neutral: "bg-border-soft text-slate-strong",
} as const

export function Tag({ children, tone = "info" }: { children: ReactNode; tone?: keyof typeof tagTones }) {
  return (
    <span className={`inline-block rounded-sm px-1.75 py-0.5 text-2xs font-bold whitespace-nowrap ${tagTones[tone]}`}>
      {children}
    </span>
  )
}

/**
 * Paleta dos StatCards — o DS controla o tint do card e a cor/tamanho da marca
 * d'água. O chamador passa só `tone` + o ícone (como componente), então os cards
 * nunca divergem entre telas.
 */
const STAT_TONES = {
  royal: { bg: "bg-tint-royal-bg", icon: "text-royal/15" },
  warning: { bg: "bg-tint-warning-bg", icon: "text-warning-strong/15" },
  teal: { bg: "bg-doc-tr-bg", icon: "text-teal/15" },
  success: { bg: "bg-status-done-bg", icon: "text-green/15" },
  slate: { bg: "bg-ice", icon: "text-slate/15" },
} as const

export type StatTone = keyof typeof STAT_TONES

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "royal",
}: {
  label: string
  value: string
  /** Componente do ícone (não a instância) — o card define o tamanho da marca d'água. */
  icon: ComponentType<IconProps>
  tone?: StatTone
}) {
  const t = STAT_TONES[tone]
  return (
    <div className={`relative flex min-h-31 flex-col overflow-hidden rounded-card border border-border p-5 ${t.bg}`}>
      {/* Ícone de fundo (marca d'água), parcialmente recortado no canto inferior direito */}
      <span className={`pointer-events-none absolute -right-4 -bottom-5 ${t.icon}`} aria-hidden>
        <Icon size={130} strokeWidth={1.5} />
      </span>
      <div className="relative text-base font-medium text-text-3">{label}</div>
      <div className="relative mt-auto pt-4 font-display text-stat leading-none font-extrabold tracking-stat text-text-1">
        {value}
      </div>
    </div>
  )
}

/** Barra de progresso com preenchimento gradiente (uso canônico). */
export function ProgressBar({
  percent,
  label,
  sub,
  barClasses = "h-1.5",
  transition = "width 0.5s",
}: {
  percent: number
  label?: string
  sub?: string
  /** Altura da trilha (ex.: "h-2" para a análise do DFD). */
  barClasses?: string
  transition?: string
}) {
  return (
    <div>
      {label != null && (
        <div className="mb-1.5 flex justify-between">
          <span className="text-sm font-semibold text-text-2">{label}</span>
          <span className="text-sm font-bold text-royal">{Math.round(percent)}%</span>
        </div>
      )}
      <div className={`overflow-hidden rounded-full bg-border-soft ${barClasses}`}>
        <div className="h-full rounded-full gradient-progress" style={{ width: `${percent}%`, transition }} />
      </div>
      {sub && <div className="mt-1.25 text-xs text-text-muted">{sub}</div>}
    </div>
  )
}

/** Um item da barra segmentada. */
export interface SegmentoDoProgresso {
  /** Nome do item, para a dica do segmento (ex.: "ETP"). */
  rotulo?: string
  /** Conta no percentual. O opcional aparece, mas não conta. */
  obrigatorio: boolean
  feito: boolean
}

const COR_DO_SEGMENTO = {
  obrigatorioFeito: "bg-royal",
  obrigatorioFalta: "bg-royal/25",
  opcionalFeito: "bg-slate",
  opcionalFalta: "bg-border",
} as const

/**
 * Barra com um segmento por item. Obrigatórios em azul (forte quando feitos,
 * claro quando faltam); opcionais em cinza (escuro feitos, claro faltam). O
 * percentual, o valor da barra e o texto contam só os obrigatórios. A barra que
 * só tem opcionais conta os próprios, e segue em cinza.
 */
export function ProgressoSegmentado({
  segmentos,
  rotulo,
  largura = "w-24",
}: {
  segmentos: SegmentoDoProgresso[]
  /** Nome acessível da barra (ex.: "Documentos do processo"). */
  rotulo: string
  /** Largura da trilha, em classe de token (ex.: "w-24", "w-full"). */
  largura?: string
}) {
  const obrigatorios = segmentos.filter((s) => s.obrigatorio)
  const opcionais = segmentos.filter((s) => !s.obrigatorio)
  const feitos = obrigatorios.filter((s) => s.feito).length
  const opcionaisFeitos = opcionais.filter((s) => s.feito).length
  const soOpcionais = obrigatorios.length === 0 && opcionais.length > 0
  const [contados, total] = soOpcionais ? [opcionaisFeitos, opcionais.length] : [feitos, obrigatorios.length]
  const percentual = total === 0 ? 100 : Math.round((contados / total) * 100)
  const textoDosOpcionais = `${opcionaisFeitos} de ${opcionais.length} ${opcionais.length === 1 ? "opcional" : "opcionais"}`
  const resumo = soOpcionais
    ? textoDosOpcionais
    : `${feitos} de ${obrigatorios.length} ${obrigatorios.length === 1 ? "obrigatório" : "obrigatórios"}` +
      (opcionais.length > 0 ? `; ${textoDosOpcionais}, que não contam` : "")
  // Obrigatórios primeiro, depois os opcionais, cada grupo na ordem recebida.
  const ordenados = [...obrigatorios, ...opcionais]
  return (
    <span
      role="progressbar"
      aria-label={rotulo}
      aria-valuenow={percentual}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={resumo}
      title={resumo}
      className={`flex h-1.5 items-stretch gap-0.5 ${largura}`}
    >
      {ordenados.map((s, i) => {
        const cor = s.obrigatorio
          ? s.feito
            ? COR_DO_SEGMENTO.obrigatorioFeito
            : COR_DO_SEGMENTO.obrigatorioFalta
          : s.feito
            ? COR_DO_SEGMENTO.opcionalFeito
            : COR_DO_SEGMENTO.opcionalFalta
        // Um respiro a mais entre o último obrigatório e o primeiro opcional.
        const separa = !s.obrigatorio && i > 0 && ordenados[i - 1]?.obrigatorio === true
        return (
          <span
            key={i}
            data-segmento={`${s.obrigatorio ? "obrigatorio" : "opcional"}-${s.feito ? "feito" : "falta"}`}
            title={s.rotulo ? `${s.rotulo}: ${s.feito ? "pronto" : "falta"}${s.obrigatorio ? "" : " (opcional)"}` : undefined}
            className={`block min-w-1 flex-1 rounded-full transition-colors duration-200 ${cor} ${separa ? "ml-1" : ""}`}
          />
        )
      })}
    </span>
  )
}

/** Mensagem de validação inline sob campos. */
const validationCfg = {
  ok: { classes: "bg-tint-success-bg text-tint-success-fg", icon: "✓" },
  warn: { classes: "bg-tint-warning-bg text-tint-warning-fg", icon: "!" },
  error: { classes: "bg-tint-danger-bg text-tint-danger-fg", icon: "✕" },
} as const

export function ValidationMsg({ type = "ok", msg }: { type?: "ok" | "warn" | "error"; msg: string }) {
  const c = validationCfg[type]
  return (
    <div className={`mt-2.5 flex items-center gap-2 rounded-md px-3 py-2 ${c.classes}`}>
      <span className="text-base font-bold">{c.icon}</span>
      <span className="text-sm font-medium">{msg}</span>
    </div>
  )
}

/** Banner informativo com borda (azul/âmbar/vermelho/verde). */
const bannerTones = {
  info: "bg-tint-royal-bg border-tint-royal-border text-royal-hover",
  warning: "bg-tint-warning-bg border-tint-warning-border text-tint-warning-fg",
  danger: "bg-tint-danger-bg border-tint-danger-border text-tint-danger-fg",
  success: "bg-tint-success-bg border-tint-success-border text-tint-success-fg",
} as const

export function InfoBanner({
  tone = "info",
  children,
  icon,
  className = "",
}: {
  tone?: keyof typeof bannerTones
  children: ReactNode
  icon?: ReactNode
  className?: string
}) {
  return (
    <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 ${bannerTones[tone]} ${className}`}>
      <span className="mt-px flex shrink-0">{icon ?? <IconInfo size={16} />}</span>
      <div className="min-w-0 text-base leading-normal">{children}</div>
    </div>
  )
}
