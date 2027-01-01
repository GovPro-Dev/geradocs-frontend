/**
 * O que significa cada sigla que aparece nas telas do órgão (decisão 220). Primeiro os documentos, na ordem do fluxo, e
 * depois o resto em ordem alfabética. Um teste confere as telas: sigla nova sem linha aqui reprova.
 */
export interface Sigla {
  sigla: string
  nome: string
  /** O que é, em palavras comuns; só quando o nome não basta. */
  explicacao?: string
}

export const SIGLAS: readonly Sigla[] = [
  { sigla: "DFD", nome: "Documento de Formalização de Demanda", explicacao: "O pedido da secretaria: o que precisa e por quê." },
  { sigla: "ETP", nome: "Estudo Técnico Preliminar", explicacao: "Compara as soluções e escolhe a melhor." },
  { sigla: "TR", nome: "Termo de Referência", explicacao: "Descreve o que será contratado e como." },
  { sigla: "AGU", nome: "Advocacia-Geral da União", explicacao: "Publica as minutas que servem de modelo." },
  { sigla: "ATA", nome: "Ata de Registro de Preços", explicacao: "Preços já licitados, que outro órgão pode aproveitar." },
  { sigla: "BPS", nome: "Banco de Preços em Saúde" },
  { sigla: "CATMAT", nome: "Catálogo de Materiais", explicacao: "O código federal de cada material." },
  { sigla: "CATSER", nome: "Catálogo de Serviços", explicacao: "O código federal de cada serviço." },
  { sigla: "CMED", nome: "Câmara de Regulação do Mercado de Medicamentos", explicacao: "Define o preço máximo dos remédios." },
  { sigla: "CNPJ", nome: "Cadastro Nacional da Pessoa Jurídica", explicacao: "O número da empresa." },
  { sigla: "CPF", nome: "Cadastro de Pessoas Físicas" },
  { sigla: "GPI", nome: "Sistema de processos administrativos do órgão" },
  { sigla: "IA", nome: "Inteligência artificial", explicacao: "Sugere textos. Quem confere e decide é você." },
  { sigla: "IBGE", nome: "Instituto Brasileiro de Geografia e Estatística" },
  { sigla: "ICMS", nome: "Imposto sobre Circulação de Mercadorias e Serviços" },
  { sigla: "INPC", nome: "Índice Nacional de Preços ao Consumidor" },
  { sigla: "IPCA", nome: "Índice de Preços ao Consumidor Amplo", explicacao: "A inflação oficial." },
  { sigla: "ME e EPP", nome: "Microempresa e empresa de pequeno porte" },
  { sigla: "OAB", nome: "Ordem dos Advogados do Brasil" },
  { sigla: "PCA", nome: "Plano de Contratações Anual", explicacao: "O que o órgão planejou contratar no ano." },
  { sigla: "PMVG", nome: "Preço Máximo de Venda ao Governo", explicacao: "O teto do remédio na compra pública." },
  { sigla: "PNCP", nome: "Portal Nacional de Contratações Públicas", explicacao: "Onde ficam publicadas as compras do país." },
  { sigla: "RG", nome: "Registro Geral", explicacao: "O número da identidade." },
  { sigla: "SHA-256", nome: "Código de conferência do arquivo", explicacao: "Mostra que ele não foi alterado." },
  { sigla: "SICRO", nome: "Sistema de Custos Referenciais de Obras", explicacao: "Tabela de preços de obras de transporte." },
  { sigla: "SIGTAP", nome: "Sistema de Gerenciamento da Tabela de Procedimentos do SUS" },
  { sigla: "SINAPI", nome: "Sistema Nacional de Pesquisa de Custos e Índices da Construção Civil" },
  { sigla: "SUS", nome: "Sistema Único de Saúde" },
  { sigla: "TCU", nome: "Tribunal de Contas da União" },
  { sigla: "TI", nome: "Tecnologia da informação" },
  { sigla: "UF", nome: "Unidade da Federação", explicacao: "O estado." },
  { sigla: "UG", nome: "Unidade gestora", explicacao: "O código da secretaria no orçamento." },
]
