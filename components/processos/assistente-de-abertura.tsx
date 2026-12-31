"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import {
  Button,
  Checkbox,
  ChoiceCard,
  DateInput,
  Dropdown,
  FileUpload,
  FormField,
  InfoBanner,
  Input,
  MoneyInput,
  StepIndicator,
  Tag,
  Textarea,
  ValidationMsg,
} from "@/components/ui";
import {
  IconBuilding,
  IconCart,
  IconCheck,
  IconClipboard,
  IconFile,
  IconGavel,
  IconLock,
  IconMessageCircle,
  IconTrophy,
  IconZap,
} from "@/components/ui/icons";
import {
  useAbrirProcessoNovo,
  useConfigTenant,
  useCriarProcesso,
  useEnviarDocumentosDoIncorporado,
  useEspacoExterno,
  useLerDocumento,
  usePerfil,
  useRegistrarCompletarComIa,
  useAnaliseDosCaminhos,
  useProporTipoDaDemanda,
} from "@/lib/api/hooks";
import type { Necessidade, TipoDaDemanda } from "@/lib/api/enquadramento-client";
import type { ChaveDoEnvio, DocumentosDoEnvio, ResultadoDoEnvio } from "@/lib/api/documento-externo-client";
import { TituloDaPagina } from "@/components/layout/titulo-da-pagina";
import { Lista } from "@/components/shared/lista";
import { useToast } from "@/components/shared/providers";
import { EspacoDoOrgao } from "@/components/processos/documento-externo";
import { emLista } from "@/lib/implantacao/prontidao";
import { useErrosDepoisDoCampo } from "@/components/processos/erros-depois-do-campo";
import type { LeiturasDaLista } from "@/components/processos/leitura-do-arquivo";
import { SugestoesDoCampo } from "@/components/processos/sugestoes-do-campo";
import { CompletarComIa } from "@/components/processos/completar-com-ia";
import {
  DfdsDoIncorporado,
  OutrasPecasDaLista,
  VersoesDoTipo,
  type DfdDoAssistente,
  type PecaDoAssistente,
  type VersaoDoAssistente,
} from "@/components/processos/documentos-da-incorporacao";
import {
  CATALOGO,
  REGRA_DA_DISPENSA,
  agruparAnexos,
  documentosDaModalidade,
  ehObrigatorio,
  orientacaoDosDocumentos,
  ordenar,
  regraDe,
  totalSecoes,
} from "@/lib/documentos";
import {
  CaminhoInadequado,
  CaminhosDaContratacao,
  ConfirmarTipo,
  EscolhaDoTipo,
  type RespostasDoEnquadramento,
  SEM_RESPOSTAS,
} from "@/components/processos/caminhos-da-contratacao";
import { NaturezaDoObjetoEmPilulas } from "@/components/processos/natureza-do-objeto";
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import {
  pontosHerdadosPorExtenso,
  problemaNaDescricao,
  problemaNoNumeroDoProcessoNovo,
  problemaNoObjetoDaDemanda,
  rotuloDaModalidade,
} from "@/lib/dominio";
import { rotaDaConferenciaDaDivisao, rotaDoProcesso } from "@/lib/documentos/rotas";
import { dataBrasiliaISO, formatBRL, formatData, parseValorBR } from "@/lib/format";
import {
  documentosDoIncorporado,
  pendenciasDoEnvio,
  problemaDeEspaco,
  problemaNaPeca,
  LEI_14133_PUBLICADA,
  problemaNaAberturaNoOrgao,
  problemaNasVersoes,
  problemaNoArquivoDoDfd,
  problemaNoNumeroDoIncorporado,
  problemaNoNumeroNoOrgao,
  tamanhosDasPecas,
  tamanhosDasVersoes,
  tiposComArquivo,
  type PendenciasDoEnvio,
  aplicarDaIa,
  aplicarSugestoes,
  arquivoLegivel,
  camposQueFicaram,
  camposVazios,
  fontesDaIa,
  juntarSugestoes,
  opcoesDaIa,
  opcoesDasDivergencias,
  type ResultadoDoCompletar,
  type SugestoesDosDados,
  comDataLida,
  comPecaLida,
  descricaoDaNecessidade,
  descreveAquisicao,
  fontesLidas,
  moverArquivo,
  naturezaDaNecessidade,
  sugestoesDosDados,
  type CampoLido,
  type DestinoDoArquivo,
  type EstadoDaLeitura,
  type ValoresDosCampos,
  valorDaNecessidade,
} from "@/lib/dominio";
import { guardarPendencias } from "@/lib/navegador/pendencias-da-incorporacao";
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import { useValorEstavel } from "@/lib/navegador/valor-estavel"
import {
  type AnexoExternoInput,
  FORMA_DA_DISPENSA,
  FUNDAMENTO_DA_DISPENSA,
  type NaturezaDoObjeto,
  MODALIDADE_LABEL,
  type FormaDaDispensa,
  type FundamentoDaDispensa,
  type Modalidade,
  type PropostaDoProcessoNovo,
  type TipoDocumento,
} from "@/lib/types";

const modalidades: Array<{
  key: string;
  valor: Modalidade;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    key: "pregao",
    valor: "Pregão Eletrônico",
    desc: "Para bens e serviços comuns, que o mercado especifica de forma usual (Art. 6º, XLI)",
    icon: <IconCart size={22} />,
  },
  {
    key: "concorrencia",
    valor: "Concorrência",
    desc: "Para bens e serviços especiais e obras e serviços de engenharia (Art. 6º, XXXVIII)",
    icon: <IconBuilding size={22} />,
  },
  {
    key: "concurso",
    valor: "Concurso",
    desc: "Para escolha de trabalho técnico, científico ou artístico",
    icon: <IconTrophy size={22} />,
  },
  {
    key: "leilao",
    valor: "Leilão",
    desc: "Para o órgão vender bens móveis ou imóveis, nunca para comprar (Art. 6º, XL)",
    icon: <IconGavel size={22} />,
  },
  {
    key: "dialogo",
    valor: "Diálogo Competitivo",
    desc: "Para soluções que o órgão não consegue definir sozinho, nas condições do Art. 32",
    icon: <IconMessageCircle size={22} />,
  },
  {
    key: "dispensa",
    valor: "Dispensa Art. 75",
    desc: "Hipóteses do Art. 75 da Lei 14.133/21, direta ou com disputa",
    icon: <IconZap size={22} />,
  },
  {
    key: "inexigibilidade",
    valor: "Inexigibilidade",
    desc: "Quando a competição é inviável (Art. 74 da Lei 14.133/21)",
    icon: <IconLock size={22} />,
  },
  {
    key: "credenciamento",
    valor: "Credenciamento",
    desc: "Para credenciar todos os interessados que cumpram os requisitos (Arts. 78, I, e 79)",
    icon: <IconClipboard size={22} />,
  },
];

/** O credenciamento é procedimento auxiliar, e a contratação direta não é licitação: a tela não os mistura às modalidades. */
const gruposDeCaminho: Array<{ titulo: string; chaves: string[] }> = [
  { titulo: "Modalidades de Licitação (Art. 28)", chaves: ["pregao", "concorrencia", "concurso", "leilao", "dialogo"] },
  { titulo: "Contratação Direta (Arts. 74 e 75)", chaves: ["dispensa", "inexigibilidade"] },
  { titulo: "Procedimento Auxiliar (Art. 78)", chaves: ["credenciamento"] },
];

/**
 * Classes do estado selecionado por tipo. Ficam aqui como literais porque o
 * Tailwind não enxerga classe montada em tempo de execução — o resto dos
 * metadados do documento vem do catálogo.
 */
const CLASSES_SELECAO: Record<
  TipoDocumento,
  { card: string; chip: string; check: string }
> = {
  Cotação: {
    card: "border-doc-cotacao bg-doc-cotacao-bg",
    chip: "border-doc-cotacao bg-doc-cotacao-bg text-doc-cotacao",
    check: "border-doc-cotacao bg-doc-cotacao",
  },
  ETP: {
    card: "border-doc-etp bg-doc-etp-bg",
    chip: "border-doc-etp bg-doc-etp-bg text-doc-etp",
    check: "border-doc-etp bg-doc-etp",
  },
  Mapa: {
    card: "border-doc-mapa bg-doc-mapa-bg",
    chip: "border-doc-mapa bg-doc-mapa-bg text-doc-mapa",
    check: "border-doc-mapa bg-doc-mapa",
  },
  TR: {
    card: "border-doc-tr bg-doc-tr-bg",
    chip: "border-doc-tr bg-doc-tr-bg text-doc-tr",
    check: "border-doc-tr bg-doc-tr",
  },
  Edital: {
    card: "border-doc-edital bg-doc-edital-bg",
    chip: "border-doc-edital bg-doc-edital-bg text-doc-edital",
    check: "border-doc-edital bg-doc-edital",
  },
  // As cores do Edital: o aviso faz na dispensa o papel do edital na licitação.
  Aviso: {
    card: "border-doc-edital bg-doc-edital-bg",
    chip: "border-doc-edital bg-doc-edital-bg text-doc-edital",
    check: "border-doc-edital bg-doc-edital",
  },
  Contrato: {
    card: "border-doc-contrato bg-doc-contrato-bg",
    chip: "border-doc-contrato bg-doc-contrato-bg text-doc-contrato",
    check: "border-doc-contrato bg-doc-contrato",
  },
};

/** Todos os tipos, na ordem do fluxo: ao incorporar, qualquer um pode ter arquivo. */
const TODOS_OS_TIPOS = ordenar(Object.keys(CATALOGO) as TipoDocumento[]);

/** O rótulo de uma lista do envio, para dizer o que faltou. */
const rotuloDoEnvio = (chave: ChaveDoEnvio) =>
  chave === "DFD" ? "DFD" : chave === "Outras" ? "Outras Peças dos Autos" : CATALOGO[chave].titulo;

const headingClasses =
  "m-0 mb-1.5 font-display text-2xl font-extrabold tracking-tight text-text-1";
const subtextClasses = "m-0 mb-6 text-md text-text-3";
const labelClasses = "text-base font-semibold text-text-2";

/**
 * Abrir um processo novo ou incorporar um que já existe no órgão.
 *
 * <p>Os dois caminhos são o mesmo assistente (ADR-103 do back-end): o processo
 * incorporado é um processo como outro, com a modalidade, a secretaria e os
 * documentos de sempre. O que muda é a identificação: ao incorporar, o número
 * no órgão é obrigatório e a data em que o processo abriu lá também.
 *
 * <p>O processo novo a partir do antigo (ADR-126 do back-end) também passa por
 * aqui: os passos vêm preenchidos com os dados do antigo para revisar, o valor
 * estimado zerado, o número no órgão em branco e sem DFD, e um último passo
 * escolhe os pontos de atenção que o processo novo herda.
 */
export function AssistenteDeAbertura(
  props: { modo: "novo" | "incorporar" } | { modo: "recomecar"; partida: PropostaDoProcessoNovo },
) {
  const { modo } = props;
  const incorporar = modo === "incorporar";
  const partida = props.modo === "recomecar" ? props.partida : undefined;
  const dados = partida?.dados;
  const router = useRouter();
  const { data: tenant, isSuccess: tenantCarregado } = useConfigTenant();
  const criarProcesso = useCriarProcesso();
  const abrirProcessoNovo = useAbrirProcessoNovo(partida?.processoId ?? "");
  const enviarDocumentos = useEnviarDocumentosDoIncorporado();
  // O espaço do órgão para os documentos de fora (ADR-106 do back-end): só
  // quem incorpora anexa, e só então vale a leitura.
  const espacoExterno = useEspacoExterno(incorporar ? (tenant?.id ?? "") : "");
  const showToast = useToast();
  const perfil = usePerfil();

  // Só depois da resposta: enquanto carrega, a lista vazia é ausência de dado,
  // e não ausência de secretaria.
  const semSecretariaCadastrada =
    tenantCarregado && (tenant?.secretarias.length ?? 0) === 0;

  const [step, setStep] = useState(1);
  const raiz = useRef<HTMLDivElement>(null);
  /** Troca de passo e volta ao começo da tela: o primeiro campo do passo novo não pode nascer escondido. */
  const irParaOPasso = (novo: number) => {
    setStep(novo);
    raiz.current?.scrollIntoView({ block: "start" });
  };
  /*
    Ao incorporar (§154), a modalidade é a vigente, e os documentos vêm antes
    dos dados: de qualquer tipo, com todas as versões, cada arquivo anexado como
    versão 0 (ADR-105 do back-end). A revisão fecha, antes de criar. O processo
    novo não tem documento feito fora.
  */
  const passos = incorporar
    ? ["Modalidade Vigente", "Documentos do Processo", "Dados do Processo", "Revisão"]
    : partida
      ? ["Modalidade", "Identificação", "Documentos", "Pontos Herdados"]
      : ["Necessidade", "Identificação", "Documentos"];
  const ultimoPasso = passos.length;
  const passo = passos[step - 1];
  const naNecessidade = passo === "Necessidade";
  const naModalidade = naNecessidade || passo === "Modalidade" || passo === "Modalidade Vigente";
  const nosDados = passo === "Identificação" || passo === "Dados do Processo";

  // Passo 1 — modalidade
  const [modalidade, setModalidade] = useState(
    dados ? (modalidades.find((m) => m.valor === dados.modalidade)?.key ?? "") : "",
  );
  /*
    O inciso do Art. 75. Só a dispensa o tem, e o artigo tem dezoito incisos —
    só dois com limite de valor. Sem esta declaração, ou a plataforma alerta
    sobre valor numa dispensa por emergência, ou cala onde precisa falar (§77).
  */
  const [fundamentoDaDispensa, setFundamentoDaDispensa] = useState<FundamentoDaDispensa | "">(
    dados?.fundamentoDaDispensa ?? "",
  );
  /*
    Direta ou com disputa (ADR-046): as duas são contratação direta, mas pedem
    documentos diferentes — a com disputa tem o Aviso no lugar do edital e as
    opções do pregão. Sem esta escolha não há como sugerir os documentos certos.
  */
  const [formaDaDispensa, setFormaDaDispensa] = useState<FormaDaDispensa | "">(dados?.formaDaDispensa ?? "");
  const [naturezaDoObjeto, setNaturezaDoObjeto] = useState<NaturezaDoObjeto | "">(dados?.naturezaDoObjeto ?? "");

  /*
    A análise da necessidade (decisão 206; ADR-197 do back-end), só no processo
    novo: o que se respondeu, se a análise foi pedida, se a pessoa já sabe o
    caminho e por que segue por um que a lei não admite.
  */
  const [respostas, setRespostas] = useState<RespostasDoEnquadramento>(SEM_RESPOSTAS);
  const [analisar, setAnalisar] = useState(false);
  const [jaSei, setJaSei] = useState(false);
  const [justificativaDoCaminho, setJustificativaDoCaminho] = useState("");
  // O tipo que a IA propôs e o servidor ainda não confirmou (decisão 214; ADR-226 do back-end).
  const [tipoDaIa, setTipoDaIa] = useState<TipoDaDemanda | "">("");
  // O servidor recusou o tipo proposto: escolhe na lista.
  const [escolherTipo, setEscolherTipo] = useState(false);
  // O que a necessidade preencheu sozinha: só isso ela pode trocar depois.
  const [daNecessidade, setDaNecessidade] = useState({ objeto: "", natureza: "", valor: "" });

  // Passo 2 — identificação
  const [secretaria, setSecretaria] = useState(dados?.secretariaId ?? "");
  const [objeto, setObjeto] = useState(dados?.objeto ?? "");
  const [objetoDemanda, setObjetoDemanda] = useState(dados?.objetoDemanda ?? "");
  // O número do processo no sistema do órgão (ADR-096 do back-end), quando já existe.
  const [numeroNoOrgao, setNumeroNoOrgao] = useState("");
  // A data em que o processo abriu no órgão: só ao incorporar (ADR-103 do back-end).
  const [abertoNoOrgaoEm, setAbertoNoOrgaoEm] = useState("");
  const [dfdFile, setDFDFile] = useState<string | null>(null);
  // O arquivo, e não só o nome: é ele que sobe e vira o primeiro DFD anexado.
  const [dfdConteudo, setDfdConteudo] = useState<File | null>(null);
  // No processo novo, o valor vem zerado: a base econômica é refeita (ADR-126 do back-end).
  const [valorRef, setValorRef] = useState("");
  const [fundamento, setFundamento] = useState(dados?.fundamentoLegal ?? "");

  // Passo 3 — documentos e fases
  const [opcionaisSelecionados, setOpcionaisSelecionados] = useState<
    TipoDocumento[]
  >(dados?.documentos ?? []);

  // Passo 4 do processo novo — os pontos de atenção herdados, todos marcados de início.
  const [pontos, setPontos] = useState<string[]>(partida?.candidatos.map((c) => c.chave) ?? []);
  const alternarPonto = (chave: string) =>
    setPontos((atuais) => (atuais.includes(chave) ? atuais.filter((c) => c !== chave) : [...atuais, chave]));

  // Ao incorporar: as versões de cada tipo, da mais antiga à vigente, e os DFDs.
  const [versoes, setVersoes] = useState<Partial<Record<TipoDocumento, VersaoDoAssistente[]>>>({});
  const [dfds, setDfds] = useState<DfdDoAssistente[]>([]);
  // As outras peças dos autos (ADR-141 do back-end): parecer, despacho, certidão, publicação ou outra.
  const [outras, setOutras] = useState<PecaDoAssistente[]>([]);
  const versoesDe = (tipo: TipoDocumento) => versoes[tipo] ?? [];

  /*
    A leitura de cada arquivo ao chegar (ADR-142 do back-end, §158): o servidor
    lê por regras e não guarda nada. O que ela acha vira sugestão, com a origem
    e o trecho; a data vai para a linha sem data, e a espécie do texto para a
    peça cuja espécie a pessoa não escolheu.
  */
  const lerDocumento = useLerDocumento();
  const [leituras, setLeituras] = useState<Record<string, EstadoDaLeitura>>({});
  // As linhas já mandadas para ler: o segundo aviso de mudança, antes do render, não lê de novo.
  const pedidas = useRef(new Set<string>());
  const ler = (id: string, arquivo: File) => {
    pedidas.current.add(id);
    if (!arquivoLegivel(arquivo)) {
      setLeituras((atuais) => ({ ...atuais, [id]: { estado: "fora" } }));
      return;
    }
    setLeituras((atuais) => ({ ...atuais, [id]: { estado: "lendo" } }));
    lerDocumento.mutateAsync(arquivo).then(
      (leitura) => {
        setLeituras((atuais) => ({ ...atuais, [id]: { estado: "lido", leitura } }));
        setVersoes((atuais) => comDataLida(atuais, id, leitura));
        setOutras((atuais) => comPecaLida(atuais, id, leitura));
      },
      (erro: unknown) =>
        setLeituras((atuais) => ({
          ...atuais,
          [id]: { estado: "falhou", mensagem: erro instanceof Error ? erro.message : "o servidor não respondeu." },
        })),
    );
  };
  const lerOsNovos = (linhas: Array<{ id: string; arquivo: File }>) => {
    for (const linha of linhas) if (!pedidas.current.has(linha.id)) ler(linha.id, linha.arquivo);
  };
  const mudarDfds = (lista: DfdDoAssistente[]) => {
    setDfds(lista);
    lerOsNovos(lista);
  };
  const mudarOutras = (lista: PecaDoAssistente[]) => {
    setOutras(lista);
    lerOsNovos(lista);
  };
  /** O arquivo que parece de outro tipo vai para a lista dele, com a mesma leitura. */
  const mover = (id: string, destino: DestinoDoArquivo) => {
    const estado = leituras[id];
    const movidos = moverArquivo({ versoes, dfds, outras }, id, destino, estado?.estado === "lido" ? estado.leitura : undefined);
    setVersoes(movidos.versoes);
    setDfds(movidos.dfds);
    setOutras(movidos.outras);
  };
  const lerDeNovo = (id: string) => {
    const linha = [...Object.values(versoes).flat(), ...dfds, ...outras].find((item) => item.id === id);
    if (linha) ler(id, linha.arquivo);
  };
  // O processo criado, e até onde o envio dos arquivos chegou; com pendência, a
  // tela fica aqui para tentar de novo, com os arquivos ainda em memória.
  const [incorporado, setIncorporado] = useState<{
    processoId: string;
    resultado: ResultadoDoEnvio;
    pendencias: PendenciasDoEnvio;
  } | null>(null);

  /*
    O digitado sobrevive à atualização da página (§150). Volta no primeiro
    passo, com tudo preenchido: os arquivos (o DFD e os documentos de fora) não
    são guardados, e percorrer os passos mostra onde escolhê-los de novo.
  */
  const preenchido = {
    modalidade,
    fundamentoDaDispensa,
    formaDaDispensa,
    naturezaDoObjeto,
    secretaria,
    objeto,
    objetoDemanda,
    numeroNoOrgao,
    abertoNoOrgaoEm,
    valorRef,
    fundamento,
    opcionaisSelecionados,
    pontos,
    respostas,
    analisar,
    justificativaDoCaminho,
    jaSei,
    tipoDaIa,
    escolherTipo,
    daNecessidade,
  };
  const local = useRascunhoLocal(
    `abertura:${modo}${partida ? `:${partida.processoId}` : ""}`,
    preenchido,
    {
      modalidade: dados ? (modalidades.find((m) => m.valor === dados.modalidade)?.key ?? "") : "",
      fundamentoDaDispensa: dados?.fundamentoDaDispensa ?? "",
      formaDaDispensa: dados?.formaDaDispensa ?? "",
      naturezaDoObjeto: dados?.naturezaDoObjeto ?? "",
      secretaria: dados?.secretariaId ?? "",
      objeto: dados?.objeto ?? "",
      objetoDemanda: dados?.objetoDemanda ?? "",
      numeroNoOrgao: "",
      abertoNoOrgaoEm: "",
      valorRef: "",
      fundamento: dados?.fundamentoLegal ?? "",
      opcionaisSelecionados: dados?.documentos ?? [],
      pontos: partida?.candidatos.map((c) => c.chave) ?? [],
      respostas: SEM_RESPOSTAS,
      analisar: false,
      justificativaDoCaminho: "",
      jaSei: false,
      tipoDaIa: "",
      escolherTipo: false,
      daNecessidade: { objeto: "", natureza: "", valor: "" },
    } satisfies typeof preenchido,
    (valores) => {
      setStep(1);
      setModalidade(valores.modalidade);
      setFundamentoDaDispensa(valores.fundamentoDaDispensa);
      setFormaDaDispensa(valores.formaDaDispensa);
      setNaturezaDoObjeto(valores.naturezaDoObjeto);
      setSecretaria(valores.secretaria);
      setObjeto(valores.objeto);
      setObjetoDemanda(valores.objetoDemanda);
      setNumeroNoOrgao(valores.numeroNoOrgao);
      setAbertoNoOrgaoEm(valores.abertoNoOrgaoEm);
      setValorRef(valores.valorRef);
      setFundamento(valores.fundamento);
      setOpcionaisSelecionados(valores.opcionaisSelecionados);
      setPontos(valores.pontos);
      // O rascunho guardado antes da análise existir não tem estes campos.
      setRespostas(valores.respostas ?? SEM_RESPOSTAS);
      setAnalisar(valores.analisar ?? false);
      setJustificativaDoCaminho(valores.justificativaDoCaminho ?? "");
      setJaSei(valores.jaSei ?? (valores.modalidade !== "" && !valores.analisar));
      setTipoDaIa(valores.tipoDaIa ?? "");
      setEscolherTipo(valores.escolherTipo ?? false);
      setDaNecessidade(valores.daNecessidade ?? { objeto: "", natureza: "", valor: "" });
    },
  );

  // Os documentos cabíveis dependem da modalidade: a contratação direta não gera
  // edital de licitação e o ETP nela entra só "se for o caso" (Art. 72, I).
  const modalidadeSel = modalidades.find((m) => m.key === modalidade);
  const ehDispensa = modalidadeSel?.valor === "Dispensa Art. 75";
  // Na dispensa, a regra é a da forma: só a com disputa tem o Aviso de
  // Contratação Direta (Art. 75, § 3º).
  const forma = ehDispensa && formaDaDispensa !== "" ? formaDaDispensa : undefined;
  const regra = modalidadeSel ? regraDe(modalidadeSel.valor, forma) : null;
  const tiposCabiveis = modalidadeSel ? documentosDaModalidade(modalidadeSel.valor, forma) : [];
  const orientacao = modalidadeSel
    ? orientacaoDosDocumentos(
        modalidadeSel.valor,
        forma,
        fundamentoDaDispensa === "" ? undefined : fundamentoDaDispensa,
      )
    : null;
  /*
    Ao incorporar, entra também todo tipo com arquivo, de qualquer modalidade:
    o processo pode ter mudado de modalidade, e o documento da anterior é parte
    dos autos (§154).
  */
  const documentosEscolhidos = !regra
    ? []
    : incorporar
      ? documentosDoIncorporado({
          obrigatorios: regra.obrigatorios,
          opcionaisMarcados: opcionaisSelecionados.filter((t) => regra.opcionais.includes(t)),
          cabiveis: tiposCabiveis,
          porTipo: versoes,
        })
      : ordenar([
          ...regra.obrigatorios,
          ...opcionaisSelecionados.filter(
            (t) => regra.opcionais.includes(t) && tiposCabiveis.includes(t),
          ),
        ]);

  /**
   * Trocar a modalidade muda o conjunto cabível — os opcionais voltam aos
   * recomendados da nova modalidade (a minuta de contrato, nas licitações).
   */
  const escolherModalidade = (key: string) => {
    setModalidade(key);
    const valor = modalidades.find((m) => m.key === key)?.valor;
    setOpcionaisSelecionados(
      valor ? regraDe(valor, formaDaDispensa === "" ? undefined : formaDaDispensa).recomendados : [],
    );
  };

  /** Trocar a forma da dispensa troca a sugestão de documentos (ADR-046). */
  const escolherForma = (nova: FormaDaDispensa) => {
    setFormaDaDispensa(nova);
    setOpcionaisSelecionados(REGRA_DA_DISPENSA[nova].recomendados);
  };

  const toggleDoc = (tipo: TipoDocumento) => {
    if (!modalidadeSel || ehObrigatorio(modalidadeSel.valor, tipo, forma)) return;
    // O documento com arquivo fica: tirar o arquivo é que o tira do processo.
    if (versoesDe(tipo).length > 0) return;
    setOpcionaisSelecionados((prev) =>
      prev.includes(tipo) ? prev.filter((t) => t !== tipo) : [...prev, tipo],
    );
  };

  /**
   * Cartão de seleção de um documento no passo 3.
   *
   * @param anexo apresentado sob o principal — ganha a etiqueta e o fundamento
   *              de anexo
   */
  const cartaoDocumento = (tipo: TipoDocumento, numero: string, anexo = false) => {
    const meta = CATALOGO[tipo];
    const principal = anexo ? meta.anexoDe : undefined;
    const classes = CLASSES_SELECAO[tipo];
    const obrig = modalidadeSel
      ? ehObrigatorio(modalidadeSel.valor, tipo, forma)
      : false;
    const selected = documentosEscolhidos.includes(tipo);
    return (
      <button
        type="button"
        onClick={() => toggleDoc(tipo)}
        aria-pressed={selected}
        className={`flex w-full items-start gap-4 rounded-card px-4.5 py-4 text-left transition-colors ${
          selected
            ? `border-2 ${classes.card}`
            : "border border-border bg-surface"
        } ${obrig ? "cursor-default" : "cursor-pointer"}`}
      >
        <span
          className={`mt-0.5 flex size-9.5 shrink-0 items-center justify-center rounded-lg border ${
            selected
              ? classes.chip
              : "border-border bg-ice text-text-muted"
          }`}
        >
          <IconFile size={17} />
        </span>
        <span className="block flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-text-muted">
              {numero}
            </span>
            <span className="font-display text-md font-bold text-text-1">
              {meta.titulo}
            </span>
            {/*
              Recomendado é o que vem marcado sem ser exigido como peça: a lei
              pede o conteúdo, mas admite que falte no caso (ADR-047).
            */}
            {obrig ? (
              <Tag tone="success">Obrigatório</Tag>
            ) : regra?.recomendados.includes(tipo) ? (
              <Tag tone="info">Recomendado</Tag>
            ) : (
              <Tag tone="neutral">Opcional</Tag>
            )}
            {principal && (
              <Tag tone="neutral">Anexo do {principal.tipo}</Tag>
            )}
          </span>
          <span className="mt-1 block text-base text-text-3">
            {meta.descricao}
          </span>
          <span className="mt-1.25 block text-xs text-text-muted">
            {totalSecoes(tipo)} seções · {meta.fundamento}
            {principal && ` · ${principal.fundamento}`}
          </span>
        </span>
        <span
          className={`mt-2 flex size-5.5 shrink-0 items-center justify-center rounded-sm border-2 text-surface transition-colors ${
            selected ? classes.check : "border-border bg-ice"
          }`}
        >
          {selected && (
            <IconCheck size={11} strokeWidth={3.5} />
          )}
        </span>
      </button>
    );
  };

  const mudarVersoes = (tipo: TipoDocumento, lista: VersaoDoAssistente[]) => {
    setVersoes((atuais) => ({ ...atuais, [tipo]: lista }));
    lerOsNovos(lista);
  };

  /**
   * Ao incorporar: o cartão de seleção e, com o documento no processo, as
   * versões dele. O que tem arquivo fica marcado até os arquivos saírem.
   */
  const documentoComVersoes = (tipo: TipoDocumento, numero: string, anexo = false) => {
    const lista = versoesDe(tipo);
    const travadoPorArquivo =
      lista.length > 0 && !(modalidadeSel && ehObrigatorio(modalidadeSel.valor, tipo, forma));
    return (
      <div className="flex flex-col gap-2.5">
        {cartaoDocumento(tipo, numero, anexo)}
        {documentosEscolhidos.includes(tipo) && (
          <div className="ml-4 sm:ml-6">
            {travadoPorArquivo && (
              <p className="m-0 mb-2 text-sm text-text-3">Remova os arquivos para tirar o documento do processo.</p>
            )}
            <VersoesDoTipo
              tipo={tipo}
              versoes={lista}
              porTipo={versoes}
              onChange={(novas) => mudarVersoes(tipo, novas)}
              leituras={leiturasDaLista}
            />
          </div>
        )}
      </div>
    );
  };

  // Os tipos fora da modalidade vigente, que ao incorporar entram só com arquivo.
  const outrosTipos = incorporar ? TODOS_OS_TIPOS.filter((tipo) => !tiposCabiveis.includes(tipo)) : [];
  const obrigatoriosSemArquivo = (regra?.obrigatorios ?? []).filter((tipo) => versoesDe(tipo).length === 0);

  // Ao menos um entre DFD e Objeto da Demanda alimenta o ETP — um dos dois é
  // obrigatório. O processo novo nasce sem DFD: o objeto da demanda é a saída.
  const temDfd = incorporar ? dfds.length > 0 : dfdFile !== null;
  const dfdOuObjeto = temDfd || objetoDemanda.trim() !== "";
  // Os textos com os limites do servidor (§156): fora deles, a abertura voltaria 400.
  const problemaNaDescricaoDoProcesso =
    objeto.trim() === "" ? "Informe a descrição do processo para continuar." : problemaNaDescricao(objeto);
  const problemaNoObjeto = problemaNoObjetoDaDemanda(objetoDemanda);

  // Ao incorporar, o número no órgão é obrigatório: é por ele que o processo é
  // achado no protocolo de lá. No processo novo, nunca o do antigo.
  const problemaNoNumero = incorporar
    ? problemaNoNumeroDoIncorporado(numeroNoOrgao)
    : partida
      ? problemaNoNumeroDoProcessoNovo(numeroNoOrgao, partida.numeroNoOrgao)
      : problemaNoNumeroNoOrgao(numeroNoOrgao);
  const problemaNaAbertura = incorporar ? problemaNaAberturaNoOrgao(abertoNoOrgaoEm) : null;

  /*
    Os arquivos somados contra o espaço do órgão, antes de criar o processo:
    barrar depois deixaria o processo criado com os anexos pela metade. Todas
    as versões contam; o arquivo que não passou nas outras regras fica fora,
    porque já tem o aviso dele. Sem o espaço lido, nada barra, e o servidor decide.
  */
  const problemaDoEspaco = incorporar
    ? problemaDeEspaco([...tamanhosDasVersoes(versoes), ...tamanhosDasPecas(outras)], espacoExterno.data)
    : null;
  const tiposComVersao = tiposComArquivo(versoes);
  // O primeiro problema entre os arquivos escolhidos: cada linha mostra o seu.
  const problemaNosDocumentos =
    [
      ...tiposComVersao.map((tipo) => problemaNasVersoes(versoesDe(tipo))),
      ...dfds.map((dfd) => problemaNoArquivoDoDfd(dfd.arquivo)),
      ...outras.map((peca) => problemaNaPeca(peca)),
      problemaDoEspaco,
    ].find((problema) => problema !== null) ?? null;

  // Leilão é para alienar (Art. 6º, XL). O incorporado já existe no órgão como está, e a tela não o corrige.
  const leilaoParaComprar =
    !incorporar && modalidadeSel?.valor === "Leilão" && descreveAquisicao(`${objeto}\n${objetoDemanda}`);

  /*
    As regras conferem o caminho em qualquer passo, com o texto do momento: quem
    já sabia o caminho e descreveu depois recebe a mesma conferência de quem
    pediu a análise. Sem resposta do servidor, nada segura.
  */
  const textoDaNecessidade = [objetoDemanda.trim(), objeto.trim()].filter(Boolean).join("\n");
  const necessidade: Necessidade | null =
    modo === "novo" && (analisar || modalidade !== "") && textoDaNecessidade.length >= 3
      ? {
          texto: textoDaNecessidade.slice(0, 3000),
          ...(respostas.tipo ? { tipo: respostas.tipo } : {}),
          ...(respostas.padraoUsual ? { padraoUsual: respostas.padraoUsual === "sim" } : {}),
          ...(respostas.fornecedorUnico ? { fornecedorUnico: respostas.fornecedorUnico === "sim" } : {}),
          ...(valorRef.trim() ? { valorEstimado: parseValorBR(valorRef) } : {}),
          ...(respostas.gastoNoExercicio.trim() ? { gastoNoExercicio: parseValorBR(respostas.gastoNoExercicio) } : {}),
        }
      : null;
  const analiseDosCaminhos = useAnaliseDosCaminhos(
    JSON.parse(useValorEstavel(JSON.stringify(necessidade))) as Necessidade | null,
  );
  const analise = necessidade ? analiseDosCaminhos.data : undefined;
  const caminhoEscolhido = analise?.caminhos.find((caminho) => caminho.modalidade === modalidadeSel?.valor);
  const caminhoInadequado =
    caminhoEscolhido?.estado === "NOT_APPLICABLE" && !leilaoParaComprar ? caminhoEscolhido : undefined;
  const faltaJustificar = caminhoInadequado !== undefined && justificativaDoCaminho.trim() === "";
  // Quem já sabe o caminho, ou ficou sem a análise, escolhe na lista de sempre.
  const mostraALista = !naNecessidade || (!(analisar && analise) && (jaSei || analiseDosCaminhos.isError));
  // A análise anterior fica guardada enquanto a nova não chega, mas o caminho de outro pedido ou de outro tipo não aparece.
  const naAnalise =
    naNecessidade &&
    analisar &&
    analise !== undefined &&
    analise.texto === necessidade?.texto &&
    (respostas.tipo === "" || analise.tipo === respostas.tipo);
  const confirmaTipo = naAnalise && respostas.tipo === "" && tipoDaIa !== "";
  const escolheTipo = naAnalise && respostas.tipo === "" && !confirmaTipo && (escolherTipo || !analise.tipo);
  const mostraOCaminho = naAnalise && !confirmaTipo && !escolheTipo;
  // O caminho indicado tem o seu botão de seguir: o do rodapé seria o segundo.
  const semContinuar =
    naNecessidade && (modalidade === "" || (mostraOCaminho && modalidadeSel?.valor === analise.recomendado));

  /*
    O tipo da demanda sai das regras e, sem elas, da IA. Pedido no clique, e não
    a cada letra: a IA é paga. Sem resposta, a análise segue só com as regras.
  */
  const proporTipo = useProporTipoDaDemanda();
  const pedidoDoTipo = useRef("");
  const verOCaminho = () => {
    const texto = textoDaNecessidade.slice(0, 3000);
    pedidoDoTipo.current = texto;
    setJaSei(false);
    // O valor dito no texto já conta na análise da dispensa.
    const valor = valorDaNecessidade(objetoDemanda);
    if (valorRef === daNecessidade.valor) setValorRef(valor);
    setDaNecessidade({ ...daNecessidade, valor });
    proporTipo.mutate(texto, {
      onSettled: (proposta) => {
        // O texto mudou durante a espera: a resposta é de outro pedido.
        if (pedidoDoTipo.current !== texto) return;
        setTipoDaIa(proposta?.origem === "AI" ? (proposta.tipo ?? "") : "");
        setAnalisar(true);
      },
    });
  };
  /** O texto novo é outro pedido: o tipo e o caminho do anterior não valem para ele. */
  const mudarNecessidade = (texto: string) => {
    setObjetoDemanda(texto);
    pedidoDoTipo.current = "";
    setAnalisar(false);
    setTipoDaIa("");
    setEscolherTipo(false);
    setRespostas(SEM_RESPOSTAS);
  };
  /** Leva a necessidade para a Identificação: só no campo vazio ou no que ela mesma preencheu. */
  const levarANecessidade = () => {
    const texto = objetoDemanda.trim();
    const novo = {
      objeto: descricaoDaNecessidade(texto),
      natureza: naturezaDaNecessidade(analise?.tipo, texto),
      valor: valorDaNecessidade(texto),
    };
    if (objeto.trim() === "" || objeto === daNecessidade.objeto) setObjeto(novo.objeto);
    if (naturezaDoObjeto === daNecessidade.natureza) setNaturezaDoObjeto(novo.natureza);
    if (valorRef === daNecessidade.valor) setValorRef(novo.valor);
    setDaNecessidade(novo);
    // Com uma secretaria só, não há o que escolher.
    const [unica, ...outrasSecretarias] = tenant?.secretarias ?? [];
    if (secretaria === "" && unica && outrasSecretarias.length === 0) setSecretaria(unica.id);
  };

  /*
    O DFD também descreve a necessidade (manual, módulo 1): a leitura por regras
    acha o objeto dele, e só escreve no campo vazio.
  */
  const [leituraDoDfd, setLeituraDoDfd] = useState<"lendo" | "achou" | "nada" | null>(null);
  const receberDfd = (arquivo: File | null) => {
    setDfdConteudo(arquivo);
    setLeituraDoDfd(null);
    if (!arquivo || objetoDemanda.trim() !== "" || !arquivoLegivel(arquivo)) return;
    setLeituraDoDfd("lendo");
    lerDocumento.mutateAsync(arquivo).then(
      (leitura) => {
        const achado = (leitura.objetoDaDemanda ?? leitura.descricao)?.valor;
        if (achado) setObjetoDemanda((atual) => (atual.trim() === "" ? achado : atual));
        setLeituraDoDfd(achado ? "achou" : "nada");
      },
      () => setLeituraDoDfd("nada"),
    );
  };

  const erros = useErrosDepoisDoCampo();
  const faltam =
    passo === "Identificação" || passo === "Dados do Processo" || passo === "Revisão"
      ? [
          ...(secretaria === "" ? ["Secretaria Requisitante"] : []),
          ...(objeto.trim() === "" ? ["Descrição do Processo"] : []),
          ...(incorporar && numeroNoOrgao.trim() === "" ? ["Número do Processo no Órgão"] : []),
          ...(incorporar && abertoNoOrgaoEm === "" ? ["Data de Abertura no Órgão"] : []),
          ...(dfdOuObjeto ? [] : [partida ? "Objeto da Demanda" : "DFD ou Objeto da Demanda"]),
        ]
      : [];

  const modalidadeDefinida = modalidade !== "" && (!ehDispensa || formaDaDispensa !== "");
  const dadosCompletos =
    secretaria !== "" &&
    problemaNaDescricaoDoProcesso === null &&
    dfdOuObjeto &&
    problemaNoObjeto === null &&
    !leilaoParaComprar &&
    problemaNoNumero === null &&
    problemaNaAbertura === null;
  const podeSeguirDe = (nome: string | undefined): boolean => {
    switch (nome) {
      case "Necessidade":
        return modalidadeDefinida && problemaNoObjeto === null;
      case "Modalidade":
      case "Modalidade Vigente":
        return modalidadeDefinida;
      case "Identificação":
      case "Dados do Processo":
        return dadosCompletos;
      case "Documentos do Processo":
        return problemaNosDocumentos === null;
      // A revisão confere tudo de novo: é dela que sai o processo.
      case "Revisão":
        return modalidadeDefinida && dadosCompletos && problemaNosDocumentos === null;
      // Os documentos do processo novo, e os pontos herdados: nenhum é escolha válida.
      default:
        return true;
    }
  };
  const canProceed = podeSeguirDe(passo) && !leilaoParaComprar && !faltaJustificar;

  // A numeração é atribuída de forma atômica pelo back-end na criação.
  // Não antecipamos um número no cliente para evitar colisões entre usuários.
  // "pelo servidor" era ambíguo justamente aqui: nesta plataforma "servidor" é
  // a pessoa que usa o sistema, não a máquina que responde.
  const numeroProcesso = "Gerado na criação";
  const secretariaNome = tenant?.secretarias.find((item) => item.id === secretaria)?.nome ?? "";

  // A leitura nas listas do passo dos documentos: os avisos e o mover.
  const leiturasDaLista: LeiturasDaLista | undefined = incorporar
    ? { estados: leituras, vigente: modalidadeSel?.valor, onMover: mover, onLerDeNovo: lerDeNovo }
    : undefined;
  const lendo = Object.values(leituras).filter((estado) => estado.estado === "lendo").length;

  /*
    Os Dados do Processo a partir das leituras (§158): vale o TR vigente, depois
    o ETP, o DFD, os outros tipos e as outras peças. A leitura só escreve no
    campo vazio ou no que ela mesma escreveu; o que a pessoa digitou fica, com
    o valor lido embaixo para usar se quiser.
  */
  const sugestoes = incorporar ? sugestoesDosDados(fontesLidas(versoes, dfds, outras, leituras)) : {};
  const [automaticos, setAutomaticos] = useState<Partial<ValoresDosCampos>>({});
  // O "Completar com IA" (§161): o código da leitura, as sugestões e o que a IA escreveu.
  const registrarCompletar = useRegistrarCompletarComIa();
  const [leituraDaIa] = useState(() => crypto.randomUUID());
  const [daIa, setDaIa] = useState<SugestoesDosDados>({});
  const [escritosPelaIa, setEscritosPelaIa] = useState<Partial<ValoresDosCampos>>({});
  const [iaUsada, setIaUsada] = useState(false);
  const definir: Record<CampoLido, (valor: string) => void> = {
    secretaria: setSecretaria,
    objeto: setObjeto,
    objetoDemanda: setObjetoDemanda,
    numeroNoOrgao: setNumeroNoOrgao,
    naturezaDoObjeto: (valor) => setNaturezaDoObjeto(valor as NaturezaDoObjeto | ""),
    valorRef: setValorRef,
    fundamento: setFundamento,
  };
  // O primeiro valor de cada campo: muda quando chega leitura, sai arquivo ou a ordem muda.
  const melhores = JSON.stringify(Object.entries(sugestoes).map(([campo, opcoes]) => [campo, opcoes[0]?.valor]));
  const [melhoresAplicados, setMelhoresAplicados] = useState("[]");
  if (melhores !== melhoresAplicados) {
    // Ajuste durante o render, e não efeito: o React refaz o render antes de pintar.
    setMelhoresAplicados(melhores);
    const aplicado = aplicarSugestoes(
      { secretaria, objeto, objetoDemanda, numeroNoOrgao, naturezaDoObjeto, valorRef, fundamento },
      automaticos,
      sugestoes,
    );
    setAutomaticos(aplicado.automaticos);
    for (const [campo, valor] of Object.entries(aplicado.mudancas) as Array<[CampoLido, string]>) definir[campo](valor);
  }
  /** O valor lido que a pessoa escolheu é dela: a leitura não o troca mais. */
  const usarLido = (campo: CampoLido) => (valor: string) => {
    definir[campo](valor);
    // Escolher a sugestão da IA conta como campo da IA no registro do processo.
    if (daIa[campo]?.some((opcao) => opcao.valor === valor)) {
      setEscritosPelaIa((atuais) => ({ ...atuais, [campo]: valor }));
    }
    setAutomaticos((atuais) => {
      const resto = { ...atuais };
      delete resto[campo];
      return resto;
    });
  };
  const preenchidosPelaLeitura = Object.keys(automaticos).length;

  /*
    "Completar com IA" (ADR-144 do back-end, §161): a IA lê o texto dos
    documentos e sugere só os campos vazios. O código da leitura é um por
    incorporação: com ele o processo criado registra os campos que ficaram com
    o valor da IA, e as chamadas passam para a conta dele.
  */
  const valoresDosCampos: ValoresDosCampos = {
    secretaria,
    objeto,
    objetoDemanda,
    numeroNoOrgao,
    naturezaDoObjeto,
    valorRef,
    fundamento,
  };
  const sugestoesNaTela = juntarSugestoes(sugestoes, daIa);
  const receberDaIa = (resultado: ResultadoDoCompletar) => {
    setIaUsada(true);
    const opcoes = opcoesDaIa(resultado.sugestoes);
    // Onde os documentos divergem, os valores só aparecem embaixo do campo: quem escolhe é a pessoa.
    const divergentes = opcoesDasDivergencias(resultado.divergencias, tenant?.secretarias ?? []);
    setDaIa((atuais) => ({ ...atuais, ...opcoes, ...divergentes }));
    const escritos = aplicarDaIa(valoresDosCampos, opcoes);
    for (const [campo, valor] of Object.entries(escritos) as Array<[CampoLido, string]>) definir[campo](valor);
    setEscritosPelaIa((atuais) => ({ ...atuais, ...escritos }));
  };

  /*
    O que sobe depois de criar o processo: os DFDs e todas as versões de cada
    tipo com arquivo, na ordem da lista. Os campos opcionais vazios não vão.
  */
  const documentosDoEnvio: DocumentosDoEnvio = {
    dfds: dfds.map((dfd) => dfd.arquivo),
    secretariaId: secretaria,
    versoes: Object.fromEntries(
      tiposComVersao.map((tipo) => [
        tipo,
        versoesDe(tipo).map(
          (versao): AnexoExternoInput => ({
            arquivo: versao.arquivo,
            ...(versao.autor.trim() ? { autor: versao.autor.trim() } : {}),
            ...(versao.datadoEm ? { datadoEm: versao.datadoEm } : {}),
            ...(versao.peca.trim() ? { peca: versao.peca.trim() } : {}),
          }),
        ),
      ]),
    ),
    outras: outras.map((peca) => ({
      arquivo: peca.arquivo,
      dados: {
        especie: peca.especie,
        nome: peca.nome,
        ...(peca.datadaEm ? { datadaEm: peca.datadaEm } : {}),
        ...(peca.peca.trim() ? { peca: peca.peca.trim() } : {}),
      },
    })),
  };
  const listasDoEnvio: Partial<Record<ChaveDoEnvio, File[]>> = {
    ...(dfds.length > 0 ? { DFD: documentosDoEnvio.dfds } : {}),
    ...Object.fromEntries(tiposComVersao.map((tipo) => [tipo, versoesDe(tipo).map((versao) => versao.arquivo)])),
    ...(outras.length > 0 ? { Outras: outras.map((peca) => peca.arquivo) } : {}),
  };
  const totalDeArquivos = Object.values(listasDoEnvio).reduce((soma, lista) => soma + lista.length, 0);

  /*
    O processo já existe quando os arquivos sobem. Tudo subiu: a conferência
    da divisão, um documento por vez (ADR-129 do back-end), só dos tipos da
    modalidade vigente, que são os que a barra conta. Faltou algum: a tela fica
    aqui, com o que faltou e "Tentar de Novo", que retoma de onde parou com os
    arquivos ainda em memória; criar outra vez duplicaria o processo. O que
    faltou fica também na aba, para o cartão de cada documento mostrar.
  */
  const enviarOsDocumentos = (processoId: string, jaEnviados?: Partial<Record<ChaveDoEnvio, number>>) => {
    const concluir = (resultado: ResultadoDoEnvio) => {
      const pendencias = pendenciasDoEnvio(listasDoEnvio, resultado.enviados, resultado.falhas);
      guardarPendencias(processoId, pendencias);
      if (Object.keys(pendencias).length > 0) {
        setIncorporado({ processoId, resultado, pendencias });
        return;
      }
      const conferir = tiposComVersao.filter((tipo) => tiposCabiveis.includes(tipo));
      showToast(
        `Processo incorporado com ${totalDeArquivos === 1 ? "1 arquivo" : `${totalDeArquivos} arquivos`}.${
          conferir.length > 0 ? " Confira a divisão em seções da versão vigente de cada documento." : ""
        }`,
      );
      const [primeiro, ...resto] = conferir;
      router.push(primeiro ? rotaDaConferenciaDaDivisao(processoId, primeiro, resto) : rotaDoProcesso(processoId));
    };
    enviarDocumentos.mutate(
      { processoId, documentos: documentosDoEnvio, ...(jaEnviados ? { jaEnviados } : {}) },
      {
        onSuccess: concluir,
        // Cada arquivo trata a própria falha; chegar aqui é falha fora deles, e
        // nada do que faltava subiu.
        onError: () => concluir({ enviados: jaEnviados ?? {}, falhas: {} }),
      },
    );
  };

  /*
    O processo novo vai por outra rota (ADR-126 do back-end): o servidor trava
    o antigo, confere a decisão de novo, grava o vínculo e cria as Orientações
    herdadas. A capa do novo é o destino: é lá que o "Originado de" aparece.
  */
  const abrirONovo = (antigo: PropostaDoProcessoNovo, modalidadeEscolhida: Modalidade) => {
    abrirProcessoNovo.mutate(
      {
        objeto: objeto.trim(),
        objetoDemanda: objetoDemanda.trim() || undefined,
        modalidade: modalidadeEscolhida,
        ...(fundamentoDaDispensa === "" ? {} : { fundamentoDaDispensa }),
        ...(forma ? { formaDaDispensa: forma } : {}),
        ...(naturezaDoObjeto === "" ? {} : { naturezaDoObjeto }),
        secretaria,
        valorEstimado: parseValorBR(valorRef),
        fundamentoLegal: fundamento.trim() || undefined,
        ...(numeroNoOrgao.trim() ? { numeroNoOrgao: numeroNoOrgao.trim() } : {}),
        urgente: antigo.dados.urgente,
        documentos: documentosEscolhidos,
        // Na ordem da proposta, como o servidor grava.
        pontos: antigo.candidatos.map((c) => c.chave).filter((chave) => pontos.includes(chave)),
      },
      {
        onSuccess: (aberto) => {
          local.concluir();
          showToast(`Processo novo ${aberto.numero} aberto, ${pontosHerdadosPorExtenso(aberto.pontosHerdados)}.`);
          router.push(rotaDoProcesso(aberto.processoId));
        },
        // A recusa do servidor vira aviso com o texto dele: o botão voltar calado não diz o que fazer.
        onError: (erro) => showToast(erro.message),
      },
    );
  };

  const handleCreate = () => {
    if (!modalidadeSel) return;
    if (partida) {
      abrirONovo(partida, modalidadeSel.valor);
      return;
    }
    const valorNumerico = parseValorBR(valorRef);
    criarProcesso.mutate(
      {
        objeto: objeto.trim(),
        ...(numeroNoOrgao.trim() ? { numeroNoOrgao: numeroNoOrgao.trim() } : {}),
        ...(incorporar ? { incorporacao: { abertoNoOrgaoEm } } : {}),
        objetoDemanda: objetoDemanda.trim() || undefined,
        modalidade: modalidadeSel.valor,
        ...(fundamentoDaDispensa === "" ? {} : { fundamentoDaDispensa }),
        ...(forma ? { formaDaDispensa: forma } : {}),
        ...(naturezaDoObjeto === "" ? {} : { naturezaDoObjeto }),
        ...(caminhoInadequado ? { justificativaDoCaminho: justificativaDoCaminho.trim() } : {}),
        secretaria,
        valorEstimado: valorNumerico,
        fundamentoLegal: fundamento.trim() || undefined,
        // Ao incorporar, os DFDs sobem depois, como os outros arquivos.
        dfdConteudo: incorporar ? null : dfdConteudo,
        documentos: documentosEscolhidos,
        fases: {
          // Fase de retificação: implementação real fica para a Fase 2 (com
          // versionamento). O campo permanece no domínio como slot; o wizard
          // não oferece o controle enquanto a fase não existe de fato.
          retificacao: false,
        },
      },
      {
        onSuccess: (processo) => {
          // O processo existe: refazer a abertura o duplicaria, mesmo se um anexo falhar.
          local.concluir();
          // Os campos que ficaram com o valor da IA vão para a trilha do processo (§161).
          if (incorporar && iaUsada) {
            registrarCompletar.mutate(
              {
                processoId: processo.id,
                leitura: leituraDaIa,
                campos: camposQueFicaram(valoresDosCampos, escritosPelaIa),
              },
              {
                onError: (erro) =>
                  showToast(`O processo foi criado, mas o registro da IA na trilha dele falhou: ${erro.message}`),
              },
            );
          }
          if (incorporar && totalDeArquivos > 0) {
            enviarOsDocumentos(processo.id);
            return;
          }
          // Quem cria vai trabalhar nele: cai dentro do processo, e não na lista (decisão 212).
          router.push(rotaDoProcesso(processo.id));
        },
        onError: (erro) => showToast(erro.message),
      },
    );
  };


  return (
    <div ref={raiz} className="w-full p-4 sm:p-5 lg:p-7">
      <TituloDaPagina
        titulo={
          incorporar ? "Incorporar Processo" : modo === "recomecar" ? "Processo Novo a Partir do Antigo" : "Novo Processo"
        }
      />
      <div className="mb-8">
        <StepIndicator steps={passos} current={step} />
      </div>
      {local.recuperado && (
        <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} className="mb-6" />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          {/* ── Passo 1 ── */}
          {naModalidade && (
            <div>
              {incorporar && (
                <InfoBanner className="mb-6">
                  Para o processo que já foi aberto no órgão, fora da
                  plataforma. Ele entra com o número e a data de abertura de
                  lá, e segue aqui como qualquer outro processo.
                </InfoBanner>
              )}
              {partida && (
                <InfoBanner className="mb-6">
                  Processo novo a partir do <span className="font-mono">{partida.numero}</span>
                  {partida.numeroNoOrgao && (
                    <>
                      {" "}
                      (nº <span className="font-mono">{partida.numeroNoOrgao}</span> no órgão)
                    </>
                  )}
                  . Os dados vêm do antigo para revisar: o valor estimado vem zerado, o número no órgão em branco, e
                  os DFDs, cotações e documentos do antigo não vêm.
                </InfoBanner>
              )}
              {/*
                Ao incorporar, a modalidade é a vigente, e a tela diz isso: o
                processo pode ter mudado de modalidade, e os documentos da
                anterior entram no passo seguinte (§154).
              */}
              {naNecessidade ? (
                <>
                  <h2 className={headingClasses}>O Que o Órgão Precisa?</h2>
                  <p className={subtextClasses}>
                    Escreva do seu jeito: cadeiras novas para a escola, conserto do telhado do posto, gasolina para os
                    carros.
                  </p>
                  <div className="mb-6 flex flex-col gap-4">
                    <div {...erros.campo("objeto")}>
                      <FormField label="Necessidade" hint="Vai para o Objeto da Demanda do processo.">
                        <Textarea
                          value={objetoDemanda}
                          onChange={(e) => mudarNecessidade(e.target.value)}
                          placeholder="Ex: A Secretaria de Saúde precisa de 3 veículos para levar pacientes a consultas em outras cidades"
                          rows={3}
                        />
                        {problemaNoObjeto && erros.mostra("objeto", objetoDemanda.trim() !== "") && (
                          <div className="mt-2">
                            <ValidationMsg type="error" msg={problemaNoObjeto} />
                          </div>
                        )}
                      </FormField>
                    </div>
                    <FormField label="Ou Anexe o DFD">
                      <FileUpload
                        file={dfdFile}
                        onChange={setDFDFile}
                        onArquivo={receberDfd}
                        placeholder="Clique para selecionar o DFD ou arraste o arquivo aqui"
                        accept=".pdf,.docx,.doc"
                      />
                      {leituraDoDfd && (
                        <p role="status" className="m-0 mt-2 text-sm text-text-3">
                          {leituraDoDfd === "lendo"
                            ? "Lendo o DFD..."
                            : leituraDoDfd === "achou"
                              ? "O objeto do DFD está no campo acima. Confira o texto."
                              : "Não achamos o objeto no DFD. Escreva a necessidade no campo acima."}
                        </p>
                      )}
                    </FormField>
                    <p id="motivo-analisar" className="sr-only">
                      Escreva a necessidade para ver o caminho.
                    </p>
                    <div className="flex flex-wrap gap-3">
                      {!analisar && (
                        <Button
                          disabled={objetoDemanda.trim().length < 3 || proporTipo.isPending}
                          ariaDescribedBy="motivo-analisar"
                          onClick={verOCaminho}
                        >
                          Ver o Caminho
                        </Button>
                      )}
                      {!mostraALista && !analise && (
                        <Button variant="secondary" onClick={() => setJaSei(true)}>
                          Já Sei o Caminho
                        </Button>
                      )}
                    </div>
                  </div>
                  {(proporTipo.isPending || (analisar && !naAnalise && !analiseDosCaminhos.isError)) && (
                    <p role="status" className="m-0 mb-6 text-sm text-text-3">
                      Procurando o caminho...
                    </p>
                  )}
                  {analiseDosCaminhos.isError && (
                    <InfoBanner tone="warning" className="mb-6">
                      Não foi possível analisar os caminhos agora. Escolha na lista abaixo.
                    </InfoBanner>
                  )}
                  {confirmaTipo && (
                    <ConfirmarTipo
                      rotulo={analise.tipos.find((tipo) => tipo.valor === tipoDaIa)?.rotulo ?? ""}
                      onConfirmar={() => setRespostas({ ...respostas, tipo: tipoDaIa })}
                      onRecusar={() => {
                        setTipoDaIa("");
                        setEscolherTipo(true);
                      }}
                    />
                  )}
                  {escolheTipo && (
                    <EscolhaDoTipo tipos={analise.tipos} onEscolher={(tipo) => setRespostas({ ...respostas, tipo })} />
                  )}
                  {mostraOCaminho && (
                    <div className="mb-6">
                      <CaminhosDaContratacao
                        analise={analise}
                        respostas={respostas}
                        onResponder={setRespostas}
                        valorEstimado={valorRef}
                        onValorEstimado={setValorRef}
                        selecionada={modalidadeSel?.valor}
                        onEscolher={(valor) => escolherModalidade(modalidades.find((m) => m.valor === valor)?.key ?? "")}
                        onSeguir={(valor) => {
                          escolherModalidade(modalidades.find((m) => m.valor === valor)?.key ?? "");
                          // O leilão para comprar fica aqui, com o aviso de sempre.
                          if (problemaNoObjeto || (valor === "Leilão" && descreveAquisicao(textoDaNecessidade))) return;
                          levarANecessidade();
                          irParaOPasso(2);
                        }}
                        iconeDe={(valor) => modalidades.find((m) => m.valor === valor)?.icon}
                      />
                    </div>
                  )}
                </>
              ) : incorporar ? (
                <>
                  <h2 className={headingClasses}>Modalidade Vigente</h2>
                  <p className={subtextClasses}>
                    Em que modalidade o processo está hoje? Escolha a que ele segue agora. Se mudou de
                    modalidade no caminho, os documentos da anterior entram no próximo passo, em Outros
                    Documentos.
                  </p>
                </>
              ) : (
                <>
                  <h2 className={headingClasses}>Selecione a Modalidade</h2>
                  <p className={subtextClasses}>
                    Escolha pela natureza do que será contratado. O valor estimado não decide entre pregão e
                    concorrência; ele só conta na dispensa do Art. 75, I e II.
                  </p>
                </>
              )}

              {mostraALista && gruposDeCaminho.map((grupo) => (
                <section key={grupo.titulo} aria-label={grupo.titulo} className="mb-6 flex flex-col gap-2.5">
                  <h3 className="m-0 text-base font-semibold text-text-2">{grupo.titulo}</h3>
                  {modalidades
                    .filter((m) => grupo.chaves.includes(m.key))
                    .map((m) => (
                      <ChoiceCard
                        key={m.key}
                        selected={modalidade === m.key}
                        onClick={() => escolherModalidade(m.key)}
                        icon={m.icon}
                        title={MODALIDADE_LABEL[m.valor]}
                        desc={m.desc}
                      />
                    ))}
                </section>
              ))}

              {/*
                O inciso só aparece na dispensa, e não é obrigatório: declarar o
                fundamento é ato de quem conduz o processo e pode acontecer
                depois — exigi-lo aqui faria inventar fundamento para poder
                seguir.
              */}
              {/*
                A forma vem antes do inciso e é obrigatória: é ela que decide os
                documentos — a com disputa tem o aviso e as opções do pregão; a
                direta, não (ADR-046).
              */}
              {ehDispensa && (
                <fieldset className="m-0 mb-5 border-0 p-0">
                  <legend className="mb-1 text-base font-semibold text-text-2">
                    Forma da Dispensa <span className="text-danger">*</span>
                  </legend>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {(Object.keys(FORMA_DA_DISPENSA) as FormaDaDispensa[]).map((chave) => (
                      <ChoiceCard
                        key={chave}
                        size="small"
                        title={FORMA_DA_DISPENSA[chave].titulo}
                        desc={FORMA_DA_DISPENSA[chave].descricao}
                        selected={formaDaDispensa === chave}
                        onClick={() => escolherForma(chave)}
                      />
                    ))}
                  </div>
                </fieldset>
              )}
              {ehDispensa && (
                <div className="mb-6 max-w-2xl">
                  <FormField
                    label="Fundamento da Dispensa"
                    hint="Pode ser declarado depois."
                  >
                    <Dropdown
                      value={fundamentoDaDispensa}
                      onChange={(escolha) =>
                        setFundamentoDaDispensa(escolha as FundamentoDaDispensa | "")
                      }
                      ariaLabel="Fundamento da Dispensa"
                      options={[
                        { value: "", label: "Declarar depois..." },
                        ...(
                          Object.keys(FUNDAMENTO_DA_DISPENSA) as FundamentoDaDispensa[]
                        ).map((chave) => ({
                          value: chave,
                          label: FUNDAMENTO_DA_DISPENSA[chave],
                        })),
                      ]}
                    />
                  </FormField>
                </div>
              )}
            </div>
          )}

          {/* ── Identificação (ao incorporar, Dados do Processo) ── */}
          {nosDados && (
            <div>
              <h2 className={headingClasses}>{incorporar ? "Dados do Processo" : "Identificação do Processo"}</h2>
              <p className={subtextClasses}>
                Informe os dados básicos. A descrição do processo é obrigatória
                e identifica-o no painel e nos documentos.
              </p>
              {incorporar && lendo > 0 && (
                <p role="status" className="m-0 mb-4 text-sm text-text-3">
                  {lendo === 1 ? "Lendo 1 documento" : `Lendo ${lendo} documentos`}: os campos se preenchem ao terminar.
                </p>
              )}
              {incorporar && (preenchidosPelaLeitura > 0 || Object.keys(escritosPelaIa).length > 0) && (
                <InfoBanner tone="info" className="mb-4">
                  {Object.keys(escritosPelaIa).length > 0
                    ? "Os campos marcados com Confira vieram da leitura dos documentos ou da IA."
                    : "Os campos marcados com Confira vieram da leitura dos documentos."}{" "}
                  Confira cada um com a origem e o trecho; o que não foi achado fica para você preencher.
                </InfoBanner>
              )}
              {incorporar && !partida && (
                <CompletarComIa
                  fontes={fontesDaIa(versoes, dfds, outras, leituras)}
                  campos={camposVazios(valoresDosCampos)}
                  leitura={leituraDaIa}
                  lendo={lendo}
                  {...(modalidadeSel ? { modalidade: modalidadeSel.valor } : {})}
                  onSugestoes={receberDaIa}
                />
              )}

              <div className="flex flex-col gap-4.5">
                <div {...erros.campo("secretaria")}>
                  <FormField label="Secretaria Requisitante" required>
                    <Dropdown
                      value={secretaria}
                      onChange={setSecretaria}
                      ariaLabel="Secretaria requisitante"
                      options={[
                        { value: "", label: "Selecione a secretaria..." },
                        ...(tenant?.secretarias ?? []).map((s) => ({
                          value: s.id,
                          label: s.nome,
                        })),
                      ]}
                    />
                    {/*
                      Sem secretaria cadastrada, o seletor só tem o texto de
                      instrução — e a tela virava um beco: exigia uma escolha que
                      não existia e não dizia por quê. O servidor exige a
                      secretaria (é dela que sai a lotação do processo), então a
                      saída não é liberar: é dizer quem resolve.
                    */}
                    {semSecretariaCadastrada ? (
                      <div className="mt-2">
                        <InfoBanner tone="warning">
                          Nenhuma secretaria cadastrada.{" "}
                          {perfil === "coordenador" ? (
                            <>
                              Cadastre a primeira em{" "}
                              <Link href="/configuracoes/equipe#secretarias" className="font-semibold underline">
                                Equipe
                              </Link>
                              .
                            </>
                          ) : (
                            "Peça ao coordenador para cadastrar uma."
                          )}
                        </InfoBanner>
                      </div>
                    ) : (
                      secretaria === "" && erros.mostra("secretaria", false) && (
                        <div className="mt-2">
                          <ValidationMsg
                            type="error"
                            msg="Selecione a secretaria requisitante para continuar."
                          />
                        </div>
                      )
                    )}
                    <SugestoesDoCampo
                      campo="Secretaria Requisitante"
                      atual={secretaria}
                      opcoes={sugestoesNaTela.secretaria}
                      onUsar={usarLido("secretaria")}
                    />
                  </FormField>
                </div>

                <div {...erros.campo("descricao")}>
                  <FormField
                    label="Descrição do Processo"
                    required
                  >
                    <Textarea
                      value={objeto}
                      onChange={(e) => setObjeto(e.target.value)}
                      placeholder="Ex: Modernização dos laboratórios de informática das escolas municipais"
                      rows={2}
                    />
                    {problemaNaDescricaoDoProcesso && erros.mostra("descricao", objeto.trim() !== "") && (
                      <div className="mt-2">
                        <ValidationMsg type="error" msg={problemaNaDescricaoDoProcesso} />
                      </div>
                    )}
                    <SugestoesDoCampo
                      campo="Descrição do Processo"
                      atual={objeto}
                      opcoes={sugestoesNaTela.objeto}
                      onUsar={usarLido("objeto")}
                    />
                  </FormField>
                </div>

                <div {...erros.campo("numero")}>
                  <FormField
                    label="Número do Processo no Órgão"
                    htmlFor="numero-no-orgao"
                    required={incorporar}
                    hint={
                      incorporar
                        ? "Como está no protocolo do órgão; sai na abertura dos documentos."
                        : partida
                          ? "Opcional. O do processo novo no protocolo do órgão, nunca o do antigo."
                          : "Opcional. Como está no protocolo do órgão; sai na abertura dos documentos."
                    }
                  >
                    <Input
                      id="numero-no-orgao"
                      value={numeroNoOrgao}
                      onChange={(e) => setNumeroNoOrgao(e.target.value)}
                      placeholder="Ex: 004321/2025"
                    />
                    {problemaNoNumero && erros.mostra("numero", numeroNoOrgao.trim() !== "") && (
                      <div className="mt-2">
                        <ValidationMsg type="error" msg={problemaNoNumero} />
                      </div>
                    )}
                    <SugestoesDoCampo
                      campo="Número do Processo no Órgão"
                      atual={numeroNoOrgao}
                      opcoes={sugestoesNaTela.numeroNoOrgao}
                      onUsar={usarLido("numeroNoOrgao")}
                    />
                  </FormField>
                </div>

                {incorporar && (
                  <div {...erros.campo("abertura")}>
                    <FormField
                      label="Data de Abertura no Órgão"
                      htmlFor="aberto-no-orgao-em"
                      required
                      hint="O dia em que o processo foi aberto no órgão, de 01/04/2021 até hoje."
                    >
                      <DateInput
                        id="aberto-no-orgao-em"
                        value={abertoNoOrgaoEm}
                        onChange={setAbertoNoOrgaoEm}
                        min={LEI_14133_PUBLICADA}
                        max={dataBrasiliaISO()}
                      />
                      {problemaNaAbertura && erros.mostra("abertura", abertoNoOrgaoEm !== "") && (
                        <div className="mt-2">
                          <ValidationMsg type="error" msg={problemaNaAbertura} />
                        </div>
                      )}
                    </FormField>
                  </div>
                )}

                {/*
                  O processo novo nasce sem DFD (ADR-126 do back-end): o
                  quantitativo do antigo não vem, e o DFD novo é anexado no
                  processo, depois da abertura.
                */}
                {partida ? (
                  <InfoBanner tone="info">
                    Os DFDs do processo antigo não vêm: o processo novo nasce sem o quantitativo dele. Anexe o DFD
                    novo no processo, depois da abertura.
                  </InfoBanner>
                ) : incorporar ? null : (
                <div className="rounded-card border border-border bg-surface px-5 py-4.5">
                  <div className="mb-3">
                    <span className="inline-flex items-center gap-2 text-base font-bold text-text-2">
                      Documento de Formalização de Demanda (DFD)
                      <Tag tone="warning">Recomendado</Tag>
                    </span>
                    <p className="m-0 mt-1 text-sm text-text-3">
                      Sem DFD, informe o Objeto da Demanda abaixo.
                    </p>
                  </div>
                  <FileUpload
                    file={dfdFile}
                    onChange={setDFDFile}
                    onArquivo={receberDfd}
                    placeholder="Clique para selecionar o DFD ou arraste o arquivo aqui"
                    accept=".pdf,.docx,.doc"
                  />
                </div>
                )}

                <div {...erros.campo("objeto")}>
                  <FormField
                    label="Objeto da Demanda"
                    required={!temDfd}
                    hint={temDfd ? undefined : partida ? "Obrigatório: o processo novo abre sem DFD." : "Obrigatório sem DFD."}
                  >
                    <Textarea
                      value={objetoDemanda}
                      onChange={(e) => setObjetoDemanda(e.target.value)}
                      placeholder="Ex: Aquisição de 150 microcomputadores tipo desktop e periféricos para os laboratórios..."
                      rows={3}
                    />
                    {problemaNoObjeto && erros.mostra("objeto", objetoDemanda.trim() !== "") && (
                      <div className="mt-2">
                        <ValidationMsg type="error" msg={problemaNoObjeto} />
                      </div>
                    )}
                    {!dfdOuObjeto && erros.mostra("objeto", false) && (
                      <div className="mt-2">
                        <ValidationMsg
                          type="error"
                          msg={
                            partida
                              ? "Preencha o Objeto da Demanda para continuar."
                              : incorporar
                                ? "Anexe o DFD em Documentos do Processo ou preencha o Objeto da Demanda para continuar."
                                : "Anexe o DFD ou preencha o Objeto da Demanda para continuar."
                          }
                        />
                      </div>
                    )}
                    <SugestoesDoCampo
                      campo="Objeto da Demanda"
                      atual={objetoDemanda}
                      opcoes={sugestoesNaTela.objetoDemanda}
                      onUsar={usarLido("objetoDemanda")}
                    />
                  </FormField>
                </div>

                <FormField
                  label="Natureza do Objeto"
                  hint="Escolhe a minuta da AGU do TR e do Contrato e traz ao ETP os tópicos dela."
                >
                  <NaturezaDoObjetoEmPilulas
                    valor={naturezaDoObjeto}
                    onChange={setNaturezaDoObjeto}
                    rotuloVazio="Não informar agora"
                  />
                  <SugestoesDoCampo
                    campo="Natureza do Objeto"
                    atual={naturezaDoObjeto}
                    opcoes={sugestoesNaTela.naturezaDoObjeto}
                    onUsar={usarLido("naturezaDoObjeto")}
                  />
                </FormField>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label="Valor de Referência Estimado"
                    hint={partida ? "Vem zerado: a base econômica do processo novo é refeita." : undefined}
                  >
                    <MoneyInput value={valorRef} onChange={setValorRef} />
                    <SugestoesDoCampo
                      campo="Valor de Referência Estimado"
                      atual={valorRef}
                      opcoes={sugestoesNaTela.valorRef}
                      onUsar={usarLido("valorRef")}
                    />
                  </FormField>
                  <FormField label="Fundamento Legal">
                    <Input
                      value={fundamento}
                      onChange={(e) => setFundamento(e.target.value)}
                      placeholder="Ex: Art. 75, II, Lei 14.133/21"
                    />
                    <SugestoesDoCampo
                      campo="Fundamento Legal"
                      atual={fundamento}
                      opcoes={sugestoesNaTela.fundamento}
                      onUsar={usarLido("fundamento")}
                    />
                  </FormField>
                </div>
              </div>
            </div>
          )}

          {/* ── Documentos do processo novo ── */}
          {passo === "Documentos" && (
            <div>
              <h2 className={headingClasses}>Configurar Processo</h2>
              <p className={subtextClasses}>
                Selecione os documentos a gerar e configure as fases opcionais
                do processo.
              </p>

              <div className="mb-6">
                <span className={`mb-3 block ${labelClasses}`}>
                  Documentos a Gerar
                </span>
                <p className="m-0 mb-3 text-sm text-text-3">
                  Obrigatórios vêm travados; recomendados podem ser desmarcados.
                </p>
                <div className="flex flex-col gap-2.5">
                  {agruparAnexos(tiposCabiveis).map((grupo, i) => (
                    <div key={grupo.tipo} className="flex flex-col gap-2">
                      {cartaoDocumento(grupo.tipo, `${i + 1}.`)}
                      {/*
                        O anexo vem sob o principal, e não como mais um item da
                        lista: a minuta de contrato é divulgada com o edital
                        (Art. 18, VI), não à parte dele.
                      */}
                      {grupo.anexos.map((anexo, j) => (
                        <div
                          key={anexo}
                          className="ml-4 border-l-2 border-border pl-3 sm:ml-6 sm:pl-4"
                        >
                          {cartaoDocumento(anexo, `${i + 1}.${j + 1}`, true)}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                {orientacao && (
                  <InfoBanner tone="info" className="mt-3">
                    {orientacao}
                  </InfoBanner>
                )}
              </div>
            </div>
          )}

          {/* ── Passo 4 do processo novo: os pontos herdados (ADR-126 do back-end) ── */}
          {passo === "Pontos Herdados" && partida && (
            <div>
              <h2 className={headingClasses}>Pontos de Atenção Herdados</h2>
              <p className={subtextClasses}>
                Os pontos marcados entram no processo novo como Orientações herdadas, no painel de apontamentos, e
                avisam na geração de cada documento até serem atendidos. Desmarque o que não vale para o processo
                novo.
              </p>
              {partida.candidatos.length === 0 ? (
                <InfoBanner tone="info">
                  O processo antigo não tem apontamento aberto nem orientação no item 6 do despacho de sugestão de
                  arquivamento: o processo novo abre sem pontos herdados.
                </InfoBanner>
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-text-3">
                      {pontos.length} de {partida.candidatos.length} marcados
                    </span>
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setPontos(partida.candidatos.map((c) => c.chave))}
                      >
                        Marcar Todos
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setPontos([])}
                      >
                        Desmarcar Todos
                      </Button>
                    </div>
                  </div>
                  <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                    {partida.candidatos.map((candidato) => {
                      const marcado = pontos.includes(candidato.chave);
                      return (
                        <li key={candidato.chave}>
                          <label
                            className={`flex cursor-pointer items-start gap-3 rounded-card px-4 py-3.5 ${
                              marcado ? "border-2 border-royal bg-ice" : "border border-border bg-surface"
                            }`}
                          >
                            <Checkbox
                              checked={marcado}
                              onChange={() => alternarPonto(candidato.chave)}
                              ariaLabel={`Herdar: ${candidato.resumo}`}
                              className="mt-1"
                            />
                            <span className="block min-w-0 flex-1">
                              <span className="block text-xs text-text-muted">{candidato.origem}</span>
                              <span className="mt-0.5 block text-base font-semibold break-words text-text-1">
                                {candidato.resumo}
                              </span>
                              {candidato.texto !== candidato.resumo && (
                                <span className="mt-1 block text-sm break-words whitespace-pre-line text-text-3">
                                  {candidato.texto}
                                </span>
                              )}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          )}

          {/* ── Ao incorporar: todos os documentos, com todas as versões (§154) ── */}
          {passo === "Documentos do Processo" && (
            <div>
              <h2 className={headingClasses}>Documentos do Processo</h2>
              <p className={subtextClasses}>
                Anexe tudo o que o processo já tem, de qualquer tipo e com todas as versões. Cada arquivo fica
                guardado como chegou e serve de base para o que for gerado aqui. Sem arquivo, o documento é
                elaborado na plataforma.
              </p>
              <div className="mb-4">
                <EspacoDoOrgao espaco={espacoExterno.data} problema={problemaDoEspaco} />
              </div>

              <section aria-label="DFD" className="mb-6 rounded-card border border-border bg-surface p-4">
                <div className="mb-3">
                  <span className="inline-flex flex-wrap items-center gap-2 font-display text-base font-bold text-text-1">
                    Documento de Formalização de Demanda (DFD)
                    <Tag tone="warning">Recomendado</Tag>
                  </span>
                  <p className="m-0 mt-1 text-sm text-text-3">
                    Cada arquivo vira um DFD do processo. Sem DFD, informe o Objeto da Demanda no próximo passo.
                  </p>
                </div>
                <DfdsDoIncorporado dfds={dfds} onChange={mudarDfds} leituras={leiturasDaLista} />
              </section>

              <span className={`mb-1 block ${labelClasses}`}>Da Modalidade Vigente</span>
              <p className="m-0 mb-3 text-sm text-text-3">
                Obrigatórios vêm travados; recomendados entram marcados. Marque o documento para anexar os arquivos dele.
              </p>
              <div className="flex flex-col gap-3">
                {agruparAnexos(tiposCabiveis).map((grupo, i) => (
                  <div key={grupo.tipo} className="flex flex-col gap-3">
                    {documentoComVersoes(grupo.tipo, `${i + 1}.`)}
                    {grupo.anexos.map((anexo, j) => (
                      <div key={anexo} className="ml-4 border-l-2 border-border pl-3 sm:ml-6 sm:pl-4">
                        {documentoComVersoes(anexo, `${i + 1}.${j + 1}`, true)}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              {orientacao && (
                <InfoBanner tone="info" className="mt-3">
                  {orientacao}
                </InfoBanner>
              )}

              {/*
                O que não cabe na modalidade vigente: o processo pode ter mudado
                de modalidade, e o documento da anterior é parte dos autos. Só
                entra com arquivo, como histórico, e a barra não o conta (ADR-139).
              */}
              {outrosTipos.length > 0 && (
                <div className="mt-6">
                  <span className={`mb-1 block ${labelClasses}`}>Outros Documentos</span>
                  <p className="m-0 mb-3 text-sm text-text-3">
                    Os de outra modalidade, se o processo mudou no caminho. Entram só com arquivo, como histórico,
                    e não contam no progresso.
                  </p>
                  <div className="flex flex-col gap-3">
                    {outrosTipos.map((tipo) => (
                      <section
                        key={tipo}
                        aria-label={CATALOGO[tipo].titulo}
                        className="rounded-card border border-border bg-surface p-4"
                      >
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          <span className="font-display text-base font-bold text-text-1">
                            {CATALOGO[tipo].titulo}
                          </span>
                          <Tag tone="neutral">Fora da modalidade vigente</Tag>
                        </div>
                        <VersoesDoTipo
                          tipo={tipo}
                          versoes={versoesDe(tipo)}
                          porTipo={versoes}
                          onChange={(lista) => mudarVersoes(tipo, lista)}
                          leituras={leiturasDaLista}
                        />
                      </section>
                    ))}
                  </div>
                </div>
              )}

              {/*
                O que fundamenta o processo e não é um dos documentos da
                plataforma (ADR-141 do back-end): cada arquivo é uma peça, com
                espécie e nome; a geração passa a consultá-las.
              */}
              <section aria-label="Outras Peças dos Autos" className="mt-6 rounded-card border border-border bg-surface p-4">
                <div className="mb-3">
                  <span className="font-display text-base font-bold text-text-1">Outras Peças dos Autos</span>
                  <p className="m-0 mt-1 text-sm text-text-3">
                    Pareceres, despachos, certidões, publicações e qualquer documento que fundamente o processo. O
                    nome vem do arquivo e pode ser ajustado; a data e o número da peça são opcionais.
                  </p>
                </div>
                <OutrasPecasDaLista pecas={outras} onChange={mudarOutras} leituras={leiturasDaLista} />
              </section>
            </div>
          )}

          {/* ── A revisão do que entra, antes de criar ── */}
          {passo === "Revisão" && (
            <div>
              <h2 className={headingClasses}>Revisão</h2>
              <p className={subtextClasses}>
                Confira o que entra no processo. Ao incorporar, o processo é criado e os arquivos sobem um a
                um, na ordem de cada lista.
              </p>
              <Lista rotulo="Documentos a incorporar" className="mb-4">
                {dfds.length > 0 && (
                  <li className="flex flex-wrap items-center gap-2">
                    <span className="flex-1 text-base font-semibold text-text-1">DFD</span>
                    <span className="text-sm text-text-3">
                      {dfds.length === 1 ? "1 arquivo" : `${dfds.length} arquivos, um DFD cada`}
                    </span>
                  </li>
                )}
                {outras.length > 0 && (
                  <li className="flex flex-wrap items-center gap-2">
                    <span className="flex-1 text-base font-semibold text-text-1">Outras Peças dos Autos</span>
                    <span className="text-sm text-text-3">
                      {outras.length === 1 ? "1 peça" : `${outras.length} peças`}
                    </span>
                  </li>
                )}
                {documentosEscolhidos.map((tipo) => {
                  const quantas = versoesDe(tipo).length;
                  return (
                    <li
                      key={tipo}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <span className="flex-1 text-base font-semibold text-text-1">{CATALOGO[tipo].titulo}</span>
                      {!tiposCabiveis.includes(tipo) && <Tag tone="neutral">Fora da modalidade vigente</Tag>}
                      <span className="text-sm text-text-3">
                        {quantas === 0
                          ? "Elaborar na plataforma"
                          : quantas === 1
                            ? "1 versão de fora"
                            : `${quantas} versões de fora; a última é a vigente`}
                      </span>
                    </li>
                  );
                })}
              </Lista>
              {obrigatoriosSemArquivo.length > 0 && (
                <InfoBanner tone="info">
                  Sem arquivo, {obrigatoriosSemArquivo.length === 1 ? "fica" : "ficam"} para elaborar na
                  plataforma: {obrigatoriosSemArquivo.join(", ")}.
                </InfoBanner>
              )}
            </div>
          )}

          {/*
            O processo já existe e faltou arquivo: no lugar das ações, o que
            faltou e a nova tentativa, que não cria o processo de novo.
          */}
          {incorporado ? (
            <section aria-label="Arquivos que não subiram" className="mt-8 rounded-card border border-border bg-surface p-5">
              <h3 className="m-0 mb-2 font-display text-md font-bold text-text-1">Processo Incorporado</h3>
              <InfoBanner tone="warning" className="mb-4">
                O processo foi criado, mas alguns arquivos não subiram. Tente de novo: o que já subiu não sobe
                outra vez. Se preferir, vá ao processo e anexe pelo cartão de cada documento.
              </InfoBanner>
              <ul className="m-0 mb-5 flex list-none flex-col gap-2 p-0">
                {(Object.keys(incorporado.pendencias) as ChaveDoEnvio[]).map((chave) => {
                  const pendencia = incorporado.pendencias[chave];
                  return (
                    pendencia && (
                      <li key={chave} className="text-base text-text-2">
                        <span className="font-semibold text-text-1">{rotuloDoEnvio(chave)}:</span>{" "}
                        <span className="break-words">{pendencia.nomes.join(", ")}</span>
                        {pendencia.motivo && (
                          <span className="block text-sm text-text-3">Motivo: {pendencia.motivo}</span>
                        )}
                      </li>
                    )
                  );
                })}
              </ul>
              <p id="motivo-envio" className="sr-only">
                Os arquivos estão subindo.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  size="lg"
                  disabled={enviarDocumentos.isPending}
                  ariaDescribedBy="motivo-envio"
                  onClick={() => enviarOsDocumentos(incorporado.processoId, incorporado.resultado.enviados)}
                >
                  {enviarDocumentos.isPending ? "Enviando os arquivos..." : "Tentar de Novo"}
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  disabled={enviarDocumentos.isPending}
                  ariaDescribedBy="motivo-envio"
                  onClick={() => router.push(rotaDoProcesso(incorporado.processoId))}
                >
                  Ir para o Processo
                </Button>
              </div>
            </section>
          ) : (
          <div className="mt-8 flex flex-wrap gap-3">
            {step > 1 && (
              <Button
                variant="secondary"
                size="lg"
                onClick={() => irParaOPasso(step - 1)}
              >
                Voltar
              </Button>
            )}
            {caminhoInadequado && analise && (
              <CaminhoInadequado
                id="motivo-caminho"
                caminho={caminhoInadequado}
                analise={analise}
                tipo={respostas.tipo}
                onTipo={
                  naNecessidade && analisar ? undefined : (tipo) => setRespostas((atuais) => ({ ...atuais, tipo }))
                }
                justificativa={justificativaDoCaminho}
                onJustificativa={setJustificativaDoCaminho}
              />
            )}
            {leilaoParaComprar && (
              <InfoBanner tone="warning" className="w-full">
                <span id="motivo-leilao">
                  <strong>O leilão serve para o órgão vender bens</strong> (Art. 6º, XL, e Art. 76 da Lei 14.133/21), e a
                  descrição trata de uma aquisição.{" "}
                  <button
                    type="button"
                    onClick={() => irParaOPasso(1)}
                    className="cursor-pointer border-none bg-transparent p-0 font-semibold text-royal"
                  >
                    Escolha outro caminho
                  </button>{" "}
                  ou, se o processo é mesmo de venda, diga isso na descrição.
                </span>
              </InfoBanner>
            )}
            {!semContinuar && (
              <>
                <p id="motivo-avancar" className={faltam.length > 0 ? "m-0 w-full text-sm text-text-3" : "sr-only"}>
                  {faltam.length > 0
                    ? `Falta preencher: ${emLista(faltam)}.`
                    : "Preencha os campos obrigatórios desta etapa para avançar."}
                </p>
                <Button
                  size="lg"
                  disabled={
                    !canProceed || criarProcesso.isPending || enviarDocumentos.isPending || abrirProcessoNovo.isPending
                  }
                  ariaDescribedBy={leilaoParaComprar ? "motivo-leilao" : faltaJustificar ? "motivo-caminho" : "motivo-avancar"}
                  onClick={() => {
                    if (naNecessidade) levarANecessidade();
                    if (step < ultimoPasso) irParaOPasso(step + 1);
                    else handleCreate();
                  }}
                >
                  {abrirProcessoNovo.isPending
                    ? "Abrindo processo novo..."
                    : enviarDocumentos.isPending
                    ? "Enviando os arquivos..."
                    : criarProcesso.isPending
                    ? incorporar
                      ? "Incorporando processo..."
                      : "Criando processo..."
                    : step === ultimoPasso && incorporar
                      ? "Incorporar Processo →"
                      : step === ultimoPasso && partida
                      ? "Abrir Processo Novo →"
                      : step === ultimoPasso
                      ? // O rótulo prometia levar ao ETP (ou ao DFD) e levava à
                        // lista. Promessa de navegação que não se cumpre é pior que
                        // rótulo genérico: a pessoa procura a tela que não abriu.
                        "Criar Processo →"
                      : "Continuar →"}
                </Button>
              </>
            )}
          </div>
          )}
        </div>

        {/* Resumo do processo — acompanha as escolhas do wizard */}
        <aside className="lg:sticky lg:top-4 lg:self-start">
          <div className="rounded-card border border-border bg-surface p-5">
            <h3 className="m-0 mb-1 font-display text-base font-bold text-text-1">
              Resumo do Processo
            </h3>
            <p className="m-0 mb-4 text-sm text-text-3">
              {/* Sem monoespaçada nem destaque: monoespaçada é para
                  identificador de verdade (PROC-2026-000007), e esta é uma
                  frase — destacá-la faz parecer que já existe um número. */}
              Número <span className="text-text-muted">{numeroProcesso}</span>
            </p>
            <dl className="flex flex-col gap-3">
              {[
                {
                  rotulo: "Modalidade",
                  valor: modalidadeSel
                    ? rotuloDaModalidade(modalidadeSel.valor, forma)
                    : undefined,
                },
                { rotulo: "Secretaria", valor: secretariaNome },
                { rotulo: "Descrição", valor: objeto.trim() },
                { rotulo: "Número no órgão", valor: numeroNoOrgao.trim() },
                ...(partida ? [{ rotulo: "Originado de", valor: partida.numero }] : []),
                ...(incorporar
                  ? [
                      {
                        rotulo: "Abertura no órgão",
                        valor: problemaNaAbertura === null ? formatData(abertoNoOrgaoEm) : "",
                      },
                    ]
                  : []),
                {
                  rotulo: "Objeto da demanda",
                  valor:
                    objetoDemanda.trim() ||
                    (temDfd ? "Definido pelo DFD anexado" : ""),
                },
                {
                  rotulo: "Valor de referência",
                  valor: valorRef.trim() ? formatBRL(parseValorBR(valorRef)) : "",
                },
                {
                  rotulo: "Documentos",
                  valor: documentosEscolhidos.join(" · "),
                },
                ...(incorporar
                  ? [
                      {
                        rotulo: "DFDs",
                        valor: dfds.length === 0 ? "" : dfds.length === 1 ? "1 arquivo" : `${dfds.length} arquivos`,
                      },
                      {
                        rotulo: "Documentos de fora",
                        valor: tiposComVersao
                          .map((tipo) => {
                            const quantas = versoesDe(tipo).length;
                            return quantas > 1 ? `${tipo} (${quantas} versões)` : tipo;
                          })
                          .join(" · "),
                      },
                    ]
                  : []),
                ...(partida
                  ? [
                      {
                        rotulo: "Pontos herdados",
                        // Zero é escolha, e não "não definido".
                        valor: pontosHerdadosPorExtenso(pontos.length),
                      },
                    ]
                  : []),
              ].filter((item) => item.valor).map((item) => (
                <div key={item.rotulo}>
                  <dt className="text-2xs font-semibold tracking-caps text-text-muted uppercase">
                    {item.rotulo}
                  </dt>
                  <dd className="m-0 mt-0.5 text-base break-words text-text-1">
                    {item.valor}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}
