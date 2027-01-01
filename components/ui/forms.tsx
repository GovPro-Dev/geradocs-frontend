"use client"

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react"

import { IconCheck, IconChevronDown, IconFile, IconInfo, IconSearch, IconUpload, IconX } from "@/components/ui/icons"
import { formatosLegiveis } from "@/lib/arquivos"
import { mascaraPrecoUnitario, mascaraValorBR, normalizaPrecoUnitario, normalizaValorBR } from "@/lib/format"

/**
 * Base compartilhada dos controles de formulário (input 14px, raio 8, borda).
 * Exportada só para os outros módulos do kit (o campo de data); o barrel não a expõe.
 */
export const controleBase = "w-full rounded-md border border-border bg-surface px-3.25 py-2.5 font-body text-md text-text-1"

/**
 * O `id` do rótulo do `FormField` que envolve o controle.
 *
 * O rótulo não envolve o campo — ele vem antes, como irmão —, então sem alguma
 * ligação explícita não há associação nenhuma: quem usa leitor de tela ouve
 * "caixa de edição" e nada mais, em quarenta e sete campos do produto.
 *
 * A ligação é por `aria-labelledby`, e não por `htmlFor`, porque um `FormField`
 * pode envolver mais de um controle (uma linha de dois campos, um input com
 * sufixo). Vários elementos podem apontar para o mesmo rótulo; dois elementos
 * com o mesmo `id` seriam DOM inválido, e o segundo ficaria sem nome de novo.
 */
const RotuloDoCampo = createContext<string | undefined>(undefined)

/**
 * O rótulo a que este controle se liga.
 *
 * `aria-label` explícito vence: quem o escreveu sabia de algo que o rótulo
 * visível não dizia — e `aria-labelledby` sobrepõe `aria-label`, então deixar
 * os dois faria o texto escrito à mão ser ignorado em silêncio.
 */
export function useRotuloDoCampo(ariaLabel?: string) {
  const rotulo = useContext(RotuloDoCampo)
  return ariaLabel ? undefined : rotulo
}

export function Input({
  value,
  onChange,
  placeholder,
  prefix,
  type = "text",
  autoComplete,
  inputMode,
  onKeyDown,
  onBlur,
  disabled,
  title,
  className = "",
  id,
  ariaLabel,
  autoFocus,
}: {
  value?: string
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void
  placeholder?: string
  prefix?: string
  /**
   * Sem `date` e `datetime-local`: data se digita no `DateInput` (ou no
   * `DateTimeInput`, quando a hora conta), que desenha o calendário da
   * plataforma em vez do de cada sistema e devolve o mesmo "AAAA-MM-DD".
   */
  type?: "text" | "password" | "email"
  autoComplete?: string
  /** Teclado do celular: `numeric` para CPF, `email` para e-mail. */
  inputMode?: "text" | "numeric" | "email"
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void
  /** Saída do campo. Ex.: gravar na hora o que gravaria depois de uma espera. */
  onBlur?: () => void
  /** Campo somente leitura e não focável (ex.: CPF no perfil). */
  disabled?: boolean
  title?: string
  className?: string
  id?: string
  /**
   * Nome acessível de um campo que não vive dentro de um `FormField`.
   *
   * <p>É o caso da edição em linha: o rótulo ali é a própria linha que está
   * sendo editada, e sem isto o campo chegaria sem nome ao leitor de tela —
   * `placeholder` não é nome acessível.
   */
  ariaLabel?: string
  /** Foco ao montar. Para campo que aparece **em resposta a um clique**. */
  autoFocus?: boolean
}) {
  const rotulo = useRotuloDoCampo(ariaLabel)
  const disabledCls = disabled ? "cursor-not-allowed disabled:bg-ice text-text-3" : ""
  if (prefix) {
    return (
      <div className="relative">
        <span className="absolute top-1/2 left-3 -translate-y-1/2 text-base font-semibold text-text-3">
          {prefix}
        </span>
        <input
          id={id}
          aria-labelledby={rotulo}
          aria-label={ariaLabel}
          autoFocus={autoFocus}
          value={value}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          placeholder={placeholder}
          type={type}
          autoComplete={autoComplete}
          inputMode={inputMode}
          disabled={disabled}
          title={title}
          className={`${controleBase} pl-8 ${disabledCls} ${className}`}
        />
      </div>
    )
  }
  return (
    <input
      id={id}
      aria-labelledby={rotulo}
      aria-label={ariaLabel}
      autoFocus={autoFocus}
      value={value}
      onChange={onChange}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      placeholder={placeholder}
      type={type}
      autoComplete={autoComplete}
      inputMode={inputMode}
      disabled={disabled}
      title={title}
      className={`${controleBase} ${disabledCls} ${className}`}
    />
  )
}

/**
 * Campo monetário padrão do DS: tag "R$" fixa (indica cotação em reais) e
 * placeholder "0,00". Use em TODO valor monetário.
 *
 * A formatação é do componente, não do chamador: a máscara agrupa os milhares a
 * cada tecla e o blur fecha o valor em duas casas ("500000" → "500.000,00").
 * Por isso o `onChange` entrega o texto já formatado, e não o evento — mesmo
 * contrato do `Dropdown`. Para o número, use `parseValorBR` de `lib/format`.
 *
 * Com `unitario`, é o preço de uma unidade: abaixo de R$ 1,00 o campo aceita até
 * quatro casas ("0,0749"), que é como se compra medicamento (§176).
 */
export function MoneyInput({
  value,
  onChange,
  placeholder = "0,00",
  className = "",
  id,
  ariaLabel,
  unitario = false,
}: {
  value?: string
  onChange?: (valor: string) => void
  placeholder?: string
  className?: string
  id?: string
  /** O nome do campo, quando ele está fora de um `FormField`. */
  ariaLabel?: string
  /** O preço de uma unidade: até quatro casas no que custa menos de R$ 1,00. */
  unitario?: boolean
}) {
  const rotulo = useRotuloDoCampo(ariaLabel)
  const mascarar = unitario ? mascaraPrecoUnitario : mascaraValorBR
  const normalizar = unitario ? normalizaPrecoUnitario : normalizaValorBR
  return (
    <div className="relative">
      <span className="absolute top-1/2 left-3 -translate-y-1/2 text-base font-semibold text-text-3">R$</span>
      <input
        id={id}
        aria-labelledby={rotulo}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange?.(mascarar(e.target.value))}
        onBlur={(e) => onChange?.(normalizar(e.target.value))}
        placeholder={placeholder}
        inputMode="decimal"
        className={`${controleBase} pl-9 ${className}`}
      />
    </div>
  )
}

/**
 * Campo de quantidade padrão do DS: placeholder "0,00"; sufixo de unidade
 * opcional (ex.: "un", "m²"). Use em TODO campo de quantidade.
 *
 * Mesma máscara e mesmo contrato de `onChange` do `MoneyInput` — quantidade e
 * dinheiro se formatam igual, só o símbolo muda.
 */
export function QuantityInput({
  value,
  onChange,
  placeholder = "0,00",
  suffix,
  className = "",
  id,
}: {
  value?: string
  onChange?: (valor: string) => void
  placeholder?: string
  suffix?: string
  className?: string
  id?: string
}) {
  const rotulo = useRotuloDoCampo()
  return (
    <div className="relative">
      <input
        id={id}
        aria-labelledby={rotulo}
        value={value}
        onChange={(e) => onChange?.(mascaraValorBR(e.target.value))}
        onBlur={(e) => onChange?.(normalizaValorBR(e.target.value))}
        placeholder={placeholder}
        inputMode="decimal"
        className={`${controleBase} ${suffix ? "pr-10" : ""} ${className}`}
      />
      {suffix && (
        <span className="absolute top-1/2 right-3 -translate-y-1/2 text-base font-medium text-text-muted">{suffix}</span>
      )}
    </div>
  )
}

export function Textarea({
  value,
  onChange,
  placeholder,
  rows = 4,
  className = "",
  id,
  ref,
  ariaLabel,
}: {
  value?: string
  onChange?: (e: ChangeEvent<HTMLTextAreaElement>) => void
  placeholder?: string
  rows?: number
  className?: string
  id?: string
  /** Para quem precisa levar o cursor até aqui — o editor de seção faz isso. */
  ref?: Ref<HTMLTextAreaElement>
  /** O nome do campo, quando ele está fora de um `FormField`. */
  ariaLabel?: string
}) {
  const rotulo = useRotuloDoCampo(ariaLabel)
  return (
    <textarea
      ref={ref}
      id={id}
      aria-labelledby={rotulo}
      aria-label={ariaLabel}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      rows={rows}
      className={`${controleBase} resize-y leading-[1.6] ${className}`}
    />
  )
}

export interface DropdownOption {
  value: string
  label: string
}

/** Letras sem acento e em minúsculas, para a busca por digitação na lista. */
function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
}

/**
 * Dropdown padronizado do DS (não usa o `<select>` nativo do SO): botão com o
 * valor selecionado + chevron e um popover de opções estilizado. Fecha ao clicar
 * fora, com Esc e ao sair com Tab.
 *
 * Pelo teclado funciona como a lista do sistema: seta para baixo ou para cima
 * abre a lista na opção escolhida; as setas, Home e End andam pelas opções;
 * digitar as primeiras letras pula para a opção que começa com elas ("es" leva
 * a "Espírito Santo"); Enter escolhe; Esc fecha e devolve o foco ao botão.
 */
export function Dropdown({
  value,
  onChange,
  options,
  ariaLabel,
  className = "",
  id,
  placeholder = "Selecione...",
  size = "md",
}: {
  value: string
  onChange: (v: string) => void
  options: DropdownOption[]
  ariaLabel?: string
  className?: string
  /** `id` do botão, para o `htmlFor` do `FormField`. */
  id?: string
  /** O texto do botão enquanto nada foi escolhido. */
  placeholder?: string
  /** `lg` acompanha os campos altos do onboarding. */
  size?: "md" | "lg"
}) {
  const rotulo = useRotuloDoCampo(ariaLabel)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const gatilho = useRef<HTMLButtonElement>(null)
  const lista = useRef<HTMLUListElement>(null)
  /** Abrir pelo teclado leva o foco à lista; pelo mouse, ele fica no botão. */
  const focarAoAbrir = useRef(false)
  const busca = useRef({ texto: "", ate: 0 })
  const idDaLista = useId()
  const selecionada = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const aoClicarFora = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", aoClicarFora)
    return () => document.removeEventListener("pointerdown", aoClicarFora)
  }, [open])

  const opcoes = () => Array.from(lista.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])

  useEffect(() => {
    if (!open || !focarAoAbrir.current) return
    focarAoAbrir.current = false
    const todas = opcoes()
    ;(todas.find((o) => o.getAttribute("aria-selected") === "true") ?? todas[0])?.focus()
  }, [open])

  const abrirPeloTeclado = () => {
    focarAoAbrir.current = true
    if (open) {
      const todas = opcoes()
      ;(todas.find((o) => o.getAttribute("aria-selected") === "true") ?? todas[0])?.focus()
      focarAoAbrir.current = false
      return
    }
    setOpen(true)
  }

  const fechar = () => {
    setOpen(false)
    gatilho.current?.focus()
  }

  const navegar = (e: KeyboardEvent<HTMLUListElement>) => {
    const todas = opcoes()
    const atual = todas.indexOf(document.activeElement as HTMLElement)
    const ir = (indice: number) => {
      e.preventDefault()
      todas[Math.max(0, Math.min(todas.length - 1, indice))]?.focus()
    }
    if (e.key === "ArrowDown") return ir(atual + 1)
    if (e.key === "ArrowUp") return ir(atual - 1)
    if (e.key === "Home") return ir(0)
    if (e.key === "End") return ir(todas.length - 1)
    if (e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      return fechar()
    }
    if (e.key === "Tab") return setOpen(false)
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ") {
      const agora = e.timeStamp
      const texto = (agora < busca.current.ate ? busca.current.texto : "") + semAcento(e.key)
      busca.current = { texto, ate: agora + 700 }
      const achada = options.findIndex((o) => semAcento(o.label).startsWith(texto))
      if (achada >= 0) ir(achada)
    }
  }

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        ref={gatilho}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? idDaLista : undefined}
        aria-label={ariaLabel}
        aria-labelledby={rotulo}
        onClick={(e) => {
          // Clique gerado pelo teclado (Enter, Espaço) não tem contagem de cliques.
          focarAoAbrir.current = e.detail === 0
          setOpen((o) => !o)
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation()
            setOpen(false)
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault()
            abrirPeloTeclado()
          }
        }}
        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-surface px-3.25 font-body text-md text-text-1 ${
          size === "lg" ? "h-12" : "h-9.5"
        }`}
      >
        <span className={`truncate ${selecionada ? "" : "text-text-muted"}`}>
          {selecionada?.label ?? placeholder}
        </span>
        <span className={`flex shrink-0 text-text-muted transition-transform ${open ? "rotate-180" : ""}`}>
          <IconChevronDown size={16} />
        </span>
      </button>

      {open && (
        <ul
          ref={lista}
          id={idDaLista}
          role="listbox"
          aria-labelledby={rotulo}
          aria-label={ariaLabel}
          onKeyDown={navegar}
          className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-border bg-surface py-1 shadow-md"
        >
          {options.map((o) => {
            const ativa = o.value === value
            return (
              <li key={o.value} role="none">
                <button
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={ativa}
                  onClick={() => {
                    onChange(o.value)
                    fechar()
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-base transition-colors focus-visible:bg-ice ${
                    ativa ? "bg-tint-royal-bg font-semibold text-royal" : "text-text-1 hover:bg-ice"
                  }`}
                >
                  <span className="truncate">{o.label}</span>
                  {ativa && <IconCheck size={14} strokeWidth={2.5} />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** Rótulo + asterisco de obrigatório + frase de orientação. */
export function FormField({
  label,
  required,
  hint,
  tip,
  htmlFor,
  children,
}: {
  label: string
  required?: boolean
  hint?: string
  /** Dica curta em tooltip (ícone de info ao lado do rótulo). */
  tip?: string
  /**
   * `id` do controle que este rótulo nomeia.
   *
   * O rótulo não envolve o controle — ele vem antes, como irmão —, então sem
   * isto não há associação nenhuma: quem usa leitor de tela ouve um campo sem
   * nome, e quem clica no texto não recebe o foco.
   */
  htmlFor?: string
  children: ReactNode
}) {
  const rotuloId = useId()
  return (
    <div>
      <label
        id={rotuloId}
        htmlFor={htmlFor}
        className="mb-1.5 flex items-center gap-1.5 text-base font-semibold text-text-2"
      >
        <span>
          {label}
          {required && <span className="ml-1 text-danger">*</span>}
        </span>
        {tip && (
          <span className="flex cursor-help text-text-muted" title={tip} aria-label={tip}>
            <IconInfo size={13} />
          </span>
        )}
      </label>
      {hint && <p className="mb-2 text-sm text-text-muted">{hint}</p>}
      <RotuloDoCampo.Provider value={rotuloId}>{children}</RotuloDoCampo.Provider>
    </div>
  )
}

/**
 * Drop-zone tracejada que vira chip de arquivo após a seleção.
 *
 * Aceita clicar, soltar o arquivo em cima e, pelo teclado, Tab e Espaço. Soltar
 * precisa ser tratado aqui: sem isso o navegador abre o arquivo no lugar da
 * página, e o que a pessoa tinha preenchido se perde. O arquivo solto não passa
 * pelo filtro da janela do sistema, então o formato é conferido contra o
 * `accept` antes de seguir.
 */
export function FileUpload({
  file,
  onChange,
  onArquivo,
  onArquivos,
  placeholder = "Clique para selecionar ou arraste o arquivo",
  accept = ".pdf,.docx",
  ariaLabel,
}: {
  file: string | null
  onChange: (v: string | null) => void
  /**
   * O arquivo escolhido, e não só o nome dele.
   *
   * <p>Quem guarda o arquivo precisa dos bytes: sem isto, a tela pedia o PDF
   * assinado, o navegador o entregava e o nome era a única coisa que subia —
   * o processo nascia dizendo ter um DFD que ninguém baixava (ADR-035).
   */
  onArquivo?: (arquivo: File | null) => void
  /**
   * Vários arquivos de uma vez, como as versões de um mesmo documento: a área
   * aceita escolher e soltar mais de um, na ordem em que chegam, e continua
   * aberta depois, para os seguintes. Com ela, `file` e `onChange` não valem.
   */
  onArquivos?: (arquivos: File[]) => void
  placeholder?: string
  accept?: string
  /** O nome do campo para o leitor de tela, quando o texto da área não basta. */
  ariaLabel?: string
}) {
  const [arrastando, setArrastando] = useState(false)

  /**
   * O arquivo solto chega à tela pelo mesmo caminho do escolhido na janela, e
   * é a tela que confere o formato, com a mensagem dela; quem decide de vez é
   * o servidor, que lê o conteúdo. Sem tratar o soltar, o navegador abria o
   * arquivo no lugar da página e o que estava preenchido se perdia.
   */
  const receber = (lista: File[]) => {
    if (onArquivos) {
      if (lista.length > 0) onArquivos(lista)
      return
    }
    const arquivo = lista[0]
    if (!arquivo) return
    onChange(arquivo.name)
    onArquivo?.(arquivo)
  }

  if (file && !onArquivos) {
    return (
      <div className="flex items-center gap-2.5 rounded-md border border-border bg-ice px-3.5 py-2.5">
        <span className="flex text-royal">
          <IconFile size={16} />
        </span>
        <span className="flex-1 text-base font-medium text-text-2">{file}</span>
        <button
          type="button"
          aria-label="Remover arquivo"
          onClick={() => {
            onChange(null)
            onArquivo?.(null)
          }}
          className="flex cursor-pointer border-0 bg-transparent p-0.5 text-text-muted"
        >
          <IconX size={14} strokeWidth={2.5} />
        </button>
      </div>
    )
  }
  return (
    <label
      className="block cursor-pointer"
      onDragOver={(e) => {
        e.preventDefault()
        setArrastando(true)
      }}
      onDragLeave={(e) => {
        // Passar sobre o ícone ou o texto da área também dispara `dragleave`;
        // só sair da área de vez apaga o destaque.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setArrastando(false)
        receber(Array.from(e.dataTransfer.files))
      }}
    >
      <input
        type="file"
        accept={accept}
        multiple={onArquivos !== undefined}
        aria-label={ariaLabel}
        className="peer sr-only"
        onChange={(e) => {
          // Copiados antes de zerar: zerar o campo esvazia a lista dele.
          const escolhidos = Array.from(e.target.files ?? [])
          // Zera: escolher o mesmo arquivo de novo depois de removê-lo não
          // dispararia `change`, e a segunda tentativa pareceria travada.
          e.target.value = ""
          receber(escolhidos)
        }}
      />
      <div
        className={`rounded-md border-2 border-dashed px-5 py-4.5 text-center transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-royal ${
          arrastando ? "border-royal bg-tint-royal-bg" : "border-text-faint bg-surface-upload"
        }`}
      >
        <span className="mx-auto mb-2 block w-5 text-text-muted">
          <IconUpload size={20} strokeWidth={1.5} />
        </span>
        <p className="m-0 text-base text-text-3">{placeholder}</p>
        <p className="mt-1 mb-0 text-xs text-text-muted">{formatosLegiveis(accept)}</p>
      </div>
  </label>
  )
}

/**
 * Caixa de marcação do DS, no lugar da nativa (que cada sistema desenha de um
 * jeito). O `<input type="checkbox">` continua lá, invisível e por cima da
 * caixa: é ele que recebe o clique, o Espaço e o foco, e que o leitor de tela
 * anuncia. Por ser invisível, o anel de foco do `:focus-visible` global não
 * apareceria; a caixa desenhada o repete.
 *
 * Vai dentro do `<label>` com o texto, como a nativa ia.
 */
export function Checkbox({
  checked,
  onChange,
  id,
  disabled,
  ariaLabel,
  ariaDescribedBy,
  size = "sm",
  className = "",
}: {
  checked: boolean
  onChange: (marcada: boolean) => void
  id?: string
  disabled?: boolean
  /** Nome acessível quando o texto ao lado não basta (listas de itens parecidos). */
  ariaLabel?: string
  ariaDescribedBy?: string
  /** `sm` 16px, `md` 20px (onboarding). */
  size?: "sm" | "md"
  /** Margem para alinhar com a primeira linha do texto (`mt-0.5`). */
  className?: string
}) {
  const caixa = size === "md" ? "size-5" : "size-4"
  return (
    <span className={`relative inline-flex shrink-0 ${caixa} ${className}`}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        onChange={(e) => onChange(e.target.checked)}
        className="peer absolute inset-0 m-0 size-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none flex size-full items-center justify-center rounded-xs border-2 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-royal peer-disabled:opacity-50 ${
          checked ? "border-royal bg-royal text-surface" : "border-text-muted bg-surface peer-hover:border-royal"
        }`}
      >
        {checked && <IconCheck size={size === "md" ? 13 : 10} strokeWidth={3.5} />}
      </span>
    </span>
  )
}

/** Círculo royal preenchido com check branco. */
export function CheckMark({ small }: { small?: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-royal text-surface ${small ? "size-4" : "size-5"}`}
    >
      <IconCheck size={small ? 9 : 11} strokeWidth={3.5} />
    </span>
  )
}

/** Card selecionável (modalidades / modos de ATA): borda royal 2px + tint. */
export function ChoiceCard({
  selected,
  onClick,
  icon,
  title,
  desc,
  size = "normal",
  disabled = false,
}: {
  selected: boolean
  onClick: () => void
  icon?: ReactNode
  title: string
  desc?: string
  size?: "normal" | "small"
  /** A opção existe, mas não vale agora; o motivo vai num aviso ao lado. */
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full cursor-pointer items-center gap-3.5 rounded-card text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
        size === "small" ? "px-4 py-3" : "px-5 py-4"
      } ${selected ? "border-2 border-royal bg-tint-royal-bg" : "border border-border bg-surface"}`}
    >
      {icon && <span className="flex shrink-0 items-center text-royal">{icon}</span>}
      <span className="block flex-1">
        <span className={`block font-display font-bold text-text-1 ${size === "small" ? "text-base" : "text-md"}`}>
          {title}
        </span>
        {desc && <span className={`mt-0.5 block text-text-3 ${size === "small" ? "text-sm" : "text-base"}`}>{desc}</span>}
      </span>
      {selected && <CheckMark small={size === "small"} />}
    </button>
  )
}

/** Campo de busca com lupa; chip ⌘K opcional. */
export function SearchInput({
  placeholder = "Buscar...",
  value,
  onChange,
  onFocus,
  onKeyDown,
  kbd,
  tone = "ice",
  grow,
}: {
  placeholder?: string
  value?: string
  onChange?: (e: ChangeEvent<HTMLInputElement>) => void
  onFocus?: (e: FocusEvent<HTMLInputElement>) => void
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void
  kbd?: string
  tone?: "ice" | "surface"
  grow?: boolean
}) {
  return (
    <div
      className={`flex h-9 items-center gap-2 rounded-md border border-border px-3 ${tone === "ice" ? "bg-ice" : "bg-surface"} ${
        grow ? "max-w-80 flex-[1_1_260px]" : "w-60"
      }`}
    >
      <span className="flex text-text-muted">
        <IconSearch size={14} />
      </span>
      <input
        value={value}
        onChange={onChange}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="w-full border-0 bg-transparent font-body text-base text-text-1"
      />
      {kbd && (
        <span className="rounded-xs bg-border-soft px-1.25 py-0.5 font-mono text-xs text-text-faint">{kbd}</span>
      )}
    </div>
  )
}

/** Filtro segmentado: pill navy ativa dentro de grupo branco com borda. */
export function FilterTabs({
  options,
  active,
  onChange,
}: {
  options: Array<{ key: string; label: string }>
  active: string
  onChange: (key: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5 rounded-md border border-border bg-surface p-1">
      {options.map((f) => (
        <button
          key={f.key}
          type="button"
          onClick={() => onChange(f.key)}
          className={`cursor-pointer rounded-sm border-0 px-3 py-1.25 font-body text-sm font-semibold transition-colors ${
            active === f.key ? "bg-navy text-surface" : "bg-transparent text-text-3"
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  )
}
