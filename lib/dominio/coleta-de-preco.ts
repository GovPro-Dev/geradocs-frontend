/**
 * O que a coleta de preço não pode ter (§151; ADR-137 do back-end).
 *
 * <p>No teste em produção de 18/12/2026 a tela registrou um preço de
 * R$ 987.654.321,00, uma coleta datada de 2027 e o CNPJ 12.345.678/0001-00.
 * O servidor passou a recusar, e a tela avisa antes de enviar, com o motivo
 * ao lado do botão.
 */

/** O maior preço unitário aceito: pega o erro de casas decimais. */
export const PRECO_UNITARIO_MAXIMO = 999_999_999.99;

/** Folga para o relógio do computador adiantado em relação ao do servidor. */
const TOLERANCIA_MS = 10 * 60 * 1000;

const UM_ANO_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * CPF ou CNPJ com dígitos verificadores corretos; pontuação é ignorada.
 *
 * <p>Aceita o CNPJ alfanumérico que a Receita emite desde julho de 2026: cada
 * caractere vale o código ASCII menos 48, e os dois verificadores seguem numéricos.
 */
export function documentoDoFornecedorValido(valor: string): boolean {
  const limpo = valor.replace(/[.\-/\s]/g, "").toUpperCase();
  if (/^\d{11}$/.test(limpo)) return cpfValido(limpo);
  if (/^[0-9A-Z]{12}\d{2}$/.test(limpo)) return cnpjValido(limpo);
  return false;
}

/** O CPF com a pontuação inteira: escrito assim, é CPF mesmo com o dígito errado. */
const CPF_PONTUADO = /(?<!\d)(?<!\d[.,])\d{3}\.(\d{3})\.(\d{3})-\d{2}(?!\d)/g;

/** Onze dígitos soltos, ou com outra pontuação; seguidos de "/2026" ou de decimal, são outro número. */
const ONZE_DIGITOS = /(?<!\d)(?<!\d[.,])\d{3}[. ]?(\d{3})[. ]?(\d{3})[-/. ]?\d{2}(?!\d)(?![.,/]\d)/g;

/**
 * O texto que vai ao documento, com o CPF na forma mascarada: a mesma regra do servidor da API
 * (`SupplierDocument.coverCpf`, ADR-178). CNPJ, processo, telefone e código de catálogo ficam como estão.
 */
export function semCpf(texto: string): string {
  return texto
    .replace(CPF_PONTUADO, "***.$1.$2-**")
    .replace(ONZE_DIGITOS, (achado: string, meio: string, fim: string) =>
      cpfValido(achado.replace(/\D/g, "")) ? `***.${meio}.${fim}-**` : achado,
    );
}

function cpfValido(d: string): boolean {
  if (/^(\d)\1{10}$/.test(d)) return false;
  const digito = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

function cnpjValido(d: string): boolean {
  if (/^(.)\1{13}$/.test(d)) return false;
  const digito = (n: number) => {
    let soma = 0;
    let peso = 2;
    for (let i = n - 1; i >= 0; i--) {
      soma += (d.charCodeAt(i) - 48) * peso;
      peso = peso === 9 ? 2 : peso + 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return digito(12) === Number(d[12]) && digito(13) === Number(d[13]);
}

export interface ColetaParaConferir {
  valor: number;
  /** Instante ISO da coleta. */
  coletadoEm: string;
  documentoDoFornecedor?: string;
  /** Data AAAA-MM-DD. */
  validaAte?: string;
}

/** O motivo que impede gravar a coleta, ou `null` quando ela pode ir. */
export function problemaDaColeta(coleta: ColetaParaConferir, agora: Date = new Date()): string | null {
  if (coleta.valor > PRECO_UNITARIO_MAXIMO) {
    return "O preço passa de R$ 999.999.999,99. Confira as casas decimais.";
  }
  const coletadoEm = new Date(coleta.coletadoEm);
  if (coletadoEm.getTime() > agora.getTime() + TOLERANCIA_MS) {
    return "A data da coleta está no futuro. Informe quando o preço foi obtido.";
  }
  const documento = coleta.documentoDoFornecedor?.trim() ?? "";
  if (documento !== "" && !documentoDoFornecedorValido(documento)) {
    return "O CNPJ ou CPF do fornecedor é inválido. Confira os dígitos.";
  }
  if (coleta.validaAte && coleta.validaAte < diaEmBrasilia(coletadoEm)) {
    return "A validade da proposta é anterior à data da coleta.";
  }
  return null;
}

/** Coleta com mais de um ano: o preço pode não refletir o mercado atual. */
export function coletaAntiga(coletadoEm: string, agora: Date = new Date()): boolean {
  return agora.getTime() - new Date(coletadoEm).getTime() > UM_ANO_MS;
}

/**
 * A data que conta para o prazo de um ano (§169): no preço importado de base pública é a do resultado da
 * compra, e não a hora em que a plataforma consultou a base; nos demais é a da coleta.
 */
export function dataQueConta(coleta: { coletadoEm: string; origem?: { dataDoResultado: string } }): string {
  return coleta.origem ? coleta.origem.dataDoResultado : coleta.coletadoEm;
}

function diaEmBrasilia(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}
