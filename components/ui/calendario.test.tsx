import { useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { DateInput, DateTimeInput, FormField } from "@/components/ui"
import { act, fireEvent, renderizar, screen, userEvent, within } from "@/lib/teste/renderizar"

/**
 * O campo de data da plataforma (`DateInput`/`DateTimeInput`).
 *
 * "Hoje" é 19/12/2026, 12:00 em Brasília, para o calendário abrir sempre no
 * mesmo mês. Só o `Date` é falso: os tempos do `userEvent` seguem reais.
 */
const AGORA = new Date("2026-12-19T15:00:00Z")

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AGORA)
})

afterEach(() => {
  vi.useRealTimers()
})

function Campo({
  inicial = "",
  comHora = false,
  min,
  max,
  onValor,
  onKeyDown,
  disabled,
}: {
  inicial?: string
  comHora?: boolean
  min?: string
  max?: string
  onValor?: (valor: string) => void
  onKeyDown?: (tecla: string) => void
  disabled?: boolean
}) {
  const [valor, setValor] = useState(inicial)
  const Componente = comHora ? DateTimeInput : DateInput
  return (
    <FormField label="Data de Abertura">
      <Componente
        value={valor}
        min={min}
        max={max}
        disabled={disabled}
        onKeyDown={(e) => onKeyDown?.(e.key)}
        onChange={(novo) => {
          setValor(novo)
          onValor?.(novo)
        }}
      />
    </FormField>
  )
}

const campo = () => screen.getByLabelText("Data de Abertura") as HTMLInputElement
const calendario = () => screen.queryByRole("dialog", { name: /Calendário/ })
const abrir = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: /Abrir calendário/ }))

describe("digitar a data", () => {
  it("põe as barras e devolve AAAA-MM-DD quando a data está completa", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo onValor={onValor} />)

    await user.type(campo(), "07102025")

    expect(campo()).toHaveValue("07/10/2025")
    expect(onValor).toHaveBeenLastCalledWith("2025-10-07")
    expect(campo()).toHaveAttribute("placeholder", "dd/mm/aaaa")
    expect(campo()).toHaveAttribute("inputmode", "numeric")
  })

  it("a data pela metade volta como texto, e não vazia, para a tela segurar o envio", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo onValor={onValor} />)

    await user.type(campo(), "0710")

    expect(campo()).toHaveValue("07/10")
    expect(onValor).toHaveBeenLastCalledWith("07/10")
  })

  it("a data que não existe não vira data", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo onValor={onValor} />)

    await user.type(campo(), "31022025")

    expect(campo()).toHaveValue("31/02/2025")
    expect(onValor).toHaveBeenLastCalledWith("31/02/2025")
  })

  it("aceita 29 de fevereiro só no ano bissexto", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo onValor={onValor} />)

    await user.type(campo(), "29022024")
    expect(onValor).toHaveBeenLastCalledWith("2024-02-29")

    await user.clear(campo())
    await user.type(campo(), "29022025")
    expect(onValor).toHaveBeenLastCalledWith("29/02/2025")
  })

  it("mostra em dd/mm/aaaa a data que a tela já tem e aceita colar a data ISO", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo inicial="2025-10-07" onValor={onValor} />)

    expect(campo()).toHaveValue("07/10/2025")

    await user.clear(campo())
    await user.click(campo())
    await user.paste("2024-03-05")
    expect(onValor).toHaveBeenLastCalledWith("2024-03-05")
    expect(campo()).toHaveValue("05/03/2024")
  })

  it("Backspace logo depois da barra apaga a barra e não trava", async () => {
    const user = userEvent.setup()
    renderizar(<Campo />)

    await user.type(campo(), "07/")
    expect(campo()).toHaveValue("07/")
    await user.type(campo(), "{Backspace}")
    expect(campo()).toHaveValue("07")
  })

  it("Enter e as outras teclas do campo chegam à tela", async () => {
    const user = userEvent.setup()
    const onKeyDown = vi.fn()
    renderizar(<Campo onKeyDown={onKeyDown} />)

    await user.type(campo(), "{Enter}")

    expect(onKeyDown).toHaveBeenCalledWith("Enter")
  })

  it("desabilitado, nem o texto nem o calendário respondem", () => {
    renderizar(<Campo inicial="2025-10-07" disabled />)

    expect(campo()).toBeDisabled()
    expect(screen.getByRole("button", { name: "Abrir calendário" })).toBeDisabled()
  })
})

describe("escolher no calendário", () => {
  it("abre no dia que está no campo e escolhe pelo clique", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo inicial="2025-10-07" onValor={onValor} />)

    await abrir(user)

    const dialogo = calendario()!
    expect(within(dialogo).getByRole("grid", { name: /Outubro de 2025/ })).toBeInTheDocument()
    expect(within(dialogo).getByRole("button", { name: "7 de outubro de 2025" })).toHaveFocus()
    expect(screen.getByRole("button", { name: "Abrir calendário" })).toHaveAttribute("aria-expanded", "true")

    await user.click(within(dialogo).getByRole("button", { name: "15 de outubro de 2025" }))

    expect(onValor).toHaveBeenLastCalledWith("2025-10-15")
    expect(calendario()).not.toBeInTheDocument()
    expect(campo()).toHaveFocus()
    expect(campo()).toHaveValue("15/10/2025")
  })

  it("sem data, abre no mês de hoje, com o dia de hoje marcado, e Hoje escolhe o dia", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo onValor={onValor} />)

    await abrir(user)

    const hoje = screen.getByRole("button", { name: "19 de dezembro de 2026, hoje" })
    expect(hoje).toHaveFocus()
    expect(hoje).toHaveAttribute("aria-current", "date")

    await user.click(screen.getByRole("button", { name: "Hoje" }))
    expect(onValor).toHaveBeenLastCalledWith("2026-12-19")
    expect(calendario()).not.toBeInTheDocument()
  })

  it("Limpar esvazia o campo", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo inicial="2025-10-07" onValor={onValor} />)

    await abrir(user)
    await user.click(screen.getByRole("button", { name: "Limpar" }))

    expect(onValor).toHaveBeenLastCalledWith("")
    expect(campo()).toHaveValue("")
    expect(campo()).toHaveFocus()
  })

  it("marca o dia escolhido para o leitor de tela e diz os dias da semana por extenso", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2025-10-07" />)

    await abrir(user)

    const selecionadas = screen.getAllByRole("gridcell").filter((c) => c.getAttribute("aria-selected") === "true")
    expect(selecionadas).toHaveLength(1)
    expect(selecionadas[0]).toHaveTextContent("7")
    expect(screen.getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "DDomingo",
      "SSegunda-feira",
      "TTerça-feira",
      "QQuarta-feira",
      "QQuinta-feira",
      "SSexta-feira",
      "SSábado",
    ])
  })

  it("as setas do cabeçalho trocam de mês sem tirar o foco delas", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2025-10-07" />)

    await abrir(user)
    await user.click(screen.getByRole("button", { name: "Próximo mês" }))
    expect(screen.getByRole("grid", { name: /Novembro de 2025/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Próximo mês" })).toHaveFocus()

    await user.click(screen.getByRole("button", { name: "Mês anterior" }))
    await user.click(screen.getByRole("button", { name: "Mês anterior" }))
    expect(screen.getByRole("grid", { name: /Setembro de 2025/ })).toBeInTheDocument()
  })
})

describe("teclado no calendário", () => {
  it("setas andam o dia, PageUp e PageDown o mês, Shift o ano, Home e End a semana, Enter escolhe", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo inicial="2025-10-07" onValor={onValor} />)
    await abrir(user)

    const focado = () => (document.activeElement as HTMLElement).getAttribute("aria-label")

    await user.keyboard("{ArrowRight}")
    expect(focado()).toBe("8 de outubro de 2025")
    await user.keyboard("{ArrowDown}")
    expect(focado()).toBe("15 de outubro de 2025")
    await user.keyboard("{ArrowLeft}")
    expect(focado()).toBe("14 de outubro de 2025")
    await user.keyboard("{ArrowUp}")
    expect(focado()).toBe("7 de outubro de 2025")

    await user.keyboard("{PageDown}")
    expect(focado()).toBe("7 de novembro de 2025")
    await user.keyboard("{Shift>}{PageUp}{/Shift}")
    expect(focado()).toBe("7 de novembro de 2024")
    await user.keyboard("{Shift>}{PageDown}{/Shift}")
    expect(focado()).toBe("7 de novembro de 2025")
    await user.keyboard("{PageUp}")
    expect(focado()).toBe("7 de outubro de 2025")

    // 07/10/2025 é terça: a semana vai do domingo 05 ao sábado 11.
    await user.keyboard("{Home}")
    expect(focado()).toBe("5 de outubro de 2025")
    await user.keyboard("{End}")
    expect(focado()).toBe("11 de outubro de 2025")

    // Tecla sem papel no calendário não mexe em nada.
    await user.keyboard("a")
    expect(focado()).toBe("11 de outubro de 2025")

    await user.keyboard("{Enter}")
    expect(onValor).toHaveBeenLastCalledWith("2025-10-11")
    expect(calendario()).not.toBeInTheDocument()
  })

  it("a seta que passa do fim do mês abre o mês seguinte", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2025-10-31" />)
    await abrir(user)

    await user.keyboard("{ArrowRight}")

    expect(screen.getByRole("grid", { name: /Novembro de 2025/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "1 de novembro de 2025" })).toHaveFocus()
  })

  it("Alt + seta para baixo abre o calendário pelo campo", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2025-10-07" />)

    await user.click(campo())
    await user.keyboard("{Alt>}{ArrowDown}{/Alt}")

    expect(calendario()).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "7 de outubro de 2025" })).toHaveFocus()
  })

  it("Esc fecha só o calendário, devolve o foco ao campo e não chega à janela em volta", async () => {
    const user = userEvent.setup()
    const naJanela = vi.fn()
    const noDocumento = vi.fn()
    document.addEventListener("keydown", noDocumento)
    renderizar(
      <div onKeyDown={naJanela}>
        <Campo inicial="2025-10-07" />
      </div>,
    )

    await abrir(user)
    await user.keyboard("{Escape}")

    expect(calendario()).not.toBeInTheDocument()
    expect(campo()).toHaveFocus()
    expect(naJanela).not.toHaveBeenCalled()
    expect(noDocumento).not.toHaveBeenCalled()
    document.removeEventListener("keydown", noDocumento)
  })

  it("Esc no campo com o calendário aberto fecha o calendário; fechado, vai para a tela", async () => {
    const user = userEvent.setup()
    const onKeyDown = vi.fn()
    renderizar(<Campo inicial="2025-10-07" onKeyDown={onKeyDown} />)

    await abrir(user)
    act(() => campo().focus())
    await user.keyboard("{Escape}")
    expect(calendario()).not.toBeInTheDocument()
    expect(onKeyDown).not.toHaveBeenCalled()

    await user.keyboard("{Escape}")
    expect(onKeyDown).toHaveBeenCalledWith("Escape")
  })
})

describe("limites", () => {
  it("dias fora do intervalo ficam desabilitados e o teclado não passa deles", async () => {
    const user = userEvent.setup()
    renderizar(<Campo min="2021-04-01" max="2026-12-19" />)
    await abrir(user)

    expect(screen.getByRole("button", { name: "20 de dezembro de 2026" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeDisabled()

    await user.keyboard("{ArrowRight}")
    expect(screen.getByRole("button", { name: "19 de dezembro de 2026, hoje" })).toHaveFocus()
    await user.keyboard("{PageDown}")
    expect(screen.getByRole("button", { name: "19 de dezembro de 2026, hoje" })).toHaveFocus()
  })

  it("no começo do intervalo, o mês anterior fica travado", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2021-04-02" min="2021-04-01" max="2026-12-19" />)
    await abrir(user)

    expect(screen.getByRole("button", { name: "Mês anterior" })).toBeDisabled()
    await user.keyboard("{ArrowLeft}{ArrowLeft}")
    expect(screen.getByRole("button", { name: "1 de abril de 2021" })).toHaveFocus()
  })

  it("o dia de fora que estava no campo abre o calendário no limite mais perto", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2019-05-10" min="2021-04-01" max="2026-12-19" />)
    await abrir(user)

    expect(screen.getByRole("button", { name: "1 de abril de 2021" })).toHaveFocus()
  })

  it("com hoje fora do intervalo, o botão Hoje fica travado", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2030-01-10" min="2030-01-01" />)
    await abrir(user)

    expect(screen.getByRole("button", { name: "Hoje" })).toBeDisabled()
  })

  it("nas visões de mês e de ano, o que está fora do intervalo fica travado", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2021-05-10" min="2021-04-01" max="2026-12-19" />)
    await abrir(user)

    await user.click(screen.getByRole("button", { name: "Maio de 2021. Escolher o mês" }))
    expect(screen.getByRole("button", { name: "Março de 2021" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Abril de 2021" })).toBeEnabled()
    expect(screen.getByRole("button", { name: "Ano anterior" })).toBeDisabled()

    await user.click(screen.getByRole("button", { name: "2021. Escolher o ano" }))
    expect(screen.getByRole("button", { name: "2020" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "2026" })).toBeEnabled()
    expect(screen.getByRole("button", { name: "2027" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Anos anteriores" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Próximos anos" })).toBeDisabled()
  })
})

describe("visões de mês e de ano", () => {
  it("o título leva aos meses, depois aos anos, e a escolha volta aos dias", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo inicial="2025-10-07" onValor={onValor} />)
    await abrir(user)

    await user.click(screen.getByRole("button", { name: "Outubro de 2025. Escolher o mês" }))
    expect(screen.getByRole("button", { name: "Outubro de 2025" })).toHaveAttribute("aria-pressed", "true")
    // O mês de hoje (dezembro de 2026) não aparece em 2025.
    expect(screen.getByRole("button", { name: "Dezembro de 2025" })).toHaveAttribute("aria-pressed", "false")

    await user.click(screen.getByRole("button", { name: "2025. Escolher o ano" }))
    expect(screen.getByText("2016 a 2027")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "2025" })).toHaveAttribute("aria-pressed", "true")

    await user.click(screen.getByRole("button", { name: "Próximos anos" }))
    expect(screen.getByText("2028 a 2039")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Anos anteriores" }))
    await user.click(screen.getByRole("button", { name: "Anos anteriores" }))
    expect(screen.getByText("2004 a 2015")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "2010" }))
    await user.click(screen.getByRole("button", { name: "Próximo ano" }))
    await user.click(screen.getByRole("button", { name: "Ano anterior" }))
    await user.click(screen.getByRole("button", { name: "Março de 2010" }))

    expect(screen.getByRole("grid", { name: /Março de 2010/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "7 de março de 2010" })).toHaveFocus()
    await user.keyboard("{Enter}")
    expect(onValor).toHaveBeenLastCalledWith("2010-03-07")
  })

  it("o dia que não existe no mês escolhido vira o último dia dele", async () => {
    const user = userEvent.setup()
    renderizar(<Campo inicial="2025-10-31" />)
    await abrir(user)

    await user.click(screen.getByRole("button", { name: "Outubro de 2025. Escolher o mês" }))
    await user.click(screen.getByRole("button", { name: "Fevereiro de 2025" }))

    expect(screen.getByRole("button", { name: "28 de fevereiro de 2025" })).toHaveFocus()
  })

  it("o mês de hoje e o ano de hoje ficam destacados", async () => {
    const user = userEvent.setup()
    renderizar(<Campo />)
    await abrir(user)

    await user.click(screen.getByRole("button", { name: "Dezembro de 2026. Escolher o mês" }))
    expect(screen.getByRole("button", { name: "Dezembro de 2026" })).toHaveClass("border-royal")
    await user.click(screen.getByRole("button", { name: "2026. Escolher o ano" }))
    expect(screen.getByRole("button", { name: "2026" })).toHaveClass("border-royal")
  })
})

describe("abrir e fechar", () => {
  it("clicar fora fecha; clicar dentro não", async () => {
    const user = userEvent.setup()
    renderizar(
      <>
        <Campo inicial="2025-10-07" />
        <button type="button">Fora</button>
      </>,
    )

    await abrir(user)
    // Clique na margem do calendário, fora de qualquer botão.
    await user.click(calendario()!)
    expect(calendario()).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Fora" }))
    expect(calendario()).not.toBeInTheDocument()
  })

  it("o foco que sai para outro controle fecha o calendário", async () => {
    const user = userEvent.setup()
    renderizar(
      <>
        <Campo inicial="2025-10-07" />
        <button type="button">Seguinte</button>
      </>,
    )

    await abrir(user)
    const dia = screen.getByRole("button", { name: "7 de outubro de 2025" })
    fireEvent.blur(dia, { relatedTarget: screen.getByRole("button", { name: "Hoje" }) })
    expect(calendario()).toBeInTheDocument()

    fireEvent.blur(dia, { relatedTarget: screen.getByRole("button", { name: "Seguinte" }) })
    expect(calendario()).not.toBeInTheDocument()
  })

  it("o botão do calendário abre e fecha", async () => {
    const user = userEvent.setup()
    renderizar(<Campo />)

    await abrir(user)
    expect(calendario()).toBeInTheDocument()
    await abrir(user)
    expect(calendario()).not.toBeInTheDocument()
  })

  it("abre para baixo; perto do pé da tela, abre para cima; perto da borda direita, encosta nela", async () => {
    const user = userEvent.setup()
    renderizar(<Campo />)
    const ancora = campo().parentElement!
    const caixa = (top: number, left: number) =>
      ({ top, bottom: top + 40, left, right: left + 160, width: 160, height: 40, x: left, y: top }) as DOMRect

    vi.spyOn(ancora, "getBoundingClientRect").mockReturnValue(caixa(100, 50))
    await abrir(user)
    expect(calendario()).toHaveStyle({ top: "144px", left: "50px" })

    vi.spyOn(ancora, "getBoundingClientRect").mockReturnValue(caixa(window.innerHeight - 60, window.innerWidth - 100))
    act(() => {
      window.dispatchEvent(new Event("resize"))
    })
    expect(calendario()).toHaveStyle({ bottom: "64px", left: `${window.innerWidth - 288 - 8}px` })
  })
})

describe("campo de data e hora", () => {
  it("põe o espaço e os dois-pontos e devolve AAAA-MM-DDTHH:mm", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo comHora onValor={onValor} />)

    await user.type(campo(), "071020251430")

    expect(campo()).toHaveValue("07/10/2025 14:30")
    expect(onValor).toHaveBeenLastCalledWith("2025-10-07T14:30")
    expect(campo()).toHaveAttribute("placeholder", "dd/mm/aaaa hh:mm")
  })

  it("a hora que não existe volta como texto", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo comHora onValor={onValor} />)

    await user.type(campo(), "071020252530")

    expect(onValor).toHaveBeenLastCalledWith("07/10/2025 25:30")
  })

  it("escolher o dia mantém a hora que já estava", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo comHora inicial="2025-10-07T14:30" onValor={onValor} />)

    expect(campo()).toHaveValue("07/10/2025 14:30")
    await user.click(screen.getByRole("button", { name: "Abrir calendário da data e hora" }))
    expect(screen.getByRole("dialog", { name: "Calendário da data e hora" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "9 de outubro de 2025" }))

    expect(onValor).toHaveBeenLastCalledWith("2025-10-09T14:30")
    expect(campo()).toHaveFocus()
  })

  it("sem hora, o dia entra e o cursor fica esperando a hora, que não é inventada", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo comHora onValor={onValor} />)

    await user.click(screen.getByRole("button", { name: "Abrir calendário da data e hora" }))
    await user.click(screen.getByRole("button", { name: "10 de dezembro de 2026" }))

    expect(onValor).toHaveBeenLastCalledWith("10/12/2026 ")
    expect(campo()).toHaveFocus()
    expect(campo().selectionStart).toBe(11)

    await user.keyboard("0915")
    expect(onValor).toHaveBeenLastCalledWith("2026-12-10T09:15")
  })

  it("Agora põe a data e a hora de Brasília", async () => {
    const user = userEvent.setup()
    const onValor = vi.fn()
    renderizar(<Campo comHora onValor={onValor} />)

    await user.click(screen.getByRole("button", { name: "Abrir calendário da data e hora" }))
    await user.click(screen.getByRole("button", { name: "Agora" }))

    // 15:00 UTC é meio-dia em Brasília.
    expect(onValor).toHaveBeenLastCalledWith("2026-12-19T12:00")
    expect(campo()).toHaveValue("19/12/2026 12:00")
  })

  it("o texto pela metade com a data completa abre o calendário nela", async () => {
    const user = userEvent.setup()
    renderizar(<Campo comHora inicial="05/03/2024 1" />)

    await user.click(screen.getByRole("button", { name: "Abrir calendário da data e hora" }))

    expect(screen.getByRole("button", { name: "5 de março de 2024" })).toHaveFocus()
  })
})
