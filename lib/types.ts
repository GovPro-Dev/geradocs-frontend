/**
 * Modelo de domínio do GeraDocs — congelado nesta fase (seção 3.1.6 do plano).
 * As assinaturas espelham o que o cliente gerado do OpenAPI do Spring Boot
 * exporá; a troca de mocks por HTTP não deve alterar estes tipos.
 */

/**
 * Vocabulário fixo de status de processo.
 *
 * Três, e não seis: o fluxo de aprovação entre setores acontece no sistema de
 * processo administrativo da entidade, não aqui (ADR §24). A plataforma
 * termina quando os documentos estão prontos — `em_revisao`, `aguardando`,
 * `aprovado` e `rejeitado` descreviam etapas que ela não executa mais.
 */
/**
 * O status do processo, calculado pelo servidor a partir dos documentos
 * obrigatórios da modalidade (ADR-050 do back-end) — ninguém o muda à mão.
 */
export type StatusProcesso = "rascunho" | "em_elaboracao" | "pronto_para_encerrar" | "concluido"

export const STATUS_PROCESSO_LABEL: Record<StatusProcesso, string> = {
  rascunho: "Rascunho",
  em_elaboracao: "Em Elaboração",
  pronto_para_encerrar: "Pronto para Encerrar",
  concluido: "Concluído",
}

/** Estados de documento/seção (vocabulário fixo). */
export type StatusDocumento =
  | "Completo"
  | "Em andamento"
  | "Em revisão"
  | "Não iniciado"
  | "Rejeitado"

/** Tags fixas. */
export type TagProcesso = "Obrigatório" | "Opcional" | "Recomendado" | "Urgente"

/**
 * Modalidades de licitação da Lei 14.133/21 (Art. 28) + formas de contratação
 * direta e procedimento auxiliar tratados como opções no wizard.
 */
export type Modalidade =
  | "Pregão Eletrônico"
  | "Concorrência"
  | "Concurso"
  | "Leilão"
  | "Diálogo Competitivo"
  | "Dispensa Art. 75"
  | "Inexigibilidade"
  | "Credenciamento"

/**
 * O inciso do Art. 75 que fundamenta a dispensa de licitação.
 *
 * <p>O artigo tem dezoito incisos e **só dois têm limite de valor**: o I, para
 * obras e serviços de engenharia, e o II, para as demais compras e serviços —
 * metade do primeiro. Emergência, fornecedor exclusivo, guerra: nenhum tem teto.
 * Alertar sobre valor numa dispensa por emergência seria alarme falso, e alarme
 * falso é como se aprende a ignorar alarme.
 */
export type FundamentoDaDispensa = "VALUE_ENGINEERING" | "VALUE_GENERAL" | "OTHER"

/** O que a tela oferece ao declarar o fundamento, com o inciso citado. */
export const FUNDAMENTO_DA_DISPENSA: Record<FundamentoDaDispensa, string> = {
  VALUE_ENGINEERING: "Por valor: obras e serviços de engenharia (Art. 75, I)",
  VALUE_GENERAL: "Por valor: compras e demais serviços (Art. 75, II)",
  OTHER: "Outra hipótese do Art. 75, sem limite de valor (emergência, fornecedor exclusivo etc.)",
}

/**
 * A natureza do objeto da contratação (ADR-053 do back-end).
 *
 * <p>É o que escolhe as minutas da AGU do Termo de Referência e do Contrato:
 * um TR para compras e outro para serviços e obras; um contrato para cada
 * natureza.
 */
export type NaturezaDoObjeto = "GOODS" | "SERVICES" | "SERVICES_WITH_DEDICATED_LABOR" | "WORKS_AND_ENGINEERING"

export const NATUREZA_DO_OBJETO: Record<NaturezaDoObjeto, string> = {
  GOODS: "Bens",
  SERVICES: "Serviços sem dedicação exclusiva de mão de obra",
  SERVICES_WITH_DEDICATED_LABOR: "Serviços com dedicação exclusiva de mão de obra",
  WORKS_AND_ENGINEERING: "Obras e serviços de engenharia",
}

/**
 * O que é cada natureza e o que ela muda, para a dica da escolha. Os tópicos
 * que ela traz ao ETP vêm do catálogo do servidor (ADR-061), e não daqui.
 */
export const DESCRICAO_DA_NATUREZA: Record<NaturezaDoObjeto, string> = {
  GOODS: "Compra de bens (Art. 6º, X). Usa as minutas de compras da AGU no TR e no Contrato.",
  SERVICES:
    "Serviço sem empregados à disposição exclusiva do órgão (Art. 6º, XI). Usa as minutas de serviços da AGU no TR e no Contrato.",
  SERVICES_WITH_DEDICATED_LABOR:
    "Empregados da contratada à disposição exclusiva do órgão (Art. 6º, XVI). Usa as minutas de mão de obra da AGU e traz ao ETP os tópicos trabalhistas.",
  WORKS_AND_ENGINEERING:
    "Obra ou serviço de engenharia (Art. 6º, XII e XXI). Usa as minutas de obras da AGU e traz ao ETP os tópicos de engenharia.",
}

/**
 * A forma da dispensa de licitação (ADR-046 do back-end).
 *
 * <p>As duas são contratação direta (Art. 72), mas se instruem de modo
 * diferente: a direta contrata o fornecedor sem disputa — o ETP entra só "se
 * for o caso" (Art. 72, I) e não há aviso nem edital —; a com disputa é
 * precedida de aviso em sítio eletrônico oficial por no mínimo 3 dias úteis e
 * seleciona a proposta mais vantajosa (Art. 75, § 3º), com documentos como os
 * do pregão e o Aviso de Contratação Direta no lugar do edital.
 */
export type FormaDaDispensa = "DIRECT" | "DISPUTE"

/** O que a tela mostra de cada forma: o nome e quando ela se aplica. */
export const FORMA_DA_DISPENSA: Record<FormaDaDispensa, { titulo: string; descricao: string }> = {
  DIRECT: {
    titulo: "Dispensa Direta",
    descricao:
      "Contratação direta do fornecedor, sem disputa, como na emergência (Art. 75, VIII) ou na licitação deserta (Art. 75, III). Instruída pelo Art. 72, com ETP só se for o caso.",
  },
  DISPUTE: {
    titulo: "Dispensa com Disputa",
    descricao:
      "Aviso em sítio eletrônico oficial por no mínimo 3 dias úteis e seleção da proposta mais vantajosa (Art. 75, § 3º). É a dispensa eletrônica, preferencial nas dispensas por valor (Art. 75, I e II). Documentos como os do pregão.",
  },
}

/**
 * Rótulo de exibição da modalidade — fonte única usada no wizard de Novo
 * Processo e nos filtros. Difere do valor apenas onde o nome usual não é o valor
 * técnico (ex.: "Dispensa Art. 75" é exibida como "Dispensa de Licitação").
 */
export const MODALIDADE_LABEL: Record<Modalidade, string> = {
  "Pregão Eletrônico": "Pregão Eletrônico",
  "Concorrência": "Concorrência",
  "Concurso": "Concurso",
  "Leilão": "Leilão",
  "Diálogo Competitivo": "Diálogo Competitivo",
  "Dispensa Art. 75": "Dispensa de Licitação",
  "Inexigibilidade": "Inexigibilidade",
  "Credenciamento": "Credenciamento",
}

/** Modo de gestão da Ata de Registro de Preços. */
/** Como o preço de referência sai da série de preços coletados (IN SEGES 65/2021, Art. 6º). */
export type MetodoDaEstimativa = "media" | "mediana" | "menor"

export interface Processo {
  /** UUID do processo no servidor. Não aparece em tela: ninguém o digita. */
  id: string
  /**
   * O número do processo administrativo — `PROC-2026-000007`.
   *
   * <p>Sequencial por entidade e por exercício, gerado pelo servidor na
   * criação. É por ele que o servidor se refere ao processo em ofício, despacho
   * e e-mail, e é ele que aparece nas telas.
   */
  numero: string
  /**
   * O número do processo no sistema do órgão (ADR-096 do back-end), como o
   * protocolo o escreve. Opcional; quando informado, sai na abertura do
   * documento no lugar do PROC.
   */
  numeroNoOrgao?: string
  /**
   * Presente só no processo incorporado: aberto antes, no órgão, e trazido
   * para a plataforma (ADR-103 do back-end). Ausente é o processo nativo,
   * aberto aqui. A origem é fixada na abertura e não muda.
   */
  incorporacao?: {
    /** A data em que o processo foi aberto no órgão (`AAAA-MM-DD`). */
    abertoNoOrgaoEm: string
    /** Quando o processo foi incorporado à plataforma. */
    incorporadoEm: string
  }
  /** Entidade dona do processo (escopo multi-tenant). */
  entidadeId: string
  /** Descrição/nomenclatura do processo — identifica-o no painel, listas e documentos. */
  objeto: string
  /** Objeto da demanda (contratação em si) — trabalha junto com o DFD e alimenta o ETP. */
  objetoDemanda?: string
  modalidade: Modalidade
  /** O inciso do Art. 75; ausente fora da dispensa e enquanto não for declarado. */
  fundamentoDaDispensa?: FundamentoDaDispensa
  /** Direta ou com disputa; só na dispensa (ADR-046). */
  formaDaDispensa?: FormaDaDispensa
  /** A natureza do objeto (ADR-053); ausente enquanto não declarada. */
  naturezaDoObjeto?: NaturezaDoObjeto
  secretaria: string
  /** O id da secretaria requisitante — é por ele que a edição a troca. */
  secretariaId?: string
  status: StatusProcesso
  /**
   * A forma de cálculo e a fonte da estimativa de valor (ADR-051 do back-end).
   *
   * <p>Uma por processo: ETP, TR e Cotação apuram pela mesma escolha. Ausentes
   * enquanto não declaradas.
   */
  estimativa?: {
    metodo?: MetodoDaEstimativa
    fonte?: string
    /** O servidor declarou uma forma que esta versão da tela não sabe nomear; a tela não pede nova escolha. */
    formaDesconhecida?: true
    /** O código dessa forma, como o servidor mandou: é ele que volta ao servidor quando só a fonte é gravada. */
    formaNoServidor?: string
  }
  /** Os obrigatórios da modalidade e quantos já foram concluídos (ADR-050). */
  obrigatorios?: { total: number; concluidos: number }
  /**
   * Os opcionais da modalidade que o processo tem e quantos já foram concluídos
   * (ADR-139). Documento fora da modalidade vigente não conta. Não entram no
   * percentual.
   */
  opcionais?: { total: number; concluidos: number }
  /** Quando a plataforma deixou de acompanhar o processo. */
  encerradoEm?: string
  /** Por que foi encerrado com documento faltando — responde ao controle depois. */
  justificativaEncerramento?: string
  /** Valor estimado em centavos não — em reais (number); formatar com formatBRL. */
  valorEstimado: number
  /**
   * O valor da contratação, o da pesquisa de preços ou o declarado (§175), que o servidor manda só na lista (§199).
   * A tela mostra ele e, na falta, o estimado.
   */
  valorDaContratacao?: number
  responsavel: string
  /** O id de quem responde pelo processo; a capa o troca (ADR-061). */
  responsavelId?: string
  criadoEm: string
  /** A última alteração dos dados do processo (objeto, valor, modalidade...). */
  atualizadoEm: string
  /**
   * A última movimentação: o evento mais recente da Trilha do Processo — a
   * escrita de uma seção ou a conclusão de um documento também contam. É por
   * ela que a lista de processos se ordena.
   */
  ultimaMovimentacaoEm: string
  /**
   * Os apontamentos abertos das manifestações ativas, e quantos condicionam o
   * seguimento (ADR-120 do back-end). Ausente quando o servidor não informa.
   */
  apontamentosAbertos?: { total: number; condicionantes: number }
  /**
   * Desde quando o arquivamento está sugerido à autoridade: a data da primeira
   * versão do despacho de sugestão (ADR-123 do back-end). Não trava nada.
   */
  arquivamentoSugeridoEm?: string
  /**
   * O último registro vigente da decisão da autoridade (ADR-125 do back-end):
   * arquivado, revogado e anulado encerram o processo; o saneamento não.
   */
  decisaoDaAutoridade?: { desfecho: DesfechoDaDecisao; registradaEm: string }
  /** O processo antigo de que este nasceu (ADR-126 do back-end): a capa mostra "Originado de". */
  originadoDe?: VinculoDoProcessoNovo
  /** O processo novo aberto a partir deste (ADR-126 do back-end): um por processo antigo. */
  processoNovo?: VinculoDoProcessoNovo
  etpStatus: StatusDocumento
  trStatus: StatusDocumento
  /** Documentos solicitados para o processo (definidos no wizard, editáveis no hub). */
  documentos: Array<TipoDocumento>
  fundamentoLegal?: string
  fases: {
    retificacao: boolean
  }
  urgente?: boolean
  /** Trilha de auditoria das transições de status (fonte única — a fila de aprovações projeta daqui). */
  /** Versão do recurso no servidor, para concorrência otimista (If-Match). */
  versao?: number
}

export interface NovoProcessoInput {
  objeto: string
  /** O número do processo no órgão (ADR-096 do back-end), quando já existe. */
  numeroNoOrgao?: string
  /**
   * Presente só ao incorporar um processo aberto antes, no órgão (ADR-103 do
   * back-end): exige o número no órgão e a data de abertura lá.
   */
  incorporacao?: { abertoNoOrgaoEm: string }
  objetoDemanda?: string
  modalidade: Modalidade
  /** O inciso do Art. 75, quando a modalidade é a dispensa. */
  fundamentoDaDispensa?: FundamentoDaDispensa
  /** Direta ou com disputa, quando a modalidade é a dispensa (ADR-046). */
  formaDaDispensa?: FormaDaDispensa
  /** A natureza do objeto (ADR-053), quando já se sabe. */
  naturezaDoObjeto?: NaturezaDoObjeto
  /** Por que seguir por um caminho que a análise deu como inadequado (ADR-197 do back-end); vai para a trilha. */
  justificativaDoCaminho?: string
  secretaria: string
  valorEstimado?: number
  fundamentoLegal?: string
  /**
   * O arquivo do DFD, quando a pessoa o escolheu no assistente.
   *
   * <p>Vai junto na criação e vira o **primeiro registro do cadastro de DFDs**
   * do processo (ADR-035, ADR-037). O processo não guarda um "DFD dele": a
   * demanda pode vir de várias secretarias, cada uma com o seu documento.
   */
  dfdConteudo?: File | null
  documentos: Array<TipoDocumento>
  fases: {
    retificacao: boolean
  }
}

/** Painel especial do editor acionado por uma seção (ver components/documentos/paineis.tsx). */
export type PainelSecao =
  | "analise"
  | "ata"
  | "coletas"
  | "dotacao"
  | "fontes"
  | "necessidade"
  | "pca"
  | "quantidades"
  | "referencia"
  | "valor"

/**
 * Seção de um documento gerável (ETP, TR, Cotação, Mapa, Edital, Contrato).
 * A estrutura seccional de cada tipo vive em `lib/documentos/secoes.ts`.
 */
export interface SecaoDocumento {
  /** Ordinal da seção dentro do documento ("1", "2", ...). */
  id: string
  titulo: string
  status: StatusDocumento
  /**
   * Seção indispensável. No ETP são as do Art. 18, § 2º (incisos I, IV, VI, VIII
   * e XIII); as demais são dispensáveis mediante justificativa.
   */
  obrigatoria: boolean
  conteudo: string
  /** Frase de orientação — ausente em seção criada pelo servidor. */
  hint?: string
  /**
   * De onde a seção veio.
   *
   * `catalogo` traduz a lei — não se exclui nem se reordena. `servidor` foi
   * criada por quem elabora o documento, e nunca é indispensável (ADR-018).
   */
  origem: "catalogo" | "servidor"
  /** A pesquisa de preços mudou depois de a seção da Cotação ser escrita (§199). Salvar a seção tira o aviso. */
  precosDesatualizados?: true
  /**
   * Seção do servidor incluída a partir de um tópico de contexto da
   * contratação (ADR-061 do back-end): tem fundamento e orientação do
   * catálogo curado.
   */
  doContexto?: true
  /**
   * A seção de que esta é subtópico (3.1 é do 3). Ausente nas seções. O
   * subtópico complementa a seção-mãe e não conta como seção.
   */
  secaoPai?: string
  /**
   * Fundamento citado literalmente (ex.: "Art. 18, § 1º, I, Lei 14.133/21").
   *
   * Ausente em seção criada à mão pelo servidor: a lei não a conhece, e
   * inventar um fundamento seria mentir sobre o que a norma diz. Presente no
   * tópico de contexto, que vem do catálogo curado (ADR-061).
   */
  fundamentoLegal?: string
  /**
   * Por que a seção foi dispensada.
   *
   * Só existe em seção dispensável deixada em branco. O Art. 18, § 2º admite
   * dispensar incisos **mediante justificativa** — sem ela, a seção
   * simplesmente sumiria do documento, e quem lê depois não distingue "não se
   * aplica" de "esqueceram".
   */
  justificativaDispensa?: string
  /** Painel especial do editor, quando a seção tem um. */
  painel?: PainelSecao
  /**
   * O número impresso antes do título, quando o modelo o define (ADR-052 do
   * back-end). Vazio no preâmbulo da minuta, que não é numerado; ausente na
   * Estrutura GeraDocs, em que o número é o próprio `id`.
   */
  numero?: string
  /** Os assuntos da seção no modelo — é por eles que a troca leva o texto. */
  assuntos?: string[]
  /** O texto da minuta da AGU, ponto de partida opcional. */
  textoDaMinuta?: string
  /** As notas explicativas da minuta. */
  notasDaMinuta?: string[]
  /**
   * As cláusulas obrigatórias da minuta que não estão no texto salvo (ADR-055
   * do back-end) — o que pede justificativa (Art. 19, § 2º, Lei 14.133/21).
   */
  desvioDaMinuta?: { clausulas: number; faltam: string[] }
  /** Por que a seção se afasta da minuta, quando escrito. */
  justificativaDoDesvio?: string
  /**
   * As normas citadas na seção que mudaram depois de escritas (ADR-100 do
   * back-end). Só no documento em elaboração; nada trava.
   */
  avisosDeNorma?: AvisoDeNorma[]
  /**
   * Os trechos que a IA propôs sem base no processo e que o servidor ainda não conferiu (ADR 188; ADR-174 do
   * back-end). A tela os destaca; editar o trecho ou marcá-lo conferido o tira.
   */
  sugestoesDaIa?: string[]
  /** O estado da seção do ETP (decisão 200; ADR-191 do back-end). Ausente nos outros documentos. */
  verificacao?: VerificacaoDaSecao
}

/** Os estados da seção do ETP, como o servidor da API os calcula. */
export type EstadoDaSecao =
  | "NOT_STARTED"
  | "DRAFT"
  | "PENDING_ORGANIZATION_DATA"
  | "PENDING_TECHNICAL_VALIDATION"
  | "REOPENED"
  | "VALIDATED"
  | "JUSTIFIED_ABSENCE"

export interface VerificacaoDaSecao {
  estado: EstadoDaSecao
  /** Por que o texto não pode ser aprovado. Vazio quando pode. */
  motivos: { trecho?: string; mensagem: string; /** O trecho da IA por conferir, que o texto já marca (§216). */ sugestaoDaIa?: true }[]
  /** Os códigos das seções que mudaram depois da aprovação; "SOLUTION" é a solução escolhida. */
  reabertaPor: string[]
  /** Quem precisa validar, e o quê. */
  validacaoTecnica?: string
  /** O que só o órgão sabe e a IA pediu (decisão 202). Não impede a aprovação. */
  dadosQueFaltam?: DadoDoOrgao[]
}

/** Um dado que só o órgão tem e que muda a seção (decisão 202; ADR-192 do back-end). */
export interface DadoDoOrgao {
  dado: string
  porQue: string
  quemInforma: string
  ondeAchar: string
}

/** O que falta para o ETP sair como ETP, e não como minuta. */
export interface VerificacaoDoDocumento {
  completo: boolean
  /** O objeto do processo contradiz a solução escolhida. */
  objeto?: string
}

/**
 * O aviso de que uma norma citada na seção mudou (ADR-100 do back-end): um
 * dispositivo da lei com redação nova, ou a norma do órgão revogada.
 */
export interface AvisoDeNorma {
  id: string
  origem: "lei" | "orgao"
  /** "Lei nº 14.133/2021" ou "Decreto nº 9.378, de 01/02/2023". */
  norma: string
  /** "art. 75, II"; só no aviso da lei. */
  dispositivo?: string
  mudanca?: "ALTERED" | "INCLUDED" | "REVOKED"
  antes?: string
  depois?: string
  /** "Lei nº 15.299, de 2026". */
  alteradaPor?: string
  /** "AAAA-MM-DD". */
  vigenteDesde?: string
  /** A norma do órgão que substituiu a revogada. */
  substituidaPor?: string
}

/** Uma minuta-padrão que o documento pode seguir (ADR-052 do back-end). */
export interface ModeloDeEstrutura {
  codigo: string
  versao: string
  titulo: string
  descricao: string
  /** Como a AGU data a versão: "nov/2025". */
  publicadoEm: string
  quantidadeDeSecoes: number
  /** É o modelo que o documento segue agora. */
  atual: boolean
  /** Modelo próprio do órgão, e não minuta da AGU (ADR-056 do back-end). */
  doOrgao?: boolean
}

/**
 * Eventos que compõem a trilha do processo.
 *
 * A trilha sobrevive à remoção do fluxo de aprovação (ADR §24) porque é o único
 * registro do que aconteceu **dentro** da plataforma — o sistema de protocolo da
 * entidade só registra o que vem depois.
 */
export type EventoProcesso =
  | "criacao"
  | "troca_modalidade"
  | "geracao_documento"
  | "retificacao"
  | "edicao"
  | "encerramento"
  | "reabertura"
  // A elaboração entrou na trilha no 13.3 (ADR-027): sem ela, o registro
  // respondia quem abriu o processo e não quem redigiu o documento.
  | "secao_escrita"
  | "secao_dispensada"
  | "documento_concluido"
  | "documento_baixado"
  | "juntada_exportada"
  | "dfd_anexado"
  // ADR-061: o servidor confirma o que a plataforma sugere, e fica registrado.
  | "contextos_confirmados"
  // ADR-100 do back-end: diante do aviso de norma alterada, o servidor manteve a seção como está.
  | "aviso_de_norma_mantido"
  // ADR-103 do back-end: o processo aberto antes, no órgão, foi trazido para a plataforma.
  | "incorporacao"
  // O documento feito fora, anexado como versão 0 (ADR-105 do back-end).
  | "documento_externo"
  // As manifestações e os apontamentos delas (ADR-111 do back-end).
  | "manifestacao_anexada"
  | "manifestacao_corrigida"
  | "manifestacao_excluida"
  | "apontamento_registrado"
  | "apontamento_corrigido"
  | "apontamento_resolvido"
  | "apontamento_reaberto"
  | "apontamento_excluido"
  // A conferência com IA dos itens (ADR-113 do back-end).
  | "apontamentos_conferidos"
  // A ciência dos avisos sem IA do texto e de coerência (ADR-115 do back-end).
  | "aviso_ciente"
  | "coerencia_ciente"
  // As outras peças dos autos (ADR-141 do back-end).
  | "peca_anexada"
  | "peca_corrigida"
  | "peca_retirada"
  | "divergencia_justificada"
  | "base_documental_consultada"
  // A ciência do envio à IA de terceiro: da base documental (ADR-143) e das leituras, despachos e conferências
  // com IA. O comentário diz qual foi e o que foi.
  | "ciencia_envio_ia"
  // As demais ações que o servidor grava no processo (decisão do usuário em 20/12/2026: a trilha mostra todas).
  | "modelo_trocado"
  | "minuta_justificada"
  | "divisao_conferida"
  | "numero_da_peca_alterado"
  | "retificacao_externa_anexada"
  | "retificacao_externa_aplicada"
  | "dfd_atualizado"
  | "dfd_removido"
  | "cotacao_registrada"
  | "cotacao_alterada"
  | "cotacao_retirada"
  | "alternativa_de_mercado"
  | "alternativa_de_mercado_alterada"
  | "alternativa_de_mercado_retirada"
  | "dotacao_declarada"
  | "dotacao_alterada"
  | "dotacao_retirada"
  | "publicacao_do_edital"
  | "caminho_sugerido"
  | "caminho_escolhido"
  | "despacho_de_resposta"
  | "arquivamento_sugerido"
  | "decisao_da_autoridade"
  | "saneamento_determinado"
  | "decisao_desfeita"
  | "recomeco_do_processo"
  | "orientacao_ia_enviada"
  | "orientacao_ia_recusada"
  | "proposta_ia_aceita"
  | "proposta_ia_rejeitada"

/**
 * Um evento da trilha, como o servidor o registrou.
 *
 * O `de`/`para` saíram: o servidor grava a ação, não a transição de status, e
 * derivá-la na leitura seria reconstruir o passado por dedução.
 */
export interface EventoDoProcesso {
  evento: EventoProcesso
  /**
   * Quem agiu, com o nome que valia no ato.
   *
   * `null` nos eventos anteriores à gravação do nome (ADR-024): a tela diz que
   * não foi registrado, em vez de atribuir a ação a alguém.
   */
  autor: string | null
  /** ISO-8601, como o servidor devolveu. */
  data: string
  /** A justificativa informada por quem agiu, quando houve. */
  comentario: string | null
}

/**
 * Documentos geráveis pela plataforma, na ordem canônica do fluxo de contratação.
 * O DFD é insumo (anexo + verificação) e o PCA é contexto do órgão — nenhum dos
 * dois é gerado aqui. Metadados de cada tipo: `lib/documentos/catalogo.ts`.
 */
export type TipoDocumento = "Cotação" | "ETP" | "Mapa" | "TR" | "Edital" | "Aviso" | "Contrato"

/**
 * Uma revisão do documento feito fora da plataforma: a versão 0, guardada como
 * chegou (ADR-105 do back-end). Anexar de novo antes da v1 cria a revisão
 * seguinte, e a anterior continua baixável.
 */
export interface VersaoExterna {
  tipo: TipoDocumento
  revisao: number
  vigente: boolean
  nomeDoArquivo: string
  formato: "PDF" | "DOCX"
  /** Em bytes. */
  tamanho: number
  /** Dos bytes guardados: o download devolve o mesmo arquivo. */
  sha256: string
  /** Falso no PDF digitalizado: a conversão em seções não terá o que ler. */
  temTexto: boolean
  /** Quem elaborou, como o servidor informou. */
  autor?: string
  /** A data do documento (`AAAA-MM-DD`), como o servidor informou. */
  datadoEm?: string
  /** O número da peça, quando informado; a errata o cita (ADR-109 do back-end). */
  peca?: string
  /**
   * Anexada depois, como anterior à vigente (ADR-140 do back-end): só
   * histórico, nunca a vigente. Ausente nas anexadas em ordem.
   */
  anexadaComoAnterior?: true
  /** O nome de quem anexou. */
  anexadoPor: string
  anexadoEm: string
  /** Quem conferiu a divisão em seções desta revisão, quando conferida (ADR-129 do back-end). */
  divisaoConferidaPor?: string
  divisaoConferidaEm?: string
}

/** Por que o trecho ficou sem seção na proposta (ADR-107 do back-end). */
export type MotivoSemLugar = "preambulo" | "sem-secao" | "secao-ocupada" | "divergente" | "empate"

/**
 * Um trecho da proposta de divisão. Os trechos cobrem o texto inteiro, em
 * ordem, pelos índices do texto guardado; o carimbo do GPI sai à parte.
 */
export interface TrechoProposto {
  inicio: number
  fim: number
  /** 0 é o texto antes do primeiro título. */
  bloco: number
  tipo: "secao" | "carimbo" | "sem-lugar"
  /** O título do bloco; ausente no preâmbulo. */
  titulo?: string
  /** A seção da proposta, quando achada. */
  secao?: string
  motivo?: MotivoSemLugar
}

/** Uma seção do documento que pode receber blocos na conferência. */
export interface SecaoDeDestino {
  codigo: string
  titulo: string
  /** Seção da estrutura: a seção nova pode entrar depois dela. */
  ancora: boolean
  /** Já tem texto: recebê-lo de novo substitui o atual. */
  escrita: boolean
}

/** A proposta de divisão do documento feito fora, que só lê. */
export interface PropostaDeDivisao {
  tipo: TipoDocumento
  revisao: number
  estrutura: string
  codigoDoModelo?: string
  texto: string
  trechos: TrechoProposto[]
  secoes: SecaoDeDestino[]
  /** Os avisos sem IA do texto da versão 0 (ADR-115 do back-end). Nunca travam a confirmação. */
  avisos: AvisoDoTexto[]
}

/** Para onde vai um bloco na conferência (ADR-129 do back-end). */
export type DestinoDoBloco =
  | { tipo: "secao"; secao: string }
  | { tipo: "nova"; ancora: string }
  | { tipo: "fora" }

export interface ConfirmacaoDaDivisao {
  /** Só no documento em branco com mais de uma minuta. */
  codigoDoModelo?: string
  substituir: boolean
  /** `inicio` só nas partes do texto antes do primeiro título cortado em partes (ADR-110 do back-end). */
  destinos: Array<{ bloco: number; inicio?: number; destino: DestinoDoBloco }>
}

/**
 * O documento retificado fora da plataforma depois da v1 (ADR-117 do
 * back-end): o arquivo guardado como chegou, sobre a versão vigente no envio.
 * Confirmado, vira a versão seguinte como retificação.
 */
export interface RetificacaoExterna {
  tipo: TipoDocumento
  revisao: number
  nomeDoArquivo: string
  formato: "PDF" | "DOCX"
  /** Em bytes. */
  tamanho: number
  sha256: string
  /** Falso no PDF digitalizado: não há o que dividir em seções. */
  temTexto: boolean
  /** A versão vigente quando o arquivo chegou; a comparação é contra ela. */
  sobreAVersao: number
  enviadoPor: string
  enviadoEm: string
  /** A versão que a revisão virou, quando confirmada. */
  virouAVersao?: number
  confirmadoPor?: string
  confirmadoEm?: string
}

/**
 * Como cada seção fica na versão nova: igual à vigente, mudada pelo arquivo,
 * criada pelo arquivo, ou com alteração do rascunho que ainda não virou versão.
 */
export type SituacaoNaRetificacao = "igual" | "mudada-pelo-arquivo" | "nova" | "do-rascunho"

export interface SecaoComparada {
  codigo: string
  titulo: string
  situacao: SituacaoNaRetificacao
  /** O texto na versão vigente; ausente na seção nova. */
  textoDaVersao?: string
  /** O texto na versão nova; ausente na seção retirada. */
  textoNovo?: string
}

/** A seção com alteração do rascunho que nunca virou versão. */
export interface AlteracaoDoRascunho {
  codigo: string
  titulo: string
  /** O arquivo traz texto para a seção, e a alteração do rascunho sai. */
  substituidaPeloArquivo: boolean
}

/** A versão nova comparada com a vigente, seção a seção. Nada se grava. */
export interface ComparacaoDaRetificacao {
  versaoVigente: number
  versaoNova: number
  /** Sem isso, a confirmação é recusada: não há o que retificar. */
  arquivoMudaAlgo: boolean
  secoes: SecaoComparada[]
  alteracoesDoRascunho: AlteracaoDoRascunho[]
}

/** Um dado pessoal que a máscara tira antes do envio à IA (ADR-095 e ADR-110 do back-end). */
export interface DadoMascarado {
  tipo: "cpf" | "rg" | "matricula" | "conta" | "email" | "telefone" | "oab" | "outro"
  valor: string
}

/** O que iria à IA na sugestão da divisão: só o texto sem lugar, já mascarado. */
export interface PreviaDaIaNaDivisao {
  revisao: number
  chamadas: number
  maxChamadas: number
  tamanhoDaChamada: number
  blocos: Array<{
    bloco: number
    /** Ausente no texto antes do primeiro título. */
    titulo?: string
    inicio: number
    fim: number
    /** Quantos caracteres iriam, já mascarados. */
    tamanho: number
    dados: DadoMascarado[]
  }>
  /** Os blocos que não caberiam nas chamadas. */
  foraDoEnvio: number[]
}

/** A sugestão da IA para um bloco, ou para uma parte do texto antes do primeiro título. */
export interface SugestaoDaIa {
  bloco: number
  /** Onde a parte começa, só no bloco 0; ausente é o começo do bloco. */
  inicio?: number
  destino: { tipo: "secao"; secao: string } | { tipo: "fora" }
  motivo: string
}

/** Por que um trecho ficou para o servidor colocar, depois da IA (ADR-190 do back-end). */
export type CausaDoSemLugar =
  | "comeco_nao_achado"
  | "secao_inexistente"
  | "sem_sugestao"
  | "tem_conteudo"
  | "assunto_de_outra"
  | "nao_lido"

/** O trecho que a conferência não deixou ir a lugar nenhum. */
export interface TrechoParaColocar {
  bloco: number
  /** Onde ele começa, só no bloco 0; ausente é o começo do bloco. */
  inicio?: number
  causa: CausaDoSemLugar
}

/** O que a IA sugeriu, já conferido no servidor. Nada é gravado até a confirmação. */
export interface SugestoesDaIaNaDivisao {
  revisao: number
  sugestoes: SugestaoDaIa[]
  enviados: number[]
  foraDoEnvio: number[]
  /** Os blocos maiores que uma chamada, que foram só em parte. */
  cortados: number[]
  /** Os trechos que ficam para o servidor colocar. */
  paraColocar: TrechoParaColocar[]
}

/** O documento feito fora, como a tela o envia. */
export interface AnexoExternoInput {
  arquivo: File
  autor?: string
  /** `AAAA-MM-DD` */
  datadoEm?: string
  /** O número da peça no processo físico ou no outro sistema (ADR-109 do back-end). */
  peca?: string
  /**
   * A versão esquecida, anterior à vigente (ADR-140 do back-end): entra no
   * histórico sem tirar a vigente, também depois da v1.
   */
  anterior?: boolean
}

/**
 * O espaço dos documentos feitos fora do órgão (ADR-106 do back-end): o teto,
 * definido pelo administrador da plataforma ou o padrão de 100 MB, e o que as
 * revisões já ocupam. Tudo em bytes.
 */
export interface EspacoExterno {
  teto: number
  ocupado: number
  /** Zero quando o teto foi baixado abaixo do ocupado. */
  restante: number
  /** O administrador definiu o teto; falso no padrão. */
  definido: boolean
}

/**
 * A espécie da outra peça dos autos (ADR-141 do back-end): o que não é um dos
 * documentos da plataforma, mas fundamenta o processo.
 */
export type EspecieDaPeca = "Parecer" | "Despacho" | "Certidão" | "Publicação" | "Outra"

/**
 * Uma outra peça dos autos: parecer, despacho, certidão, publicação ou
 * qualquer documento relevante do processo, guardado como chegou. Cada peça é
 * independente, sem versões; a retirada fica listada, sem o arquivo.
 */
export interface OutraPeca {
  id: string
  especie: EspecieDaPeca
  nome: string
  /** `AAAA-MM-DD`, quando informada. */
  datadaEm?: string
  /** O número da peça no processo físico ou no outro sistema. */
  peca?: string
  nomeDoArquivo: string
  formato: "PDF" | "DOCX"
  /** Em bytes. */
  tamanho: number
  sha256: string
  /** Falso no PDF digitalizado e na peça retirada. */
  temTexto: boolean
  /** O nome de quem anexou. */
  anexadaPor: string
  anexadaEm: string
  /** A versão lida: corrigir e retirar a conferem, para não gravar por cima de outra mudança. */
  versao: number
  /** Presente na peça retirada, que não tem mais o arquivo. */
  retirada?: { por: string; em: string; motivo: string }
}

/** Os dados de uma outra peça, ao anexar e ao corrigir. Só o nome e a espécie são obrigatórios. */
export interface DadosDaOutraPeca {
  especie: EspecieDaPeca
  nome: string
  /** `AAAA-MM-DD` */
  datadaEm?: string
  peca?: string
}

/** Um arquivo que o servidor imprimiu, com o que ele mediu. */
export interface ArquivoDoDocumento {
  id: string
  formato: "DOCX" | "PDF"
  nomeDoArquivo: string
  bytes: number
  /** SHA-256 do arquivo, para conferir o que foi baixado. */
  checksum: string
}

export interface DocumentoGerado {
  /** Identificador da geração no servidor. */
  id: string
  entidadeId: string
  processoId: string
  /** O número do processo (PROC-2026-000001) — é por ele que a pessoa o encontra. */
  processoNumero?: string
  /** O objeto do processo, como a capa o descreve. */
  processoObjeto?: string
  titulo: string
  tipo: TipoDocumento
  geradoEm: string
  status: "final" | "rascunho"
  /** Versão vigente (1 na primeira geração; incrementa a cada regeração/retificação). */
  versao: number
  /** Os arquivos impressos desta geração. Vazio só em documento ainda não gerado. */
  arquivos: ArquivoDoDocumento[]
}

/** Entrada do histórico de versões de um documento (rastreabilidade — não sobrescreve). */
export interface VersaoDocumento {
  versao: number
  geradoEm: string
  /** Tamanho do arquivo daquela versão; ausente quando não há arquivo guardado. */
  tamanho?: string
  /** Motivo da versão: "Geração inicial", "Regeração", "Retificação: <apontamento>". */
  nota: string
}

export interface Secretaria {
  id: string
  nome: string
  sigla?: string
  /** A ficha que o DFD mostra (ADR-044 do back-end). */
  ficha: FichaDaSecretaria
}

/**
 * E-mail institucional, endereço, UG e o secretário.
 *
 * <p>Tudo opcional. O CPF do secretário só chega mascarado
 * (`***.456.789-**`): a lista de secretarias é lida por todo servidor.
 */
export interface FichaDaSecretaria {
  email: string | null
  endereco: string | null
  ug: string | null
  secretario: string | null
  cpfDoSecretario: string | null
  decretoDeNomeacao: string | null
}

/**
 * Perfil de acesso — controla o que o usuário pode ver e fazer no sistema.
 *
 * Fonte única desde 21/08/2026: o antigo `PapelUsuario` (comissão, jurídico,
 * gestor aprovador) descrevia posições do fluxo de aprovação entre setores, que
 * saiu do produto. Sem esse fluxo, ele duplicava o perfil de acesso com outro
 * vocabulário — e dois vocabulários para a mesma coisa é como um deles fica
 * errado sem ninguém perceber.
 */
export type PerfilAcesso = "admin_geral" | "coordenador" | "servidor"

export const PERFIL_ACESSO_LABEL: Record<PerfilAcesso, string> = {
  admin_geral: "Administrador Geral",
  coordenador: "Coordenador",
  servidor: "Servidor",
}

/**
 * O que a entidade é. O servidor guarda o campo e **assume `prefeitura` quando
 * ele não é informado** — por isso a tela pergunta: cadastrar uma câmara sem
 * dizer o tipo a gravaria como prefeitura, que é justamente a confusão que o
 * vocabulário "entidade" veio desfazer.
 */
export type TipoEntidade =
  | "prefeitura"
  | "camara"
  | "autarquia"
  | "fundacao"
  | "consorcio"
  | "outro"

export const TIPO_ENTIDADE_LABEL: Record<TipoEntidade, string> = {
  prefeitura: "Prefeitura",
  camara: "Câmara",
  autarquia: "Autarquia",
  fundacao: "Fundação",
  consorcio: "Consórcio",
  outro: "Outro",
}

/** Dados institucionais de uma entidade (tenant). Um tenant = uma entidade. */
export interface Tenant {
  /** UUID da organização no servidor. */
  id: string
  nome: string
  tipo: TipoEntidade
  /** Qualificada como agência executiva: dobra os limites de dispensa (Art. 75, § 2º). */
  agenciaExecutiva?: boolean
  /**
   * Máximo de usuários ativos que o plano admite, de 1 a 999 (ADR-060 do
   * back-end). Só o administrador da plataforma define e altera.
   */
  limiteUsuarios?: number
  /**
   * Usuários que ocupam vaga agora — vínculo ativo e conta não desativada,
   * pendentes de ativação inclusive. Ausente quando a entidade veio da sessão,
   * que não traz a contagem; quem precisa dela lê `useConfigTenant`.
   */
  usuariosAtivos?: number
  secretarias: Secretaria[]
  /*
    O brasão não mora aqui. Ele é do timbre, e quem o quer o pede por
    `useTimbre`/`useBrasao` — a rota é autenticada e devolve bytes. Os campos
    `logoArquivo` e `logoDataUrl` existiam nesta interface e eram sempre nulos:
    a barra lateral lia daqui e ficava com o ícone genérico mesmo depois de a
    entidade ter cadastrado o brasão.
  */
  timbrado: boolean
  cabecalho: string
  rodape: string
}

/** Alias documental — o Tenant é a Entidade no domínio multi-tenant. */
export type Entidade = Tenant

/**
 * Usuário do sistema. A senha nunca trafega aqui — fica só no mapa de
 * credenciais do mock. `entidadeId` é null apenas para o admin geral (GovPro).
 */
export interface Usuario {
  /** Formato USR-NNN. */
  id: string
  nome: string
  primeiroNome: string
  iniciais: string
  /** 11 dígitos, sem máscara. */
  cpf: string
  email: string
  cargo: string
  /** Matrícula funcional; pode ser a chave de login (ADR-015). Ausente quando não informada. */
  matricula?: string
  /** Número do decreto de nomeação — o comissionado costuma lembrar dele, não da matrícula. */
  decretoNomeacao?: string
  perfilAcesso: PerfilAcesso
  /** Entidade a que pertence. null = admin geral (GovPro, sem entidade). */
  entidadeId: string | null
  /** Secretaria em que atua (nome). */
  secretaria?: string
  /** Último acesso em ISO; atualizado no login. */
  ultimoAcesso: string
  /**
   * A senha ainda é a que o sistema sorteou.
   *
   * Enquanto for verdade a tela avisa, sem travar: a senha é conhecida por quem
   * a entregou, e trocá-la é do interesse de quem recebeu (ADR-022).
   */
  precisaTrocarSenha?: boolean
  ativo: boolean
}

/** Sessão do usuário logado — o que a interface consome. */
export interface Sessao {
  usuario: Usuario
  /** Config da entidade do usuário; null para o admin geral. */
  entidade: Tenant | null
}

export interface EstatisticasDashboard {
  processosAtivos: number
  processosNovosMes: number
  /** Abertos com documento concluído e obrigatório ainda por concluir (ADR-050). */
  processosEmElaboracao: number
  /** Abertos com todos os obrigatórios da modalidade concluídos (ADR-050). */
  processosProntosParaEncerrar: number
  /** Documentos escolhidos no processo que ainda não foram gerados. */
  documentosPendentes: number
  documentosGerados: number
  documentosSemana: number
  etpsConcluidos: number
  taxaConclusao: number
}

/** Indicadores do topo da tela de Documentos Gerados. */
export interface ResumoDocumentos {
  /** Total de documentos armazenados no órgão. */
  total: number
  /** Documentos gerados no mês vigente. */
  esteMes: number
  /** Documentos gerados nos últimos sete dias. */
  ultimosSeteDias: number
}

/**
 * O tipo da manifestação que o processo recebeu (ADR-111 do back-end), pelo
 * código do contrato; o rótulo vem do catálogo em `lib/manifestacoes`.
 */
export type TipoDeManifestacao =
  | "LEGAL_OPINION"
  | "TECHNICAL_OPINION"
  | "ORDER"
  | "AUTHORITY_DECISION"
  | "INTERNAL_CONTROL_NOTE"
  | "CHALLENGE"
  | "CLARIFICATION_REQUEST"
  | "CHALLENGE_RESPONSE"
  | "DEPARTMENT_LETTER"
  | "OTHER"

/** Como o servidor atendeu o apontamento; a situação vem da forma (ADR-111 do back-end). */
export type FormaDeAtendimento =
  | "DOCUMENT_RECTIFICATION"
  | "DOCUMENT_ATTACHMENT"
  | "NOT_APPLICABLE_JUSTIFICATION"
  | "ACTION_BEFORE_SIGNATURE"
  | "PARTIAL_COMPLIANCE"

export type SituacaoDoApontamento = "aberto" | "atendido" | "nao_acolhido"

/** Uma revisão do arquivo da manifestação. Trocar o arquivo cria a seguinte; nada é apagado. */
export interface ArquivoDaManifestacao {
  revisao: number
  vigente: boolean
  nomeDoArquivo: string
  /** "Texto" é o das Pendências internas, que a plataforma escreve (ADR-115 do back-end). */
  formato: "PDF" | "DOCX" | "Texto"
  /** Em bytes. */
  tamanho: number
  sha256: string
  /** Falso no PDF digitalizado: o trecho é conferido na transcrição. */
  temTexto: boolean
  /** O servidor colou o texto desta revisão. */
  transcrito: boolean
  /** A transcrição veio da leitura da imagem pela IA e foi conferida por quem a gravou (ADR-127 do back-end). */
  transcritoPelaIa: boolean
  transcritoPor?: string
  transcritoEm?: string
  anexadoPor: string
  anexadoEm: string
}

/** O parecer, despacho ou outra manifestação que o processo recebeu (ADR-111 do back-end). */
export interface Manifestacao {
  id: string
  tipo: TipoDeManifestacao
  tipoRotulo: string
  emissor: string
  numeroDoEmissor?: string
  protocolo?: string
  /** `AAAA-MM-DD`. */
  emitidaEm?: string
  /** A peça ou as folhas nos autos. */
  peca?: string
  /** Como a tela e a trilha a nomeiam, montado pelo servidor. */
  rotulo: string
  versao: number
  arquivoVigente: ArquivoDaManifestacao
  apontamentosAbertos: number
  abertosQueCondicionam: number
  totalDeApontamentos: number
  criadaPor: string
  criadaEm: string
  excluida: boolean
  excluidaPor?: string
  excluidaEm?: string
  motivoDaExclusao?: string
  /**
   * A homologação que veio no arquivo de outra manifestação (ADR-112 do back-end): não tem arquivo próprio, não
   * troca arquivo nem recebe transcrição, e o texto dela começa onde a de origem a apontou.
   */
  origem?: { manifestacaoId: string; revisao: number }
  /**
   * As Pendências internas (ADR-115 do back-end): a plataforma escreve o texto com as frases levadas dos avisos.
   * Não troca arquivo, não é corrigida nem excluída, não é lida nem conferida pela IA e não recebe item à mão.
   * As Orientações herdadas também são internas.
   */
  interna: boolean
  /**
   * As Orientações herdadas (ADR-126 do back-end): os pontos de atenção que o processo novo trouxe do antigo,
   * escritos pela plataforma na abertura, com as regras do grupo interno.
   */
  herdada: boolean
}

/** Um item do que a manifestação pede, com o trecho literal conferido pelo servidor. */
export interface Apontamento {
  id: string
  manifestacaoId: string
  ordem: number
  resumo: string
  trecho: string
  /** A revisão do arquivo em que o trecho foi conferido. */
  revisaoDeOrigem: number
  pagina?: number
  /** Sem documento, o item é do processo. */
  documentoAlvo?: TipoDocumento
  secaoAlvo?: { codigo: string; titulo: string }
  condicionaSeguimento: boolean
  /** "aviso": levado ao painel de um aviso do texto (ADR-115 do back-end). */
  origem: "manual" | "ia" | "aviso"
  situacao: SituacaoDoApontamento
  situacaoRotulo: string
  forma?: FormaDeAtendimento
  formaRotulo?: string
  nota?: string
  versaoQueAtendeu?: number
  resolvidoPor?: string
  resolvidoEm?: string
  versao: number
  registradoPor: string
  registradoEm: string
}

export interface DetalheDaManifestacao {
  manifestacao: Manifestacao
  /** Da revisão mais nova para a mais antiga. */
  arquivos: ArquivoDaManifestacao[]
  apontamentos: Apontamento[]
}

/** Uma linha do quadro de atendimento do despacho de resposta (ADR-118 do back-end). */
export interface LinhaDoQuadro {
  item: number
  apontamento: string
  /** O trecho literal entre aspas, com a página quando houver. */
  trecho: string
  /** A forma e a situação, ou "Aberto". */
  atendimento: string
  providencia: string
  aberto: boolean
}

/** O texto no molde dos despachos e a prévia do quadro como os apontamentos estão agora; nada gravado. */
export interface PropostaDoDespacho {
  texto: string
  quadro: LinhaDoQuadro[]
  total: number
  abertos: number
  /** A última versão confirmada, que a confirmação manda de volta; 0 quando não há. */
  versao: number
  /** O sigilo do orçamento cobriu valor no texto. */
  avisoDoSigilo?: string
}

/** Um dispositivo que a IA citou no parágrafo e onde ele foi achado nas fontes do item. */
export interface CitacaoConferida {
  texto: string
  origem: string
}

/** Como ficou cada item resolvido na redação pela IA (ADR-119 do back-end). */
export interface ItemRedigido {
  apontamentoId: string
  item: number
  /** Se o parágrafo da IA entrou no texto; senão ficou a frase proposta. */
  redigido: boolean
  /** Por que ficou o texto proposto; nulo quando a IA redigiu. */
  motivo: string | null
  citacoes: CitacaoConferida[]
}

/** O despacho com os parágrafos da IA nos itens resolvidos; nada gravado, como a proposta. */
export interface RedacaoPelaIa extends PropostaDoDespacho {
  itens: ItemRedigido[]
  chamadas: number
  /** O que do processo não foi à IA, e por quê. */
  naoEnviado?: string
}

export interface ArquivoDoDespacho {
  formato: "PDF" | "DOCX"
  nomeDoArquivo: string
  tamanho: number
  sha256: string
}

/** Uma versão confirmada do despacho: o texto, o quadro congelado e os arquivos impressos na confirmação. */
export interface DespachoDeResposta {
  id: string
  versao: number
  texto: string
  /** O quadro como estava na confirmação, em tabela de texto (células separadas por "|"). */
  quadro: string
  total: number
  abertos: number
  criadoPor: string
  criadoEm: string
  arquivos: ArquivoDoDespacho[]
}

/** O despacho de sugestão de arquivamento proposto, sem IA (ADR-123 do back-end). */
export interface PropostaDaSugestaoDeArquivamento {
  texto: string
  /** Os vícios: os apontamentos abertos das manifestações de terceiros. */
  vicios: number
  /** A última versão confirmada, que a confirmação leva de volta. */
  versao: number
  /** O sigilo do orçamento cobriu valor no texto. */
  avisoDoSigilo?: string
}

/** Como ficou o item 3 ou o item 6 na redação pela IA (ADR-124 do back-end). */
export interface ItemDaSugestaoRedigido {
  item: 3 | 6
  /** Se o texto da IA entrou no item; senão ficou o texto proposto. */
  redigido: boolean
  /** Por que ficou o texto proposto; nulo quando a IA redigiu. */
  motivo: string | null
  /** O que a IA orientou e ficou de fora do texto. */
  aviso?: string
  /** As orientações do item 6, cada uma com a origem. */
  orientacoes?: { texto: string; origens: string[] }[]
  citacoes: CitacaoConferida[]
}

/** O despacho de sugestão com os itens 3 e 6 da IA quando ela os redigiu; nada gravado, como a proposta. */
export interface SugestaoRedigidaPelaIa extends PropostaDaSugestaoDeArquivamento {
  itens: ItemDaSugestaoRedigido[]
  /** Os vícios que foram à IA; os de fora passaram do limite de uma chamada. */
  enviados: number
  chamadas: number
}

/** O que a autoridade decidiu diante do despacho de sugestão (ADR-125 do back-end). */
export type DesfechoDaDecisao = "ARCHIVED" | "REVOKED" | "ANNULLED" | "SANITATION"

/** Um registro da decisão da autoridade: a manifestação que o sustenta, o desfecho e, se desfeito, quem, quando e por quê. */
export interface DecisaoDaAutoridade {
  id: string
  manifestacaoId: string
  manifestacaoRotulo: string
  desfecho: DesfechoDaDecisao
  desfechoRotulo: string
  /** Arquivado, revogado e anulado encerram o processo. */
  encerra: boolean
  /** A versão do despacho de sugestão a que a decisão responde. */
  versaoDoDespacho: number
  observacao?: string
  registradaPor: string
  registradaEm: string
  vigente: boolean
  desfeita?: { por: string; em: string; motivo: string }
}

/** Um lado do vínculo entre o processo antigo e o processo novo aberto a partir dele (ADR-126 do back-end). */
export interface VinculoDoProcessoNovo {
  processoId: string
  numero: string
  numeroNoOrgao?: string
}

/** Um candidato a ponto de atenção herdado: um apontamento aberto do antigo ou uma orientação do item 6 do despacho. */
export interface PontoCandidato {
  /** A chave que a abertura devolve ao servidor. */
  chave: string
  origem: string
  resumo: string
  texto: string
}

/** Os dados do processo antigo para o processo novo: o valor estimado vem zerado e o número no órgão em branco. */
export interface DadosDePartida {
  objeto: string
  objetoDemanda?: string
  modalidade: Modalidade
  fundamentoDaDispensa?: FundamentoDaDispensa
  formaDaDispensa?: FormaDaDispensa
  naturezaDoObjeto?: NaturezaDoObjeto
  secretariaId?: string
  secretariaNome: string
  fundamentoLegal?: string
  urgente: boolean
  documentos: TipoDocumento[]
}

/** A proposta do processo novo a partir do antigo (ADR-126 do back-end). */
export interface PropostaDoProcessoNovo {
  /** O processo antigo. */
  processoId: string
  numero: string
  numeroNoOrgao?: string
  dados: DadosDePartida
  candidatos: PontoCandidato[]
}

/** O que a abertura do processo novo leva ao servidor: os dados revisados e as chaves dos pontos escolhidos. */
export interface AberturaDoProcessoNovo {
  objeto: string
  objetoDemanda?: string
  modalidade: Modalidade
  fundamentoDaDispensa?: FundamentoDaDispensa
  formaDaDispensa?: FormaDaDispensa
  naturezaDoObjeto?: NaturezaDoObjeto
  secretaria: string
  valorEstimado: number
  fundamentoLegal?: string
  numeroNoOrgao?: string
  urgente: boolean
  documentos: TipoDocumento[]
  pontos: string[]
}

/** O processo novo aberto, com quantos pontos de atenção herdou. */
export interface ProcessoNovoAberto {
  processoId: string
  numero: string
  pontosHerdados: number
}

/** Uma versão confirmada do despacho de sugestão de arquivamento, com os arquivos impressos na confirmação. */
export interface SugestaoDeArquivamento {
  id: string
  versao: number
  texto: string
  vicios: number
  criadoPor: string
  criadoEm: string
  arquivos: ArquivoDoDespacho[]
}

/** O texto em que o trecho é conferido: o extraído do arquivo ou a transcrição. */
export interface TextoDaManifestacao {
  revisao: number
  fonte: "extraido" | "transcricao" | "nenhum"
  texto: string
  /** O arquivo vigente não tem texto, e ninguém colou a transcrição ainda. */
  precisaTranscricao: boolean
}

/** Os dados da manifestação como o formulário os envia; em branco, o opcional fica sem valor. */
export interface DadosDaManifestacao {
  tipo: TipoDeManifestacao
  emissor: string
  numeroDoEmissor: string
  protocolo: string
  emitidaEm: string
  peca: string
}

export interface ApontamentoInput {
  resumo: string
  trecho: string
  pagina: number | null
  documentoAlvo: TipoDocumento | null
  secaoAlvo: string | null
  condicionaSeguimento: boolean
}

export interface AtendimentoInput {
  forma: FormaDeAtendimento
  nota: string
  versaoQueAtendeu: number | null
}

/* ── Atender apontamentos no editor (ADR-114 do back-end) ──────────────────── */

/** Um apontamento do documento, como o editor e a geração o mostram. */
export interface ApontamentoDoDocumento {
  apontamento: Apontamento
  /** O rótulo da manifestação, como "Parecer jurídico nº 9/2026 · Procuradoria". */
  manifestacao: string
  /** A situação da última conferência, quando há e não está desatualizada. */
  conferencia?: SituacaoDaConferencia
  /** Por que o "Atender com IA" o traz desmarcado. Sem ele, vem marcado. */
  motivoDesmarcado?: string
  /** Os pares "onde se lê, leia-se" do trecho (ADR-116 do back-end): com eles, o item oferece a troca literal. */
  trocas: TrocaOndeSeLe[]
}

/** Um par "onde se lê, leia-se", como o trecho da manifestação o traz. */
export interface TrocaOndeSeLe {
  ondeSeLe: string
  leiaSe: string
}

/** A troca literal na seção (ADR-116 do back-end). Nada foi gravado: o texto entra quando o servidor salva. */
export interface TrocaNaSecao {
  /** O texto com as trocas; o enviado quando nenhum item trocou. */
  conteudo: string
  /** Os itens trocados. */
  apontamentoIds: string[]
  /** Os que não trocaram, com o rótulo e o motivo. */
  recusados: { apontamentoId: string; item: string; motivo: string }[]
}

export interface ApontamentosDoDocumento {
  itens: ApontamentoDoDocumento[]
  /** Os itens atendidos por retificação que esperam a versão, prontos para o detalhe. */
  detalheDaRetificacao?: string
  /**
   * Os pontos de atenção herdados ainda abertos no processo (ADR-126 do back-end): valem para todo documento e não
   * entram nos itens, porque não têm documento.
   */
  herdadosAbertos: number
}

/* ── Leitura da manifestação pela IA (ADR-112 do back-end) ─────────────────── */

/** Um parágrafo como vai à IA: já mascarado, com o tipo de cada dado tirado e nunca o valor. */
export interface ParagrafoDaLeitura {
  indice: number
  pagina?: number
  texto: string
  dadosMascarados: DadoMascarado["tipo"][]
}

/** O que a IA receberia, sem chamá-la. */
export interface PreviaDaLeitura {
  revisao: number
  /** As páginas do original; ausente quando não se sabe (DOCX, transcrição). */
  paginas?: number
  paragrafos: ParagrafoDaLeitura[]
  /** O número do processo que a manifestação cita no começo, comparado com o do processo. */
  processo: { citados: string[]; esperado?: string; confere: boolean; diverge: boolean }
  /** Já há homologação ligada a esta revisão: a leitura não propõe outra. */
  homologacaoJaLigada: boolean
  maxChamadas: number
  tamanhoDaChamada: number
  maxApontamentos: number
}

/** Um apontamento que a IA propôs. Nada está gravado: o servidor confere, edita e marca. */
export interface PropostaDaLeitura {
  indice: number
  resumo: string
  trecho: string
  pagina?: number
  documentoAlvo?: TipoDocumento
  secaoAlvo?: { codigo: string; titulo: string }
  condicionaSeguimento: boolean
  /** A homologação cita o item: ele condiciona o seguimento. */
  citadoPelaHomologacao: boolean
  /** O trecho é da homologação, e o apontamento vai nela. */
  naHomologacao: boolean
  /** O item já registrado com o mesmo trecho: a proposta vem desmarcada. */
  itemJaRegistrado?: number
  /** O pedido é sobre um documento que o processo não prevê: não há alvo a escolher. */
  documentoForaDoProcesso?: TipoDocumento
  /** O que conferir na marca de condição, quando o texto não é claro. */
  avisoDaCondicao?: string
  /** A seção é a do modelo que o documento usaria: ele ainda não foi aberto ou dividido. */
  secaoPrevista?: boolean
  /** Os itens de outras manifestações que o pedido cita, com o que dizem e a situação de cada um. */
  refereA?: { manifestacao: string; item: string; texto?: string; situacao?: SituacaoDoApontamento }[]
}

/** O parágrafo lido que parece pedir algo e ficou sem proposta. */
export interface PedidoSemProposta {
  paragrafo: number
  pagina?: number
  trecho: string
}

export interface LeituraDaIa {
  revisao: number
  propostas: PropostaDaLeitura[]
  /** Onde começa a homologação que veio no mesmo arquivo. */
  homologacao?: { inicio: number; pagina?: number; abertura: string }
  homologacaoJaLigada: boolean
  paragrafosEnviados: number
  chamadas: number
  /** A IA achou mais do que o limite: o resto se lê pelo intervalo de páginas. */
  maisApontamentos: boolean
  /** O primeiro parágrafo que não foi lido. */
  sobra?: { paragrafo: number; pagina?: number }
  /** A IA falhou no meio: o que ela leu antes está aqui. */
  interrompida?: boolean
  semProposta?: PedidoSemProposta[]
}

export interface EnvioDaLeitura {
  revisao: number
  tirados: number[]
  paginaInicial: number | null
  paginaFinal: number | null
  ciencia: boolean
}

export interface ConfirmacaoDaLeitura {
  revisao: number
  itens: { apontamento: ApontamentoInput; naHomologacao: boolean }[]
  homologacao: { inicio: number; dados: DadosDaManifestacao } | null
}

export interface LeituraConfirmada {
  apontamentos: Apontamento[]
  homologacao?: Manifestacao
}

/* ── Leitura da imagem pela IA (ADR-127 do back-end) ───────────────────────── */

/** O que iria à IA do PDF sem texto, sem chamá-la: as páginas, as chamadas e o tamanho. */
export interface PreviaDaLeituraDaImagem {
  revisao: number
  nomeDoArquivo: string
  /** Em bytes, o arquivo guardado. */
  tamanho: number
  paginas: number
  paginaInicial: number
  paginaFinal: number
  chamadas: number
  /** Em bytes, só as páginas escolhidas, recortadas do arquivo. */
  bytesEnviados: number
  /** O arquivo passa do limite de uma leitura: o servidor só lê com o intervalo escolhido. */
  intervaloObrigatorio: boolean
  homologacaoJaLigada: boolean
  maxPaginas: number
  maxPaginasPorChamada: number
  maxApontamentos: number
}

export interface EnvioDaLeituraDaImagem {
  revisao: number
  paginaInicial: number | null
  paginaFinal: number | null
  ciencia: boolean
}

/** A transcrição de uma página, no número dela no arquivo. */
export interface PaginaTranscrita {
  pagina: number
  texto: string
  /** A IA não a devolveu: sem texto, o servidor transcreve ou diz que está em branco. */
  naoLida?: boolean
}

/** A transcrição e as propostas da IA. Nada está gravado: o servidor confere cada página com o arquivo. */
export interface LeituraDaImagem {
  revisao: number
  paginaInicial: number
  paginaFinal: number
  paginas: PaginaTranscrita[]
  propostas: PropostaDaLeitura[]
  /** A linha em que começa a homologação que veio no mesmo arquivo. */
  homologacao?: { pagina?: number; abertura: string }
  homologacaoJaLigada: boolean
  chamadas: number
  bytesEnviados: number
  /** A IA achou mais do que o limite: o resto se lê pelo texto, depois de gravar a transcrição. */
  maisApontamentos: boolean
  /** A IA falhou no meio da leitura do texto: o que ela propôs antes está aqui. */
  interrompida?: boolean
  semProposta?: PedidoSemProposta[]
  /** O número do processo citado na transcrição, comparado com o do processo. */
  processo: { citados: string[]; esperado?: string; confere: boolean; diverge: boolean }
}

export interface ConfirmacaoDaLeituraDaImagem {
  revisao: number
  /** A versão da manifestação quando a leitura voltou: a mudança no meio é recusada. */
  versao: number
  paginas: PaginaTranscrita[]
  itens: { apontamento: ApontamentoInput; naHomologacao: boolean }[]
  homologacao: { abertura: string; dados: DadosDaManifestacao } | null
}

/* ── Conferência dos apontamentos (ADR-113 do back-end) ─────────────────── */

export type SituacaoDaConferencia = "sem_divergencia" | "nos_autos" | "no_texto" | "possivel_divergencia" | "indeterminada"

/** O que o código acha nos autos, sem IA. */
export interface FatosDosAutos {
  /** Os documentos pedidos pelo nome que já estão no processo, com onde estão ("v2", "versão 0, peça 4"). */
  documentosNosAutos: { documento: TipoDocumento; onde: string }[]
  /** O item pede a dotação orçamentária, e ela está informada. */
  dotacaoNosAutos: boolean
  /** As outras peças pedidas pelo nome que já estão nos autos ("Parecer nº 1, de 02/12/2026"). */
  outrasPecas: string[]
  /** Itens já atendidos com o mesmo alvo e um artigo citado em comum. */
  parecidosAtendidos: { apontamentoId: string; manifestacaoId: string; manifestacao: string; ordem: number }[]
}

/** A última conferência pela IA, já conferida pelo validador do servidor. */
export interface ConferenciaDoApontamento {
  situacao: SituacaoDaConferencia
  explicacao: string
  documento?: TipoDocumento
  /** Na possível divergência: o trecho do pedido e o da norma, ambos literais. */
  trechoDoPedido?: string
  norma?: { citacao: string; dispositivo?: string; trecho?: string; doOrgao: boolean }
  /** Já está no texto: de que seção é o trecho que atende ao pedido. */
  daSecao?: { origem: string; trecho: string }
  /** Não há norma cadastrada que trate do ponto. */
  semNorma: boolean
  /** O resumo, o trecho ou o documento alvo mudou depois da conferência. */
  desatualizada: boolean
  conferidaPor: string
  conferidaEm: string
}

export interface ConferenciaDoItem {
  apontamentoId: string
  ordem: number
  situacao: SituacaoDoApontamento
  fatos: FatosDosAutos
  ultima?: ConferenciaDoApontamento
}

export interface ConferenciaDosApontamentos {
  itens: ConferenciaDoItem[]
  /** Na conferência: os conferidos agora, os que ficaram de fora do envio (passaram de 15 itens ou do tamanho) e as chamadas feitas. */
  conferidos: string[]
  naoConferidos: string[]
  chamadas: number
  /** O que do processo não foi à IA, e por quê. */
  aviso?: string
}

/** O que vai à IA, sem chamá-la. */
export interface PreviaDaConferencia {
  processo: {
    objeto: string
    modalidade: string
    natureza?: string
    fundamento?: string
    valor: string
    documentos: string[]
    dotacao: boolean
    contextos: string[]
    urgente: boolean
  }
  /** O que do processo não vai à IA, e por quê. */
  aviso?: string
  itens: {
    apontamentoId: string
    ordem: number
    resumo: string
    trecho: string
    dadosMascarados: DadoMascarado["tipo"][]
    normas: string[]
    /** As seções e o que o processo já diz do item, que vão junto. */
    secoes: string[]
    autos: string[]
    /** Sem norma no acervo: não vai, e fica indeterminado. */
    semNorma: boolean
    /** Cabe nas chamadas. */
    cabe: boolean
  }[]
  chamadas: number
  maxChamadas: number
  tamanhoDaChamada: number
}

export interface EnvioDaConferencia {
  tirados: string[]
  ciencia: boolean
}

/** O tipo do aviso sem IA do texto do documento (ADR-115 do back-end). */
export type TipoDeAvisoDoTexto =
  | "pendencia"
  | "marcador"
  | "lei_revogada"
  | "norma_revogada"
  | "outro_processo"
  | "acordao"
  | "chatbot"
  /** A sugestão da IA que o servidor ainda não conferiu; "Ciente" a dá por conferida (ADR 188). */
  | "sugestao_da_ia"

/**
 * Um aviso do texto, recalculado a cada leitura. Some com "Ciente" e volta se a
 * frase mudar; a pendência e o marcador também podem ir ao painel.
 */
export interface AvisoDoTexto {
  /** O hash do tipo, da seção e da frase: identifica o aviso naquele trecho. */
  chave: string
  tipo: TipoDeAvisoDoTexto
  tipoRotulo: string
  /** A pendência e o marcador: os que vão ao painel. */
  vaiAoPainel: boolean
  secao?: { codigo: string; titulo?: string }
  /** O que foi achado: "R$ XX", "Lei 8.666/1993". */
  assunto: string
  frase: string
  /** O item das Pendências internas, quando o aviso já foi levado ao painel. */
  apontamentoId?: string
}

/** O dado que mudou noutro documento ou no cadastro e ainda aparece no texto (ADR-115 do back-end). */
export interface AvisoDeCoerencia {
  id: string
  secao?: { codigo: string; titulo?: string }
  /** O cadastro do processo, ou a versão do documento de onde o dado saiu. */
  origem: { tipo: "cadastro" } | { tipo: "versao"; documento: string; versao: number }
  dadoRotulo: string
  antes: string
  /** Sem valor quando o dado saiu. */
  depois?: string
  frase: string
  criadoEm: string
}

/** Uma seção de outro documento do processo que a seção reaproveita (§178). */
export interface OrigemDaSecao {
  /** A seção que recebe. */
  secao: string
  documento: TipoDocumento
  secaoDeOrigem: string
  titulo: string
  /** O documento e a versão, prontos para a tela: "ETP, versão 2". */
  rotulo: string
  /** O texto de agora; ausente quando a origem ficou vazia ou deixou de ser oferecida. */
  texto?: string
  /** O resumo do texto de agora, que a gravação devolve ao servidor. */
  resumo?: string
  /** O texto de quando foi trazido; ausente se nunca foi, ou se a origem mudou antes de salvar. */
  textoTrazido?: string
  /** Foi a IA que leu a origem, para redigir a proposta aceita; o servidor não copiou o texto. */
  lidaPelaIa: boolean
  /** A origem mudou depois de trazida. */
  mudou: boolean
  /** O processo encerrado de onde este recomeçou, quando o texto vem dele, sem os valores (§180). */
  processoAnterior?: string
}

/** A origem que a pessoa trouxe para a seção e a gravação ainda não levou. */
export interface OrigemUsada {
  documento: TipoDocumento
  secaoDeOrigem: string
  resumo: string
}

/** O que venceu na pesquisa de preços, no edital e no aviso, ou a estimativa preliminar, no TR (§199). */
export interface AvisoDaPesquisa {
  codigo: string
  mensagem: string
  fundamento: string
}

/** O texto diz diferente do que o processo decidiu: escolha do edital, plano anual ou contexto retirado (§213). */
export interface AvisoDeEscolha {
  codigo: string
  mensagem: string
  secao?: { codigo: string; titulo?: string }
}

export interface AvisosDoDocumento {
  avisos: AvisoDoTexto[]
  coerencia: AvisoDeCoerencia[]
  pesquisa: AvisoDaPesquisa[]
  escolhas: AvisoDeEscolha[]
}

/** Uma manifestação na ordem das rodadas do quadro do caminho. */
export interface RodadaDoQuadro {
  manifestacaoId: string
  rotulo: string
  emitidaEm: string | null
  total: number
  abertos: number
}

/** O item aberto que voltou a um ponto já dado como atendido numa manifestação anterior. */
export interface PontoQueVoltou {
  apontamentoId: string
  rotulo: string
  rotuloAnterior: string
  /** O item anterior não foi acolhido, em vez de atendido. */
  naoAcolhido: boolean
  documento: string
  secao: string
}

/** O item que fala da modalidade, aberto ou não. */
export interface ModalidadeQuestionada {
  apontamentoId: string
  rotulo: string
  resumo: string
  aberto: boolean
}

/** Um ponto atingido pelos apontamentos abertos: documento e seção, ou o processo todo. */
export interface PontoAtingido {
  documento: string | null
  secao: string | null
  abertos: number
  condicionam: number
  assuntos: string[]
}

/** O maior valor em R$ citado numa seção de estimativa. */
export interface ValorCitado {
  documento: string
  secao: string
  valor: number
}

/**
 * O quadro do caminho (ADR-121 do back-end): o que pesa, nos autos, entre
 * retificar, responder ou recomeçar. Sem IA e sem sugestão de caminho.
 */
export interface QuadroDoCaminho {
  fase: { editalPublicadoEm: string | null; sinais: string[]; haLicitantes: boolean }
  tempo: { abertoEm: string; idadeEmDias: number; atravessouOExercicio: boolean }
  rodadas: { manifestacoes: RodadaDoQuadro[]; voltaram: PontoQueVoltou[]; modalidade: ModalidadeQuestionada[] }
  alcance: { abertos: number; condicionam: number; pontos: PontoAtingido[]; assuntos: string[] }
  valores: { cadastro: number; citados: ValorCitado[]; divergem: boolean }
}

/** Os três caminhos diante das manifestações (ADR-122 do back-end). */
export type CaminhoDoProcesso = "retificar" | "responder" | "recomecar"

/** Um apontamento ligado a um motivo ou a uma observação da IA. */
export interface ApontamentoLigado {
  apontamentoId: string
  rotulo: string
}

/**
 * "Avaliar caminho" (ADR-122 do back-end): os três caminhos com o que cada um
 * exige, montados pelo servidor; a última sugestão da IA, se houve; e a
 * escolha vigente do servidor.
 */
export interface AvaliacaoDoCaminho {
  opcoes: { caminho: CaminhoDoProcesso; rotulo: string; exige: string[] }[]
  abertos: number
  avaliacao: {
    id: string
    sugerido: CaminhoDoProcesso
    rotuloSugerido: string
    motivos: { texto: string; apontamentos: ApontamentoLigado[] }[]
    observacoes: { caminho: CaminhoDoProcesso; texto: string; apontamentos: ApontamentoLigado[] }[]
    abertos: number
    enviados: number
    /** Os apontamentos abertos mudaram depois da avaliação. */
    anteriorAosAutos: boolean
    avaliadaPor: string
    avaliadaEm: string
  } | null
  escolha: {
    caminho: CaminhoDoProcesso
    rotulo: string
    avaliacaoId: string | null
    nota: string | null
    /** Nulo quando a escolha foi feita sem avaliação da IA. */
    seguiuASugestao: boolean | null
    escolhidaPor: string
    escolhidaEm: string
  } | null
}

export interface EscolhaDoCaminho {
  caminho: CaminhoDoProcesso
  avaliacaoId: string | null
  nota: string | null
}

/** O assunto comparado entre os documentos do processo (§179). */
export interface DivergenciaDoProcesso {
  /** Muda quando algum lado passa a dizer outra coisa. */
  chave: string
  /** "prazo de entrega", "vigência do contrato". */
  assunto: string
  /** O item da demanda, na divergência de quantidade. */
  item?: string
  lados: LadoDaDivergencia[]
  /** Por que fica como está; ausente enquanto está aberta. */
  justificativa?: { texto: string; em: string; por?: string }
}

/** O que um documento, ou o cadastro do processo, diz sobre o assunto. */
export interface LadoDaDivergencia {
  /** Ausente quando é o cadastro do processo. */
  documento?: TipoDocumento
  /** Ausente no cadastro e no arquivo feito fora que ainda não foi dividido. */
  secao?: string
  titulo?: string
  valor: string
  frase: string
}
