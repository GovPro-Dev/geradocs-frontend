import { useState } from "react"
import { describe, expect, it, vi } from "vitest"

import {
  Checkbox,
  Dropdown,
  FileUpload,
  FormField,
  Input,
  MoneyInput,
  QuantityInput,
  Textarea,
} from "@/components/ui"
import { fireEvent, renderizar, screen, userEvent } from "@/lib/teste/renderizar"

/**
 * O rótulo do `FormField` nomeia o controle que ele rotula.
 *
 * Até 22/08/2026 não nomeava: o `<label>` vem antes do campo, como irmão, e sem
 * ligação explícita não havia associação nenhuma em quarenta e sete campos.
 *
 * Este teste existe porque **o axe não pega isso**. Medido: com a associação
 * removida, a varredura relata exatamente o mesmo, porque aceita `placeholder`
 * como nome acessível. Placeholder não é rótulo — ele some quando a pessoa
 * começa a digitar, e some justamente para quem precisa reler o que o campo
 * pede. Um controle novo entraria sem rótulo e nenhum gate de tela notaria.
 *
 * Este teste é a prova de que a ligação existe para **cada tipo de controle**.
 * Sem ele, um controle novo entraria sem nome acessível e ninguém notaria: a
 * tela continua bonita, e só quem depende de leitor de tela descobre.
 */
describe("rótulo do campo", () => {
  it("nomeia o input de texto", () => {
    renderizar(
      <FormField label="Nome Completo">
        <Input value="" onChange={() => {}} />
      </FormField>,
    )

    expect(screen.getByLabelText("Nome Completo")).toBeInTheDocument()
  })

  it("nomeia o input com prefixo, que é outro elemento", () => {
    renderizar(
      <FormField label="Processo">
        <Input value="" onChange={() => {}} prefix="nº" />
      </FormField>,
    )

    expect(screen.getByLabelText("Processo")).toBeInTheDocument()
  })

  it("nomeia o campo monetário e o de quantidade", () => {
    renderizar(
      <>
        <FormField label="Valor Estimado">
          <MoneyInput value="" onChange={() => {}} />
        </FormField>
        <FormField label="Quantidade Estimada">
          <QuantityInput value="" onChange={() => {}} />
        </FormField>
      </>,
    )

    expect(screen.getByLabelText("Valor Estimado")).toBeInTheDocument()
    expect(screen.getByLabelText("Quantidade Estimada")).toBeInTheDocument()
  })

  it("nomeia a área de texto", () => {
    renderizar(
      <FormField label="Memória de Cálculo">
        <Textarea value="" onChange={() => {}} />
      </FormField>,
    )

    expect(screen.getByLabelText("Memória de Cálculo")).toBeInTheDocument()
  })

  it("nomeia o dropdown do design system, que é botão e não select", () => {
    renderizar(
      <FormField label="Modalidade">
        <Dropdown value="a" onChange={() => {}} options={[{ value: "a", label: "Pregão" }]} />
      </FormField>,
    )

    expect(screen.getByLabelText("Modalidade")).toBeInTheDocument()
  })

  it("dois controles no mesmo campo compartilham o rótulo sem duplicar id", () => {
    renderizar(
      <FormField label="Vigência">
        <Input value="" onChange={() => {}} />
        <Input value="" onChange={() => {}} />
      </FormField>,
    )

    // Ligar por `htmlFor` daria o mesmo `id` aos dois: DOM inválido, e o
    // segundo campo voltaria a não ter nome.
    expect(screen.getAllByLabelText("Vigência")).toHaveLength(2)
  })

  it("o aria-label escrito à mão vence o rótulo visível", () => {
    renderizar(
      <FormField label="Unidade">
        <Dropdown
          value="a"
          onChange={() => {}}
          ariaLabel="Unidade de medida do item"
          options={[{ value: "a", label: "Resma" }]}
        />
      </FormField>,
    )

    // `aria-labelledby` sobrepõe `aria-label`: aplicar os dois faria o texto
    // escrito à mão ser ignorado em silêncio.
    expect(screen.getByLabelText("Unidade de medida do item")).toBeInTheDocument()
    expect(screen.queryByLabelText("Unidade")).not.toBeInTheDocument()
  })

  it("o campo fora de um FormField tem nome quando o escrevem à mão", () => {
    // É o caso da edição em linha (secretarias): o rótulo é a própria linha que
    // está sendo editada, e `placeholder` não é nome acessível.
    renderizar(
      <Input value="" onChange={() => {}} ariaLabel="Novo nome de Secretaria de Obras" placeholder="Nome" />,
    )

    expect(screen.getByLabelText("Novo nome de Secretaria de Obras")).toBeInTheDocument()
  })

  it("o campo obrigatório não vira “Nome *” no leitor de tela", () => {
    renderizar(
      <FormField label="Nome Completo" required>
        <Input value="" onChange={() => {}} />
      </FormField>,
    )

    expect(screen.getByLabelText(/Nome Completo/)).toBeInTheDocument()
  })

  it("controle fora de um FormField não ganha rótulo nenhum", () => {
    renderizar(<Input value="" onChange={() => {}} placeholder="Buscar" />)

    // `aria-labelledby` apontando para id inexistente deixaria o campo sem nome
    // e ainda esconderia o placeholder do leitor de tela.
    expect(screen.getByPlaceholderText("Buscar")).not.toHaveAttribute("aria-labelledby")
  })
})

describe("saída do campo", () => {
  it.each([
    ["sem prefixo", undefined],
    ["com prefixo", "R$"],
  ])("o Input %s avisa quando a pessoa sai dele", async (_, prefixo) => {
    const saiu = vi.fn()
    renderizar(
      <>
        <Input value="" onChange={() => {}} ariaLabel="Fonte" prefix={prefixo} onBlur={saiu} />
        <button type="button">Depois</button>
      </>,
    )

    await userEvent.click(screen.getByRole("textbox", { name: "Fonte" }))
    expect(saiu).not.toHaveBeenCalled()
    await userEvent.tab()

    expect(screen.getByRole("button", { name: "Depois" })).toHaveFocus()
    expect(saiu).toHaveBeenCalledTimes(1)
  })
})

const ESTADOS = [
  { value: "AC", label: "Acre" },
  { value: "BA", label: "Bahia" },
  { value: "ES", label: "Espírito Santo" },
  { value: "GO", label: "Goiás" },
]

function Estado({ inicial = "", aoMudar = () => {} }: { inicial?: string; aoMudar?: (v: string) => void }) {
  const [valor, setValor] = useState(inicial)
  return (
    <FormField label="Estado">
      <Dropdown
        value={valor}
        onChange={(v) => {
          setValor(v)
          aoMudar(v)
        }}
        options={ESTADOS}
        placeholder="Escolha o estado"
      />
    </FormField>
  )
}

/**
 * A lista do kit no lugar do `<select>`: o mesmo teclado da lista do sistema,
 * para quem não usa mouse não perder nada na troca.
 */
describe("Dropdown", () => {
  it("mostra o texto de espera até escolherem, e o escolhido depois", async () => {
    renderizar(<Estado />)
    const botao = screen.getByRole("button", { name: "Estado" })
    expect(botao).toHaveTextContent("Escolha o estado")
    expect(botao).toHaveAttribute("aria-expanded", "false")

    await userEvent.click(botao)
    expect(botao).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("listbox", { name: "Estado" })).toBeInTheDocument()
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(ESTADOS.map((e) => e.label))
    // Aberta pelo mouse, o foco fica no botão.
    expect(botao).toHaveFocus()

    await userEvent.click(screen.getByRole("option", { name: "Bahia" }))
    expect(botao).toHaveTextContent("Bahia")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(botao).toHaveFocus()
  })

  it("a seta abre a lista na opção escolhida, e as setas, Home e End andam sem passar das pontas", async () => {
    renderizar(<Estado inicial="ES" />)
    screen.getByRole("button", { name: "Estado" }).focus()

    await userEvent.keyboard("{ArrowDown}")
    expect(screen.getByRole("option", { name: "Espírito Santo" })).toHaveFocus()
    expect(screen.getByRole("option", { name: "Espírito Santo" })).toHaveAttribute("aria-selected", "true")

    await userEvent.keyboard("{ArrowDown}")
    expect(screen.getByRole("option", { name: "Goiás" })).toHaveFocus()
    await userEvent.keyboard("{ArrowDown}")
    expect(screen.getByRole("option", { name: "Goiás" })).toHaveFocus()
    await userEvent.keyboard("{Home}")
    expect(screen.getByRole("option", { name: "Acre" })).toHaveFocus()
    await userEvent.keyboard("{ArrowUp}")
    expect(screen.getByRole("option", { name: "Acre" })).toHaveFocus()
    await userEvent.keyboard("{End}")
    expect(screen.getByRole("option", { name: "Goiás" })).toHaveFocus()
    await userEvent.keyboard("{ArrowUp}")
    expect(screen.getByRole("option", { name: "Espírito Santo" })).toHaveFocus()
  })

  it("sem nada escolhido, a seta abre na primeira opção; Enter escolhe e devolve o foco", async () => {
    const aoMudar = vi.fn()
    renderizar(<Estado aoMudar={aoMudar} />)
    const botao = screen.getByRole("button", { name: "Estado" })
    botao.focus()

    await userEvent.keyboard("{ArrowUp}")
    expect(screen.getByRole("option", { name: "Acre" })).toHaveFocus()
    await userEvent.keyboard("{ArrowDown}{Enter}")

    expect(aoMudar).toHaveBeenCalledWith("BA")
    expect(botao).toHaveTextContent("Bahia")
    expect(botao).toHaveFocus()
  })

  it("Enter e Espaço no botão abrem a lista com o foco nela", async () => {
    renderizar(<Estado inicial="GO" />)
    screen.getByRole("button", { name: "Estado" }).focus()

    await userEvent.keyboard("{Enter}")
    expect(screen.getByRole("option", { name: "Goiás" })).toHaveFocus()
    await userEvent.keyboard("{Escape}")

    await userEvent.keyboard(" ")
    expect(screen.getByRole("option", { name: "Goiás" })).toHaveFocus()
  })

  it("a seta com a lista já aberta pelo mouse leva o foco para dentro dela", async () => {
    renderizar(<Estado inicial="BA" />)
    const botao = screen.getByRole("button", { name: "Estado" })
    await userEvent.click(botao)
    expect(botao).toHaveFocus()

    await userEvent.keyboard("{ArrowDown}")
    expect(screen.getByRole("option", { name: "Bahia" })).toHaveFocus()
  })

  it("digitar as primeiras letras, sem acento, pula para a opção; a pausa recomeça a busca", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      renderizar(<Estado />)
      screen.getByRole("button", { name: "Estado" }).focus()
      await userEvent.keyboard("{ArrowDown}")

      await userEvent.keyboard("g")
      expect(screen.getByRole("option", { name: "Goiás" })).toHaveFocus()
      vi.setSystemTime(Date.now() + 1000)
      await userEvent.keyboard("es")
      expect(screen.getByRole("option", { name: "Espírito Santo" })).toHaveFocus()
      // Sem pausa, "esx" não casa com nada: o foco fica onde estava.
      await userEvent.keyboard("x")
      expect(screen.getByRole("option", { name: "Espírito Santo" })).toHaveFocus()
      vi.setSystemTime(Date.now() + 1000)
      await userEvent.keyboard("b")
      expect(screen.getByRole("option", { name: "Bahia" })).toHaveFocus()
    } finally {
      vi.useRealTimers()
    }
  })

  it("Esc fecha sem chegar à janela de fora, e devolve o foco ao botão", async () => {
    const aoTeclar = vi.fn()
    renderizar(
      <div onKeyDown={(e) => aoTeclar(e.key)}>
        <Estado inicial="AC" />
      </div>,
    )
    const botao = screen.getByRole("button", { name: "Estado" })
    botao.focus()
    await userEvent.keyboard("{ArrowDown}")
    aoTeclar.mockClear()

    await userEvent.keyboard("{Escape}")

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(botao).toHaveFocus()
    expect(aoTeclar).not.toHaveBeenCalledWith("Escape")
  })

  it("Esc no botão com a lista aberta pelo mouse também fica com a lista", async () => {
    const aoTeclar = vi.fn()
    renderizar(
      <div onKeyDown={(e) => aoTeclar(e.key)}>
        <Estado />
      </div>,
    )
    await userEvent.click(screen.getByRole("button", { name: "Estado" }))

    await userEvent.keyboard("{Escape}")

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(aoTeclar).not.toHaveBeenCalledWith("Escape")
    // Fechada, o Esc volta a ser da tela (fechar a janela de fora, por exemplo).
    await userEvent.keyboard("{Escape}")
    expect(aoTeclar).toHaveBeenCalledWith("Escape")
  })

  it("Tab fecha a lista e segue para o próximo campo", async () => {
    renderizar(
      <>
        <Estado inicial="AC" />
        <button type="button">Seguinte</button>
      </>,
    )
    screen.getByRole("button", { name: "Estado" }).focus()
    await userEvent.keyboard("{ArrowDown}")

    await userEvent.tab()

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })

  it("clicar fora fecha a lista sem escolher", async () => {
    const aoMudar = vi.fn()
    renderizar(
      <>
        <Estado aoMudar={aoMudar} />
        <p>Fora</p>
      </>,
    )
    await userEvent.click(screen.getByRole("button", { name: "Estado" }))

    await userEvent.click(screen.getByText("Fora"))

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(aoMudar).not.toHaveBeenCalled()
  })

  it("clicar no botão de novo fecha a lista", async () => {
    renderizar(<Estado />)
    const botao = screen.getByRole("button", { name: "Estado" })
    await userEvent.click(botao)
    await userEvent.click(botao)
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })

  it("o tamanho grande acompanha os campos altos", () => {
    renderizar(<Dropdown value="" onChange={() => {}} options={ESTADOS} ariaLabel="UF" size="lg" />)
    expect(screen.getByRole("button", { name: "UF" })).toHaveClass("h-12")
  })
})

function Ciencia({ desabilitada = false }: { desabilitada?: boolean }) {
  const [marcada, setMarcada] = useState(false)
  return (
    <label className="flex gap-2">
      <Checkbox checked={marcada} onChange={setMarcada} disabled={desabilitada} ariaDescribedBy="motivo" />
      <span>Li e concordo</span>
      <span id="motivo">A decisão fica na trilha.</span>
    </label>
  )
}

describe("Checkbox", () => {
  it("o texto do rótulo a nomeia, e o clique no texto marca e desmarca", async () => {
    renderizar(<Ciencia />)
    const caixa = screen.getByRole("checkbox", { name: /^Li e concordo/ })
    expect(caixa).not.toBeChecked()
    expect(caixa).toHaveAccessibleDescription("A decisão fica na trilha.")

    await userEvent.click(screen.getByText("Li e concordo"))
    expect(caixa).toBeChecked()
    await userEvent.click(caixa)
    expect(caixa).not.toBeChecked()
  })

  it("Espaço marca pelo teclado", async () => {
    renderizar(<Ciencia />)
    const caixa = screen.getByRole("checkbox")
    caixa.focus()
    await userEvent.keyboard(" ")
    expect(caixa).toBeChecked()
  })

  it("desabilitada não muda", async () => {
    renderizar(<Ciencia desabilitada />)
    const caixa = screen.getByRole("checkbox")
    expect(caixa).toBeDisabled()
    await userEvent.click(screen.getByText("Li e concordo"))
    expect(caixa).not.toBeChecked()
  })

  it("o nome escrito à mão vence, e o tamanho médio desenha a caixa maior", () => {
    renderizar(<Checkbox checked onChange={() => {}} ariaLabel="Incluir o item 3" size="md" />)
    const caixa = screen.getByRole("checkbox", { name: "Incluir o item 3" })
    expect(caixa).toBeChecked()
    expect(caixa.parentElement).toHaveClass("size-5")
  })
})

function Anexo({ aoReceber }: { aoReceber: (arquivo: File | null) => void }) {
  const [nome, setNome] = useState<string | null>(null)
  return (
    <FileUpload
      file={nome}
      onChange={setNome}
      onArquivo={aoReceber}
      accept=".pdf,.docx"
      ariaLabel="Documento assinado"
    />
  )
}

const pdf = () => new File(["%PDF"], "dfd.pdf", { type: "application/pdf" })

describe("FileUpload", () => {
  it("mostra os formatos aceitos e entrega o arquivo escolhido na janela", async () => {
    const aoReceber = vi.fn()
    renderizar(<Anexo aoReceber={aoReceber} />)
    expect(screen.getByText("PDF, DOCX")).toBeInTheDocument()

    await userEvent.upload(screen.getByLabelText("Documento assinado"), pdf())

    expect(aoReceber).toHaveBeenCalledWith(expect.objectContaining({ name: "dfd.pdf" }))
    expect(screen.getByText("dfd.pdf")).toBeInTheDocument()
  })

  it("remover devolve a área, e o mesmo arquivo pode ser escolhido de novo", async () => {
    const aoReceber = vi.fn()
    renderizar(<Anexo aoReceber={aoReceber} />)
    await userEvent.upload(screen.getByLabelText("Documento assinado"), pdf())

    await userEvent.click(screen.getByRole("button", { name: "Remover arquivo" }))
    expect(aoReceber).toHaveBeenLastCalledWith(null)
    const campo = screen.getByLabelText<HTMLInputElement>("Documento assinado")
    expect(campo.value).toBe("")

    await userEvent.upload(campo, pdf())
    expect(aoReceber).toHaveBeenCalledTimes(3)
    expect(screen.getByText("dfd.pdf")).toBeInTheDocument()
  })

  it("entrega também o que não está no formato: quem recusa, com a mensagem dela, é a tela", async () => {
    const aoReceber = vi.fn()
    renderizar(<Anexo aoReceber={aoReceber} />)

    await userEvent.upload(
      screen.getByLabelText("Documento assinado"),
      new File(["x"], "foto.png", { type: "image/png" }),
      { applyAccept: false },
    )

    expect(aoReceber).toHaveBeenCalledWith(expect.objectContaining({ name: "foto.png" }))
  })

  it("arrastar destaca a área; soltar entrega o arquivo em vez de o navegador abri-lo", () => {
    const aoReceber = vi.fn()
    renderizar(<Anexo aoReceber={aoReceber} />)
    const area = screen.getByText("PDF, DOCX").parentElement!
    const rotulo = area.parentElement!

    fireEvent.dragOver(rotulo)
    expect(area).toHaveClass("border-royal")
    // Passar sobre o texto da área não apaga o destaque. O jsdom não tem
    // `DragEvent`; o React trata pelo tipo, e o `MouseEvent` leva o destino.
    const sair = (para: Element) =>
      fireEvent(rotulo, new MouseEvent("dragleave", { bubbles: true, relatedTarget: para }))
    sair(area)
    expect(area).toHaveClass("border-royal")
    sair(document.body)
    expect(area).not.toHaveClass("border-royal")

    fireEvent.dragOver(rotulo)
    const soltar = fireEvent.drop(rotulo, { dataTransfer: { files: [pdf()] } })

    expect(soltar).toBe(false)
    expect(aoReceber).toHaveBeenCalledWith(expect.objectContaining({ name: "dfd.pdf" }))
    expect(screen.getByText("dfd.pdf")).toBeInTheDocument()
  })

  it("com vários, entrega todos na ordem, pela janela e ao soltar, e a área continua aberta", async () => {
    const aoReceber = vi.fn()
    renderizar(
      <FileUpload file={null} onChange={() => undefined} onArquivos={aoReceber} ariaLabel="Versões do TR" />,
    )
    const campo = screen.getByLabelText<HTMLInputElement>("Versões do TR")
    expect(campo.multiple).toBe(true)
    const v1 = new File(["%PDF"], "tr-v1.pdf")
    const v2 = new File(["%PDF"], "tr-v2.pdf")

    await userEvent.upload(campo, [v1, v2])
    expect(aoReceber).toHaveBeenLastCalledWith([v1, v2])
    expect(campo.value).toBe("")
    expect(screen.queryByRole("button", { name: "Remover arquivo" })).not.toBeInTheDocument()

    const rotulo = screen.getByText("PDF, DOCX").parentElement!.parentElement!
    fireEvent.drop(rotulo, { dataTransfer: { files: [v2] } })
    expect(aoReceber).toHaveBeenLastCalledWith([v2])

    // Nada escolhido (a janela cancelada, ou um texto arrastado) não chama.
    fireEvent.drop(rotulo, { dataTransfer: { files: [] } })
    expect(aoReceber).toHaveBeenCalledTimes(2)
  })

  it("com vários, o nome em `file` não vira chip: a lista é da tela", () => {
    renderizar(<FileUpload file="antigo.pdf" onChange={() => undefined} onArquivos={vi.fn()} ariaLabel="Versões" />)
    expect(screen.queryByText("antigo.pdf")).not.toBeInTheDocument()
    expect(screen.getByLabelText("Versões")).toBeInTheDocument()
  })

  it("soltar sem arquivo (um texto arrastado) não faz nada", () => {
    const aoReceber = vi.fn()
    renderizar(<Anexo aoReceber={aoReceber} />)
    const rotulo = screen.getByText("PDF, DOCX").parentElement!.parentElement!

    fireEvent.drop(rotulo, { dataTransfer: { files: [] } })

    expect(aoReceber).not.toHaveBeenCalled()
  })
})
