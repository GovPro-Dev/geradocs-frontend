import { describe, expect, it } from "vitest"

import {
  anoDe,
  anoForaDoIntervalo,
  diaDaSemana,
  diaDe,
  diaDoCampoDeDataHora,
  diaPorExtenso,
  diasNoMes,
  ehDataHoraISO,
  ehDiaISO,
  foraDoIntervalo,
  horaDoCampoDeDataHora,
  inicioDaPaginaDeAnos,
  limitar,
  mascaraDataBR,
  mascaraDataHoraBR,
  mesDe,
  mesForaDoIntervalo,
  problemaNaDataDigitada,
  problemaNaDataHoraDigitada,
  semanasDoMes,
  somarDias,
  somarMeses,
  textoDoCampoDeData,
  textoDoCampoDeDataHora,
  valorDoCampoDeData,
  valorDoCampoDeDataHora,
} from "./calendario"

describe("diasNoMes e ehDiaISO", () => {
  it("conta os dias de cada mês, com fevereiro dos anos bissextos", () => {
    expect(diasNoMes(2025, 1)).toBe(31)
    expect(diasNoMes(2025, 4)).toBe(30)
    expect(diasNoMes(2025, 2)).toBe(28)
    expect(diasNoMes(2024, 2)).toBe(29)
    // Século não é bissexto, a não ser que divida por 400.
    expect(diasNoMes(1900, 2)).toBe(28)
    expect(diasNoMes(2000, 2)).toBe(29)
  })

  it("aceita só o dia que existe no calendário", () => {
    expect(ehDiaISO("2025-10-07")).toBe(true)
    expect(ehDiaISO("2024-02-29")).toBe(true)
    expect(ehDiaISO("2025-02-29")).toBe(false)
    expect(ehDiaISO("2025-02-31")).toBe(false)
    expect(ehDiaISO("2025-13-01")).toBe(false)
    expect(ehDiaISO("2025-00-10")).toBe(false)
    expect(ehDiaISO("2025-10-00")).toBe(false)
    expect(ehDiaISO("0000-10-07")).toBe(false)
    expect(ehDiaISO("07/10/2025")).toBe(false)
    expect(ehDiaISO("")).toBe(false)
  })

  it("aceita a data e hora com hora de 00:00 a 23:59", () => {
    expect(ehDataHoraISO("2025-10-07T14:30")).toBe(true)
    expect(ehDataHoraISO("2025-10-07T00:00")).toBe(true)
    expect(ehDataHoraISO("2025-10-07T23:59:59")).toBe(true)
    expect(ehDataHoraISO("2025-10-07T24:00")).toBe(false)
    expect(ehDataHoraISO("2025-10-07T12:60")).toBe(false)
    expect(ehDataHoraISO("2025-02-30T12:00")).toBe(false)
    expect(ehDataHoraISO("2025-10-07")).toBe(false)
  })
})

describe("mascaraDataBR", () => {
  it("põe as barras conforme os dígitos chegam", () => {
    expect(mascaraDataBR("")).toBe("")
    expect(mascaraDataBR("0")).toBe("0")
    expect(mascaraDataBR("07")).toBe("07")
    expect(mascaraDataBR("071")).toBe("07/1")
    expect(mascaraDataBR("0710")).toBe("07/10")
    expect(mascaraDataBR("07102")).toBe("07/10/2")
    expect(mascaraDataBR("07102025")).toBe("07/10/2025")
  })

  it("não põe a barra sozinha ao completar a parte, para o Backspace funcionar", () => {
    expect(mascaraDataBR("07/")).toBe("07/")
    expect(mascaraDataBR("07/10/")).toBe("07/10/")
    // O Backspace logo depois da barra fica no dia, sem a barra voltar.
    expect(mascaraDataBR("07")).toBe("07")
  })

  it("completa com zero o dia e o mês de um dígito seguidos de barra", () => {
    expect(mascaraDataBR("7/")).toBe("07/")
    expect(mascaraDataBR("7/3/2025")).toBe("07/03/2025")
    // Zero sozinho não vira "00".
    expect(mascaraDataBR("0/")).toBe("0")
  })

  it("ignora o que sobra: separador repetido, separador no ano, letras e dígitos a mais", () => {
    expect(mascaraDataBR("07//10")).toBe("07/10")
    expect(mascaraDataBR("/07")).toBe("07")
    expect(mascaraDataBR("07/10/20/25")).toBe("07/10/2025")
    expect(mascaraDataBR("07/10/2025 14:30")).toBe("07/10/2025")
    expect(mascaraDataBR("071020251")).toBe("07/10/2025")
    expect(mascaraDataBR("ab07cd10")).toBe("07/10")
  })

  it("põe o espaço e os dois-pontos da hora", () => {
    expect(mascaraDataHoraBR("07102025")).toBe("07/10/2025")
    expect(mascaraDataHoraBR("071020251")).toBe("07/10/2025 1")
    expect(mascaraDataHoraBR("071020251430")).toBe("07/10/2025 14:30")
    expect(mascaraDataHoraBR("07/10/2025 ")).toBe("07/10/2025 ")
    expect(mascaraDataHoraBR("07/10/2025 9:")).toBe("07/10/2025 09:")
    expect(mascaraDataHoraBR("07/10/2025 14:305")).toBe("07/10/2025 14:30")
  })
})

describe("valorDoCampoDeData", () => {
  it("devolve a data ISO quando ela está completa e existe", () => {
    expect(valorDoCampoDeData("07/10/2025")).toBe("2025-10-07")
    expect(valorDoCampoDeData("07102025")).toBe("2025-10-07")
    expect(valorDoCampoDeData("29/02/2024")).toBe("2024-02-29")
  })

  it("devolve vazio para o campo vazio", () => {
    expect(valorDoCampoDeData("")).toBe("")
    expect(valorDoCampoDeData("   ")).toBe("")
  })

  it("devolve o texto quando a data está pela metade ou não existe, e nunca vazio", () => {
    expect(valorDoCampoDeData("07/10/20")).toBe("07/10/20")
    expect(valorDoCampoDeData("31/02/2025")).toBe("31/02/2025")
    expect(valorDoCampoDeData("29/02/2025")).toBe("29/02/2025")
  })

  it("aceita colar a data ISO, e a que não existe volta como texto", () => {
    expect(valorDoCampoDeData("2025-10-07")).toBe("2025-10-07")
    expect(valorDoCampoDeData(" 2025-10-07 ")).toBe("2025-10-07")
    expect(valorDoCampoDeData("2025-02-31")).toBe("31/02/2025")
  })
})

describe("valorDoCampoDeDataHora", () => {
  it("devolve a data e hora local quando estão completas e existem", () => {
    expect(valorDoCampoDeDataHora("07/10/2025 14:30")).toBe("2025-10-07T14:30")
    expect(valorDoCampoDeDataHora("071020251430")).toBe("2025-10-07T14:30")
    expect(valorDoCampoDeDataHora("")).toBe("")
  })

  it("devolve o texto quando falta a hora ou a hora não existe", () => {
    expect(valorDoCampoDeDataHora("07/10/2025")).toBe("07/10/2025")
    // O espaço digitado depois do ano fica: é a deixa para a hora.
    expect(valorDoCampoDeDataHora("07/10/2025 ")).toBe("07/10/2025 ")
    expect(valorDoCampoDeDataHora("07/10/2025 25:00")).toBe("07/10/2025 25:00")
    expect(valorDoCampoDeDataHora("31/02/2025 10:00")).toBe("31/02/2025 10:00")
  })

  it("aceita colar a data e hora ISO, sem os segundos", () => {
    expect(valorDoCampoDeDataHora("2025-10-07T14:30")).toBe("2025-10-07T14:30")
    expect(valorDoCampoDeDataHora("2025-10-07T14:30:59")).toBe("2025-10-07T14:30")
    expect(valorDoCampoDeDataHora("2025-02-31T10:00")).toBe("31/02/2025 10:00")
  })
})

describe("texto exibido", () => {
  it("mostra a data ISO em dd/mm/aaaa e o resto como está", () => {
    expect(textoDoCampoDeData("2025-10-07")).toBe("07/10/2025")
    expect(textoDoCampoDeData("07/10/20")).toBe("07/10/20")
    expect(textoDoCampoDeData("")).toBe("")
  })

  it("mostra a data e hora ISO em dd/mm/aaaa hh:mm e o resto como está", () => {
    expect(textoDoCampoDeDataHora("2025-10-07T14:30")).toBe("07/10/2025 14:30")
    expect(textoDoCampoDeDataHora("07/10/2025 1")).toBe("07/10/2025 1")
  })
})

describe("problemas do que foi digitado", () => {
  it("data vazia ou existente não tem problema", () => {
    expect(problemaNaDataDigitada("")).toBeNull()
    expect(problemaNaDataDigitada("2025-10-07")).toBeNull()
  })

  it("separa a data pela metade da data que não existe", () => {
    expect(problemaNaDataDigitada("07/10/20")).toBe("Data incompleta. Use dd/mm/aaaa.")
    expect(problemaNaDataDigitada("31/02/2025")).toBe("Esta data não existe. Confira o dia e o mês.")
    // A data ISO que não existe, como a de um rascunho antigo, também.
    expect(problemaNaDataDigitada("2026-13-40")).toBe("Esta data não existe. Confira o dia e o mês.")
  })

  it("na data e hora, aceita o instante do servidor e aponta o que falta", () => {
    expect(problemaNaDataHoraDigitada("")).toBeNull()
    expect(problemaNaDataHoraDigitada("2025-10-07T14:30")).toBeNull()
    expect(problemaNaDataHoraDigitada("2025-10-07T17:30:45.123456Z")).toBeNull()
    expect(problemaNaDataHoraDigitada("07/10/2025")).toBe("Data e hora incompletas. Use dd/mm/aaaa hh:mm.")
    expect(problemaNaDataHoraDigitada("31/02/2025 10:00")).toBe("Esta data não existe. Confira o dia e o mês.")
    expect(problemaNaDataHoraDigitada("07/10/2025 25:00")).toBe("Hora inválida. Use de 00:00 a 23:59.")
  })

  it("lê o dia e a hora do campo de data e hora, mesmo pela metade", () => {
    expect(diaDoCampoDeDataHora("2025-10-07T14:30")).toBe("2025-10-07")
    expect(diaDoCampoDeDataHora("2025-02-31T14:30")).toBe("")
    expect(diaDoCampoDeDataHora("07/10/2025 1")).toBe("2025-10-07")
    expect(diaDoCampoDeDataHora("31/02/2025")).toBe("")
    expect(diaDoCampoDeDataHora("07/10")).toBe("")
    expect(horaDoCampoDeDataHora("2025-10-07T14:30")).toBe("14:30")
    expect(horaDoCampoDeDataHora("07/10/2025 09:15")).toBe("09:15")
    expect(horaDoCampoDeDataHora("07/10/2025 29:15")).toBe("")
    expect(horaDoCampoDeDataHora("07/10/2025 1")).toBe("")
  })
})

describe("contas do calendário", () => {
  it("monta o dia ISO com o dia limitado ao fim do mês", () => {
    expect(diaDe(2025, 2, 31)).toBe("2025-02-28")
    expect(diaDe(2025, 10, 7)).toBe("2025-10-07")
    expect(diaDe(99, 1, 1)).toBe("0099-01-01")
    expect(anoDe("2025-10-07")).toBe(2025)
    expect(mesDe("2025-10-07")).toBe(10)
  })

  it("soma dias atravessando mês e ano, inclusive em anos com menos de quatro dígitos", () => {
    expect(somarDias("2025-12-31", 1)).toBe("2026-01-01")
    expect(somarDias("2024-03-01", -1)).toBe("2024-02-29")
    expect(somarDias("2025-10-07", 7)).toBe("2025-10-14")
    expect(somarDias("0050-01-01", -1)).toBe("0049-12-31")
  })

  it("soma meses mantendo o dia ou ficando no último dia do mês", () => {
    expect(somarMeses("2025-01-31", 1)).toBe("2025-02-28")
    expect(somarMeses("2025-12-15", 1)).toBe("2026-01-15")
    expect(somarMeses("2025-01-15", -1)).toBe("2024-12-15")
    expect(somarMeses("2024-02-29", 12)).toBe("2025-02-28")
    expect(somarMeses("2025-03-31", -1)).toBe("2025-02-28")
  })

  it("sabe o dia da semana, com domingo valendo zero", () => {
    expect(diaDaSemana("2025-10-05")).toBe(0)
    expect(diaDaSemana("2025-10-07")).toBe(2)
    expect(diaDaSemana("2025-10-11")).toBe(6)
  })

  it("limita o dia ao intervalo e diz quando ele está fora", () => {
    expect(limitar("2020-01-01", "2021-04-01", "2026-12-19")).toBe("2021-04-01")
    expect(limitar("2030-01-01", "2021-04-01", "2026-12-19")).toBe("2026-12-19")
    expect(limitar("2025-10-07", "2021-04-01", "2026-12-19")).toBe("2025-10-07")
    expect(limitar("2025-10-07")).toBe("2025-10-07")
    expect(foraDoIntervalo("2021-03-31", "2021-04-01")).toBe(true)
    expect(foraDoIntervalo("2021-04-01", "2021-04-01")).toBe(false)
  })

  it("monta as semanas do mês com os dias de fora vazios", () => {
    // Outubro de 2025 começa numa quarta e termina numa sexta.
    const outubro = semanasDoMes(2025, 10)
    expect(outubro).toHaveLength(5)
    expect(outubro[0]).toEqual([null, null, null, "2025-10-01", "2025-10-02", "2025-10-03", "2025-10-04"])
    expect(outubro[4]).toEqual(["2025-10-26", "2025-10-27", "2025-10-28", "2025-10-29", "2025-10-30", "2025-10-31", null])
    // Fevereiro de 2026 começa num domingo e cabe em quatro semanas cheias.
    const fevereiro = semanasDoMes(2026, 2)
    expect(fevereiro).toHaveLength(4)
    expect(fevereiro.flat().every((dia) => dia !== null)).toBe(true)
  })

  it("diz quando o mês ou o ano inteiro fica fora do intervalo", () => {
    expect(mesForaDoIntervalo(2021, 3, "2021-04-01")).toBe(true)
    expect(mesForaDoIntervalo(2021, 4, "2021-04-01")).toBe(false)
    expect(mesForaDoIntervalo(2027, 1, undefined, "2026-12-19")).toBe(true)
    expect(mesForaDoIntervalo(2026, 12, undefined, "2026-12-19")).toBe(false)
    expect(mesForaDoIntervalo(2026, 12)).toBe(false)
    expect(anoForaDoIntervalo(2020, "2021-04-01", "2026-12-19")).toBe(true)
    expect(anoForaDoIntervalo(2021, "2021-04-01", "2026-12-19")).toBe(false)
    expect(anoForaDoIntervalo(2027, "2021-04-01", "2026-12-19")).toBe(true)
    expect(anoForaDoIntervalo(2026, "2021-04-01", "2026-12-19")).toBe(false)
  })

  it("abre a página de doze anos que contém o ano", () => {
    expect(inicioDaPaginaDeAnos(2025)).toBe(2016)
    expect(inicioDaPaginaDeAnos(2016)).toBe(2016)
    expect(inicioDaPaginaDeAnos(2027)).toBe(2016)
    expect(inicioDaPaginaDeAnos(2028)).toBe(2028)
  })

  it("escreve o dia por extenso para o leitor de tela", () => {
    expect(diaPorExtenso("2025-10-07")).toBe("7 de outubro de 2025")
    expect(diaPorExtenso("2026-03-01")).toBe("1 de março de 2026")
  })
})
