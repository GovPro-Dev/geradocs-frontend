import type { EncargosSociais, FontePublicada, TipoDaFontePublicada } from "@/lib/api/procurement-client"
import { FONTE_DE_MIDIA_OU_SITIO, FONTE_DE_TABELA } from "@/lib/dominio/fontes-de-preco"
import { UFS_DA_BUSCA } from "@/lib/dominio/busca-de-precos"

/**
 * O registro guiado do preço publicado (§176; ADR-161 do back-end): tabela de referência, sítio eletrônico ou
 * mídia especializada (Art. 23, § 1º, III, Lei 14.133/21).
 *
 * <p>SINAPI e SICRO não têm consulta aberta para sistemas. A tela pede o que permite achar o preço de novo na
 * fonte, e o servidor da API confere e escreve o nome dela.
 */

/** O que o formulário guarda enquanto a pessoa digita. O mês fica como ela o escreve: "11/2026". */
export interface FormularioDaFonte {
  tipo: TipoDaFontePublicada | ""
  nome: string
  codigo: string
  uf: string
  mes: string
  encargos: EncargosSociais | ""
  endereco: string
}

export const FONTE_EM_BRANCO: FormularioDaFonte = {
  tipo: "",
  nome: "",
  codigo: "",
  uf: "",
  mes: "",
  encargos: "",
  endereco: "",
}

const TABELAS: { value: TipoDaFontePublicada; label: string }[] = [
  { value: "SINAPI", label: "SINAPI" },
  { value: "SICRO", label: "SICRO" },
  { value: "FEDERAL_TABLE", label: "Outra tabela federal" },
]

const PUBLICACOES: { value: TipoDaFontePublicada; label: string }[] = [
  { value: "WEBSITE", label: "Sítio eletrônico" },
  { value: "MEDIA", label: "Mídia especializada" },
]

export const ENCARGOS_SOCIAIS: { value: EncargosSociais; label: string }[] = [
  { value: "WITHOUT_RELIEF", label: "Sem desoneração" },
  { value: "WITH_RELIEF", label: "Com desoneração" },
  { value: "EXCLUDED", label: "Sem encargos sociais" },
]

/** As UFs da tabela: a primeira opção da busca, "Todo o país", aqui é "Selecione". */
export const UFS_DA_TABELA = [{ value: "", label: "Selecione..." }, ...UFS_DA_BUSCA.filter((uf) => uf.value !== "")]

export const MAXIMO_DO_NOME = 120
export const MAXIMO_DO_CODIGO = 20
/** O servidor aceita 500; o campo aceita mais, para a pessoa colar o endereço e ver o que falta. */
export const MAXIMO_DO_ENDERECO = 500

/** As opções que a fonte escolhida abre. Vazio nas fontes que não pedem o registro guiado. */
export function tiposDaFonte(fonte: string): { value: TipoDaFontePublicada; label: string }[] {
  if (fonte === FONTE_DE_TABELA) return TABELAS
  return fonte === FONTE_DE_MIDIA_OU_SITIO ? PUBLICACOES : []
}

/** A fonte da lista a que o preço publicado pertence: é a que a correção reabre escolhida. */
export function fonteDaLista(tipo: TipoDaFontePublicada): string {
  return TABELAS.some((tabela) => tabela.value === tipo) ? FONTE_DE_TABELA : FONTE_DE_MIDIA_OU_SITIO
}

/** SINAPI e SICRO: a tabela tem nome próprio, e o preço muda com a UF e com o regime dos encargos. */
export function ehTabelaDeObra(tipo: FormularioDaFonte["tipo"]): boolean {
  return tipo === "SINAPI" || tipo === "SICRO"
}

/** O preço que vale pela hora em que foi visto (IN SEGES/ME nº 65/2021, Art. 5º, III). */
export function valeAHoraDoAcesso(fonte: Pick<FontePublicada, "tipo"> | undefined): boolean {
  return fonte?.tipo === "WEBSITE" || fonte?.tipo === "MEDIA"
}

/** A máscara do mês: "112026" vira "11/2026". */
export function mascaraDoMes(texto: string): string {
  const digitos = texto.replace(/\D/g, "").slice(0, 6)
  return digitos.length > 2 ? `${digitos.slice(0, 2)}/${digitos.slice(2)}` : digitos
}

/** "11/2026" → "2026-11". Nulo quando não é um mês. */
export function mesDigitado(texto: string): string | null {
  const partes = /^(0[1-9]|1[0-2])\/((?:19|20)\d{2})$/.exec(texto)
  return partes ? `${partes[2]}-${partes[1]}` : null
}

/** "2026-11" → "11/2026", como o campo o mostra. */
function mesDoCampo(mes: string | undefined): string {
  return mes ? mascaraDoMes(`${mes.slice(5, 7)}${mes.slice(0, 4)}`) : ""
}

/**
 * O endereço como o servidor o aceita: com o "https://" que a pessoa costuma deixar de fora e sem espaço nem
 * símbolo que o endereço não admite. Nulo quando não é endereço de página.
 */
export function enderecoDaPagina(texto: string): string | null {
  const aparado = texto.trim()
  if (aparado === "") return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(aparado) ? aparado : `https://${aparado}`)
    const pagina = (url.protocol === "https:" || url.protocol === "http:") && /[^.]\.[^.]/.test(url.hostname)
    if (!pagina || url.username !== "" || url.password !== "") return null
    return url.href.replace(/[|^`{}\\"<>[\]]/g, (simbolo) => encodeURIComponent(simbolo))
  } catch {
    return null
  }
}

/** O formulário a partir da fonte gravada; sem ela, em branco. */
export function formularioDaFonte(fonte: FontePublicada | undefined): FormularioDaFonte {
  if (!fonte) return FONTE_EM_BRANCO
  return {
    tipo: fonte.tipo,
    nome: fonte.nome ?? "",
    codigo: fonte.codigo ?? "",
    uf: fonte.uf ?? "",
    mes: mesDoCampo(fonte.mes),
    encargos: fonte.encargos ?? "",
    endereco: fonte.endereco ?? "",
  }
}

const CODIGO_DA_TABELA = /^[0-9A-Za-z][0-9A-Za-z./-]{0,19}$/

/**
 * O que falta na fonte publicada, dito pelo botão travado. Nulo quando nada falta.
 *
 * @param diaDaColeta  data AAAA-MM-DD da coleta: o mês da tabela não passa dela
 */
export function problemaDaFontePublicada(formulario: FormularioDaFonte, diaDaColeta: string): string | null {
  const { tipo } = formulario
  if (tipo === "") return "Diga de que tabela, sítio ou publicação é o preço."
  if (ehTabelaDeObra(tipo) && formulario.codigo.trim() === "") return "Informe o código da composição ou do insumo."
  if (tipo === "FEDERAL_TABLE" && formulario.nome.trim() === "") return "Informe o nome da tabela."
  if (tipo === "MEDIA" && formulario.nome.trim() === "") return "Informe o nome da publicação."
  if (tipo === "WEBSITE" || formulario.endereco.trim() !== "") {
    const endereco = enderecoDaPagina(formulario.endereco)
    if (endereco === null) return "Informe o endereço completo da página, como https://www.loja.com.br/produto."
    if (endereco.length > MAXIMO_DO_ENDERECO) return "O endereço passa de 500 caracteres. Retire o que vem depois do ?."
  }
  if (tipo === "WEBSITE" || tipo === "MEDIA") return null
  const codigo = formulario.codigo.trim()
  if (codigo !== "" && !CODIGO_DA_TABELA.test(codigo)) {
    return "O código da tabela tem letra, número, ponto, barra ou hífen."
  }
  if (ehTabelaDeObra(tipo) && formulario.uf === "") return "Informe o estado da tabela."
  const mes = mesDigitado(formulario.mes)
  if (mes === null) return "Informe o mês de referência da tabela, como 11/2026."
  if (mes > diaDaColeta.slice(0, 7)) return "O mês de referência é posterior à data da coleta."
  return ehTabelaDeObra(tipo) && formulario.encargos === "" ? "Informe o regime dos encargos sociais." : null
}

/** A fonte como vai ao servidor, só com os campos que ela pede. Só chame com o formulário sem problema. */
export function fonteDoFormulario(formulario: FormularioDaFonte): FontePublicada | undefined {
  const { tipo } = formulario
  if (tipo === "") return undefined
  const deObra = ehTabelaDeObra(tipo)
  const deTabela = deObra || tipo === "FEDERAL_TABLE"
  const nome = formulario.nome.trim()
  const codigo = formulario.codigo.trim()
  const mes = mesDigitado(formulario.mes)
  const endereco = enderecoDaPagina(formulario.endereco)
  return {
    tipo,
    ...(!deObra && nome ? { nome } : {}),
    ...(deTabela && codigo ? { codigo } : {}),
    ...(deTabela && formulario.uf ? { uf: formulario.uf } : {}),
    ...(deTabela && mes ? { mes } : {}),
    ...(deObra && formulario.encargos ? { encargos: formulario.encargos } : {}),
    ...(endereco ? { endereco } : {}),
  }
}
