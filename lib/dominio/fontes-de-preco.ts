/**
 * As fontes de pesquisa de preços da estimativa de valor.
 *
 * <p>São os cinco parâmetros do <b>Art. 23, § 1º, da Lei 14.133/21</b>, com o
 * detalhamento da <b>IN SEGES/ME nº 65/2021</b>. A ordem aqui é a de preferência
 * que a IN estabelece: os dois primeiros são prioritários, e os demais entram de
 * forma complementar ou subsidiária, com justificativa. A pesquisa direta com
 * fornecedores fica por último de propósito — a IN manda evitar que ela seja a
 * única fonte.
 *
 * <p>A escolha entra na memória de cálculo, que é o que a seção guarda: é lá que
 * o controle vai procurar de onde saiu o preço. Guardá-la em outro lugar criaria
 * um segundo registro da mesma coisa, e os dois divergiriam.
 */

export interface FonteDePreco {
  /** O que é gravado e lido de volta da memória de cálculo. */
  rotulo: string;
  /** O parâmetro legal correspondente, citado literalmente. */
  fundamento: string;
}

import type { ColetaDePreco } from "@/lib/api/procurement-client";

/** O valor que a tela usa para dizer "não é nenhuma destas". */
export const OUTRA_FONTE = "__outra__";

/** As duas fontes do inciso III, que abrem o registro guiado (§176). */
export const FONTE_DE_TABELA = "Tabela de referência aprovada pelo Poder Executivo federal";
export const FONTE_DE_MIDIA_OU_SITIO =
  "Pesquisa publicada em mídia especializada ou em sítio eletrônico especializado";

const FONTE_DO_PAINEL = "Painel de Preços do Governo Federal (Compras.gov.br)";
const FONTE_DO_BPS = "Banco de Preços em Saúde (BPS), do Ministério da Saúde";
const FONTE_DE_CONTRATACAO_SIMILAR =
  "Contratações similares da Administração Pública, em execução ou concluídas no último ano";
const FONTE_DE_NOTAS_FISCAIS = "Base nacional de notas fiscais eletrônicas";
const FONTE_DE_FORNECEDORES = "Pesquisa direta com no mínimo três fornecedores, mediante solicitação formal";

export const FONTES_DE_PRECO: FonteDePreco[] = [
  {
    rotulo: FONTE_DO_PAINEL,
    fundamento: "Art. 23, § 1º, I, Lei 14.133/21",
  },
  {
    rotulo: FONTE_DO_BPS,
    fundamento: "Art. 23, § 1º, I, Lei 14.133/21",
  },
  {
    rotulo: FONTE_DE_CONTRATACAO_SIMILAR,
    fundamento: "Art. 23, § 1º, II, Lei 14.133/21",
  },
  {
    rotulo: FONTE_DE_TABELA,
    fundamento: "Art. 23, § 1º, III, Lei 14.133/21",
  },
  {
    rotulo: FONTE_DE_MIDIA_OU_SITIO,
    fundamento: "Art. 23, § 1º, III, Lei 14.133/21",
  },
  {
    rotulo: FONTE_DE_NOTAS_FISCAIS,
    fundamento: "Art. 23, § 1º, V, Lei 14.133/21",
  },
  {
    rotulo: FONTE_DE_FORNECEDORES,
    fundamento: "Art. 23, § 1º, IV, Lei 14.133/21",
  },
];

/** A linha que a memória de cálculo guarda — e de onde a escolha é lida de volta. */
export const PREFIXO_DA_FONTE = "Fonte de pesquisa de preços:";

/**
 * A fonte escolhida, lida da memória de cálculo já gravada.
 *
 * <p>A escolha não tem armazenamento próprio: ela **é** a linha do texto da
 * seção. Ler de volta daqui é o que faz a marcação sobreviver a trocar de seção
 * e recarregar a página — antes ela vivia só na memória da aba e sumia no
 * primeiro clique (§70).
 *
 * @returns o rótulo gravado, ou `null` quando a memória ainda não o declara
 */
export function fonteDeclarada(memoria: string): string | null {
  for (const linha of memoria.split("\n")) {
    const texto = linha.trim();
    if (!texto.startsWith(PREFIXO_DA_FONTE)) continue;
    const declarada = texto
      .slice(PREFIXO_DA_FONTE.length)
      .trim()
      .replace(/\.$/, "")
      // O fundamento entre parênteses é escrito pela própria plataforma: lê-lo
      // de volta como parte do rótulo faria a fonte da lei parecer uma "outra".
      .replace(/\s*\(Art\..*\)$/, "")
      .trim();
    return declarada === "" ? null : declarada;
  }
  return null;
}

/** Entre as fontes de uma pesquisa que usou mais de uma (§199.4). Nenhum rótulo da lista o traz. */
const ENTRE_FONTES = "; ";

/** Se o texto cita cada fonte do rótulo, em qualquer ordem e ligação: "o Painel de Preços… e contratações similares…". */
export function citaAsFontes(texto: string, rotulo: string): boolean {
  const semCaixa = (valor: string) => valor.toLowerCase().replace(/\s+/g, " ");
  const lido = semCaixa(texto);
  return rotulo.split(ENTRE_FONTES).every((fonte) => lido.includes(semCaixa(fonte)));
}

/** As fontes da lista que o rótulo reúne; vazia quando alguma delas não é da lista. */
function daLista(rotulo: string): FonteDePreco[] {
  const partes = rotulo
    .split(ENTRE_FONTES)
    .map((parte) => FONTES_DE_PRECO.find((fonte) => fonte.rotulo === canonica(parte)));
  return partes.every((parte) => parte !== undefined) ? partes : [];
}

/** Se o rótulo gravado é da lei, sozinho ou com outros — o que decide entre lista e campo livre. */
export function ehFonteCanonica(rotulo: string): boolean {
  return daLista(rotulo).length > 0;
}

/**
 * As fontes que a pesquisa de preços usou, na ordem da lei, para o ETP e o TR não as pedirem de novo (§199.4).
 *
 * <p>Só os preços que contam. `null` quando algum veio de fonte que a lista não sabe nomear, ou quando a pesquisa
 * direta tem menos de três fornecedores: o rótulo dela diria um número que a pesquisa não tem.
 */
export function fontesDaPesquisa(
  coletas: Pick<ColetaDePreco, "fonte" | "fornecedor" | "tipoDaFonte" | "desconsiderada">[],
): string | null {
  const usadas = coletas.filter((coleta) => !coleta.desconsiderada);
  const fornecedores = new Set(
    usadas
      .filter((coleta) => coleta.tipoDaFonte === "fornecedor")
      .map((coleta) => coleta.fornecedor?.trim().toLowerCase())
      .filter(Boolean),
  );
  const rotulos = new Set<string | null>(
    usadas.map((coleta) => {
      switch (coleta.tipoDaFonte) {
        case "sistema-oficial":
          return coleta.fonte.startsWith("Banco de Preços em Saúde") ? FONTE_DO_BPS : FONTE_DO_PAINEL;
        case "contratacao-similar":
          return FONTE_DE_CONTRATACAO_SIMILAR;
        case "referencia-publicada":
          return coleta.fonte.startsWith("Tabela de referência") ? FONTE_DE_TABELA : FONTE_DE_MIDIA_OU_SITIO;
        case "notas-fiscais":
          return FONTE_DE_NOTAS_FISCAIS;
        case "fornecedor":
          return fornecedores.size >= 3 ? FONTE_DE_FORNECEDORES : null;
        default:
          return null;
      }
    }),
  );
  if (rotulos.size === 0 || rotulos.has(null)) return null;
  return FONTES_DE_PRECO.map((fonte) => fonte.rotulo)
    .filter((rotulo) => rotulos.has(rotulo))
    .join(ENTRE_FONTES);
}

/**
 * Rótulos antigos que já estão gravados em coletas e memórias de cálculo.
 *
 * <p>O BPS aparecia como "no PNCP", mas é do Ministério da Saúde (§151). A coleta
 * gravada com o rótulo antigo continua sendo reconhecida como a mesma fonte.
 */
const ROTULOS_ANTIGOS: Record<string, string> = {
  "Banco de Preços em Saúde, no Portal Nacional de Contratações Públicas (PNCP)":
    FONTE_DO_BPS,
};

/** O rótulo atual de uma fonte, traduzindo o rótulo antigo quando for o caso. */
export function canonica(rotulo: string): string {
  return ROTULOS_ANTIGOS[rotulo] ?? rotulo;
}

/** O inciso no fundamento de uma fonte da lista: "Art. 23, § 1º, II, Lei 14.133/21". */
const INCISO = /(?<=§ 1º, )[IV]+(?=,)/;
const ORDEM_DOS_INCISOS = ["I", "II", "III", "IV", "V"];

/** O fundamento legal da fonte, quando ela é da lista; com mais de uma, os incisos juntos: "§ 1º, I e II". */
export function fundamentoDaFonte(rotulo: string): string | null {
  const fontes = daLista(rotulo);
  const [primeira] = fontes;
  if (!primeira) return null;
  const citados = fontes.map((fonte) => INCISO.exec(fonte.fundamento)?.[0]);
  const incisos = ORDEM_DOS_INCISOS.filter((inciso) => citados.includes(inciso));
  const juntos = [incisos.slice(0, -1).join(", "), incisos.at(-1)].filter(Boolean).join(" e ");
  return primeira.fundamento.replace(INCISO, juntos);
}
