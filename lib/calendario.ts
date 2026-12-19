/**
 * O campo de data da plataforma: máscara, leitura e as contas do calendário.
 *
 * O campo nativo (`<input type="date">`) desenha o calendário do sistema, cada
 * navegador de um jeito, e devolve vazio quando a data está pela metade. Este
 * módulo é a parte sem React do campo próprio (`DateInput`/`DateTimeInput`):
 *
 * - **o valor** que o campo devolve continua o do nativo quando a data existe:
 *   "AAAA-MM-DD" (e "AAAA-MM-DDTHH:mm" com hora), para nada mudar no envio;
 * - **o texto pela metade** volta como foi digitado ("07/10/20"), e não vazio.
 *   Vazio quer dizer "sem data", e numa tela onde a data é opcional a pessoa
 *   gravaria sem ela achando que tinha informado. Com o texto, a validação da
 *   tela vê que a data não está completa e segura o envio;
 * - **as contas** são em UTC e sobre o texto ISO: dia de calendário não tem fuso.
 */

/** "AAAA-MM-DD": a data que o campo entrega. */
const DIA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/
/** "AAAA-MM-DDTHH:mm", com segundos opcionais: a data e hora que o campo entrega. */
const DATA_HORA_ISO = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/
/** Qualquer texto que comece por data e hora ISO, com ou sem fuso: o que o servidor manda. */
const INSTANTE_ISO = /^\d{4}-\d{2}-\d{2}T/

const TAMANHOS_DA_DATA = [2, 2, 4]
const SEPARADORES_DA_DATA = ["/", "/"]
const TAMANHOS_DA_DATA_HORA = [2, 2, 4, 2, 2]
const SEPARADORES_DA_DATA_HORA = ["/", "/", " ", ":"]

export const NOMES_DOS_MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const

/** A semana começa no domingo, como no calendário de parede brasileiro. */
export const DIAS_DA_SEMANA = [
  { curto: "D", nome: "Domingo" },
  { curto: "S", nome: "Segunda-feira" },
  { curto: "T", nome: "Terça-feira" },
  { curto: "Q", nome: "Quarta-feira" },
  { curto: "Q", nome: "Quinta-feira" },
  { curto: "S", nome: "Sexta-feira" },
  { curto: "S", nome: "Sábado" },
] as const

const dois = (n: number) => String(n).padStart(2, "0")

function bissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0
}

/** Quantos dias tem o mês (1 a 12) daquele ano. */
export function diasNoMes(ano: number, mes: number): number {
  if (mes === 2) return bissexto(ano) ? 29 : 28
  return [4, 6, 9, 11].includes(mes) ? 30 : 31
}

/** "AAAA-MM-DD" de um dia que existe no calendário: 31/02 e 29/02/2025 não passam. */
export function ehDiaISO(valor: string): boolean {
  const partes = DIA_ISO.exec(valor)
  if (!partes) return false
  const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])]
  return ano >= 1 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasNoMes(ano, mes)
}

function horaValida(hora: string, minuto: string): boolean {
  return Number(hora) <= 23 && Number(minuto) <= 59
}

/** "AAAA-MM-DDTHH:mm" de um dia que existe e de uma hora entre 00:00 e 23:59. */
export function ehDataHoraISO(valor: string): boolean {
  const partes = DATA_HORA_ISO.exec(valor)
  return partes !== null && ehDiaISO(partes[1]!) && horaValida(partes[2]!, partes[3]!)
}

/**
 * Põe barras (e o espaço e os dois-pontos da hora) enquanto a pessoa digita.
 *
 * O separador só aparece quando a parte seguinte começou ou quando a pessoa
 * o digitou: se ele aparecesse sozinho ao completar o dia, o Backspace logo
 * depois o apagaria e a máscara o poria de volta, e o campo pareceria travado.
 * Um dia ou mês de um dígito seguido de barra ganha o zero ("7/" vira "07/").
 */
function mascarar(texto: string, tamanhos: number[], separadores: string[]): string {
  const partes = tamanhos.map(() => "")
  let atual = 0
  for (const caractere of texto) {
    // Os índices nunca passam do último: `atual` só avança antes dele.
    const tamanho = tamanhos[atual]!
    const parte = partes[atual]!
    if (caractere >= "0" && caractere <= "9") {
      if (parte.length === tamanho) {
        if (atual === tamanhos.length - 1) break
        atual += 1
      }
      partes[atual] += caractere
      continue
    }
    // Separador digitado: fecha a parte atual, se houver o que fechar.
    if (parte === "" || atual === tamanhos.length - 1) continue
    if (parte.length < tamanho) {
      if (tamanho !== 2 || parte === "0") continue
      partes[atual] = parte.padStart(2, "0")
    }
    atual += 1
  }
  let saida = partes[0]!
  for (let i = 1; i <= atual; i += 1) saida += separadores[i - 1]! + partes[i]!
  return saida
}

/** "07102025" ou "7/10/2025" → "07/10/2025", aos poucos, como a pessoa digita. */
export function mascaraDataBR(texto: string): string {
  return mascarar(texto, TAMANHOS_DA_DATA, SEPARADORES_DA_DATA)
}

/** O mesmo com a hora: "071020251430" → "07/10/2025 14:30". */
export function mascaraDataHoraBR(texto: string): string {
  return mascarar(texto, TAMANHOS_DA_DATA_HORA, SEPARADORES_DA_DATA_HORA)
}

/** "AAAA-MM-DD" → "DD/MM/AAAA". */
function diaParaBR(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
}

/** "DD/MM/AAAA" → "AAAA-MM-DD", sem conferir se o dia existe. */
function brParaDia(br: string): string {
  return `${br.slice(6, 10)}-${br.slice(3, 5)}-${br.slice(0, 2)}`
}

/**
 * O valor que o campo de data devolve para o texto digitado: vazio, a data ISO
 * quando ela está completa e existe, ou o texto mascarado quando não.
 *
 * Aceita colar a data no formato ISO ("2025-10-07"), que é como ela sai de
 * planilhas e sistemas.
 */
export function valorDoCampoDeData(texto: string): string {
  const limpo = texto.trim()
  if (limpo === "") return ""
  if (DIA_ISO.test(limpo)) return ehDiaISO(limpo) ? limpo : diaParaBR(limpo)
  const mascarado = mascaraDataBR(texto)
  if (mascarado.length === 10) {
    const iso = brParaDia(mascarado)
    if (ehDiaISO(iso)) return iso
  }
  return mascarado
}

/** O mesmo para data e hora: vazio, "AAAA-MM-DDTHH:mm" ou o texto mascarado. */
export function valorDoCampoDeDataHora(texto: string): string {
  const limpo = texto.trim()
  if (limpo === "") return ""
  const iso = DATA_HORA_ISO.exec(limpo)
  if (iso) {
    const local = `${iso[1]}T${iso[2]}:${iso[3]}`
    return ehDataHoraISO(local) ? local : `${diaParaBR(iso[1]!)} ${iso[2]}:${iso[3]}`
  }
  // A máscara recebe o texto sem o corte do fim: o espaço digitado depois do
  // ano é o separador da hora, e cortá-lo faria o campo engolir a tecla.
  const mascarado = mascaraDataHoraBR(texto)
  if (mascarado.length === 16) {
    const local = `${brParaDia(mascarado.slice(0, 10))}T${mascarado.slice(11)}`
    if (ehDataHoraISO(local)) return local
  }
  return mascarado
}

/** O texto que o campo mostra para o valor: a data ISO em "DD/MM/AAAA"; o resto como está. */
export function textoDoCampoDeData(valor: string): string {
  return DIA_ISO.test(valor) ? diaParaBR(valor) : valor
}

/** O mesmo com a hora: "AAAA-MM-DDTHH:mm" → "DD/MM/AAAA HH:mm". */
export function textoDoCampoDeDataHora(valor: string): string {
  const iso = DATA_HORA_ISO.exec(valor)
  return iso ? `${diaParaBR(iso[1]!)} ${iso[2]}:${iso[3]}` : valor
}

/**
 * O que há de errado com o que foi digitado no campo de data, ou `null` quando
 * está vazio ou é uma data que existe. Se a data cabe no prazo da tela é outra
 * conta, e cada tela a faz.
 */
export function problemaNaDataDigitada(valor: string): string | null {
  if (valor === "" || ehDiaISO(valor)) return null
  return /^(\d{2}\/\d{2}\/\d{4}|\d{4}-\d{2}-\d{2})$/.test(valor)
    ? "Esta data não existe. Confira o dia e o mês."
    : "Data incompleta. Use dd/mm/aaaa."
}

/**
 * O mesmo para data e hora. O instante que veio do servidor ("...Z") conta
 * como data, porque é o que a coleta já gravada traz até a pessoa mexer.
 */
export function problemaNaDataHoraDigitada(valor: string): string | null {
  if (valor === "" || INSTANTE_ISO.test(valor)) return null
  const completo = /^(\d{2}\/\d{2}\/\d{4}) (\d{2}):(\d{2})$/.exec(valor)
  if (!completo) return "Data e hora incompletas. Use dd/mm/aaaa hh:mm."
  if (!ehDiaISO(brParaDia(completo[1]!))) return "Esta data não existe. Confira o dia e o mês."
  return "Hora inválida. Use de 00:00 a 23:59."
}

/**
 * A data já escolhida no texto do campo de data e hora, para o calendário abrir
 * nela: "AAAA-MM-DD" ou vazio. Vale também para o texto pela metade, quando a
 * data está completa e só falta a hora.
 */
export function diaDoCampoDeDataHora(valor: string): string {
  const iso = DATA_HORA_ISO.exec(valor)
  if (iso) return ehDiaISO(iso[1]!) ? iso[1]! : ""
  const br = /^(\d{2}\/\d{2}\/\d{4})/.exec(valor)
  if (!br) return ""
  const dia = brParaDia(br[1]!)
  return ehDiaISO(dia) ? dia : ""
}

/** A hora "HH:mm" do valor do campo de data e hora, ou vazio quando ainda não há. */
export function horaDoCampoDeDataHora(valor: string): string {
  const iso = DATA_HORA_ISO.exec(valor)
  if (iso) return `${iso[2]}:${iso[3]}`
  const br = /^\d{2}\/\d{2}\/\d{4} (\d{2}):(\d{2})$/.exec(valor)
  return br && horaValida(br[1]!, br[2]!) ? `${br[1]}:${br[2]}` : ""
}

/* ─── Contas do calendário ──────────────────────────────────────────────── */

function paraData(iso: string): Date {
  const data = new Date(0)
  data.setUTCFullYear(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
  return data
}

function paraISO(data: Date): string {
  return `${String(data.getUTCFullYear()).padStart(4, "0")}-${dois(data.getUTCMonth() + 1)}-${dois(data.getUTCDate())}`
}

/** O dia ISO de ano e mês (1 a 12), com o dia limitado ao último do mês. */
export function diaDe(ano: number, mes: number, dia: number): string {
  return `${String(ano).padStart(4, "0")}-${dois(mes)}-${dois(Math.min(dia, diasNoMes(ano, mes)))}`
}

export function anoDe(iso: string): number {
  return Number(iso.slice(0, 4))
}

/** O mês de 1 a 12. */
export function mesDe(iso: string): number {
  return Number(iso.slice(5, 7))
}

export function somarDias(iso: string, dias: number): string {
  const data = paraData(iso)
  data.setUTCDate(data.getUTCDate() + dias)
  return paraISO(data)
}

/** Soma meses mantendo o dia, ou o último do mês quando ele não existe (31/01 + 1 → 28/02). */
export function somarMeses(iso: string, meses: number): string {
  const total = anoDe(iso) * 12 + mesDe(iso) - 1 + meses
  return diaDe(Math.floor(total / 12), (total % 12) + 1, Number(iso.slice(8, 10)))
}

/** 0 = domingo. */
export function diaDaSemana(iso: string): number {
  return paraData(iso).getUTCDay()
}

/** Leva o dia para dentro do intervalo; sem limites, devolve o próprio dia. */
export function limitar(iso: string, minimo?: string, maximo?: string): string {
  if (minimo && iso < minimo) return minimo
  if (maximo && iso > maximo) return maximo
  return iso
}

export function foraDoIntervalo(iso: string, minimo?: string, maximo?: string): boolean {
  return limitar(iso, minimo, maximo) !== iso
}

/**
 * As semanas do mês, de domingo a sábado. Os dias de fora do mês são `null`:
 * a grade mostra só o mês aberto, e a navegação pelo teclado troca de mês
 * quando passa da borda.
 */
export function semanasDoMes(ano: number, mes: number): Array<Array<string | null>> {
  const primeiro = diaDe(ano, mes, 1)
  const total = diasNoMes(ano, mes)
  const celulas: Array<string | null> = Array.from({ length: diaDaSemana(primeiro) }, () => null)
  for (let dia = 1; dia <= total; dia += 1) celulas.push(diaDe(ano, mes, dia))
  while (celulas.length % 7 !== 0) celulas.push(null)
  const semanas: Array<Array<string | null>> = []
  for (let i = 0; i < celulas.length; i += 7) semanas.push(celulas.slice(i, i + 7))
  return semanas
}

/** O mês todo fica fora do intervalo? Serve para desabilitar mês e seta de navegação. */
export function mesForaDoIntervalo(ano: number, mes: number, minimo?: string, maximo?: string): boolean {
  return (minimo !== undefined && diaDe(ano, mes, 31) < minimo) || (maximo !== undefined && diaDe(ano, mes, 1) > maximo)
}

/** O ano todo fica fora do intervalo? */
export function anoForaDoIntervalo(ano: number, minimo?: string, maximo?: string): boolean {
  return mesForaDoIntervalo(ano, 12, minimo, undefined) || mesForaDoIntervalo(ano, 1, undefined, maximo)
}

/** O primeiro ano da página de doze anos que contém o ano. */
export function inicioDaPaginaDeAnos(ano: number): number {
  return ano - (((ano % 12) + 12) % 12)
}

/** "7 de outubro de 2025": o nome do dia para o leitor de tela. */
export function diaPorExtenso(iso: string): string {
  return `${Number(iso.slice(8, 10))} de ${NOMES_DOS_MESES[mesDe(iso) - 1]!.toLowerCase()} de ${anoDe(iso)}`
}
