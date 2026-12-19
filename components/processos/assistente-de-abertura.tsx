"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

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
  useAnexarVersoesExternas,
  useConfigTenant,
  useCriarProcesso,
  useEspacoExterno,
  usePerfil,
} from "@/lib/api/hooks";
import { useToast } from "@/components/shared/providers";
import {
  CamposDoDocumentoExterno,
  EspacoDoOrgao,
  RASCUNHO_EXTERNO_VAZIO,
  type RascunhoDoDocumentoExterno,
} from "@/components/processos/documento-externo";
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
import { NaturezaDoObjetoEmPilulas } from "@/components/processos/natureza-do-objeto";
import { RascunhoRecuperado } from "@/components/shared/rascunho-recuperado"
import { pontosHerdadosPorExtenso, problemaNoNumeroDoProcessoNovo, rotuloDaModalidade } from "@/lib/dominio";
import { rotaDaConferenciaDaDivisao, rotaDoProcesso } from "@/lib/documentos/rotas";
import { dataBrasiliaISO, formatBRL, formatData, parseValorBR } from "@/lib/format";
import {
  problemaDeEspaco,
  LEI_14133_PUBLICADA,
  problemaNaAberturaNoOrgao,
  problemaNoArquivoExterno,
  problemaNoRascunhoExterno,
  problemaNoNumeroDoIncorporado,
  problemaNoNumeroNoOrgao,
} from "@/lib/dominio";
import { useRascunhoLocal } from "@/lib/navegador/rascunho-local"
import {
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
    desc: "Para aquisição de bens e serviços comuns",
    icon: <IconCart size={22} />,
  },
  {
    key: "concorrencia",
    valor: "Concorrência",
    desc: "Para obras, serviços e compras de grande vulto",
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
    desc: "Para alienação de bens móveis ou imóveis",
    icon: <IconGavel size={22} />,
  },
  {
    key: "dialogo",
    valor: "Diálogo Competitivo",
    desc: "Para contratações de inovação técnica ou complexidade elevada",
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
    desc: "Para seleção de prestadores de serviços",
    icon: <IconClipboard size={22} />,
  },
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
  const anexarDeFora = useAnexarVersoesExternas();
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
  /*
    Ao incorporar, um quarto passo: os documentos que o órgão já produziu, cada
    um anexado como versão 0 (ADR-105 do back-end). O processo novo não tem
    documento feito fora, e o passo não existe para ele.
  */
  const passos = incorporar
    ? ["Modalidade", "Identificação", "Documentos", "Documentos de Fora"]
    : partida
      ? ["Modalidade", "Identificação", "Documentos", "Pontos Herdados"]
      : ["Modalidade", "Identificação", "Documentos"];
  const ultimoPasso = passos.length;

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

  // Passo 4 — o arquivo de cada documento feito fora, quando houver.
  const [deFora, setDeFora] = useState<Partial<Record<TipoDocumento, RascunhoDoDocumentoExterno>>>({});
  const rascunhoDe = (tipo: TipoDocumento) => deFora[tipo] ?? RASCUNHO_EXTERNO_VAZIO;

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
  const documentosEscolhidos = regra
    ? ordenar([
        ...regra.obrigatorios,
        ...opcionaisSelecionados.filter(
          (t) => regra.opcionais.includes(t) && tiposCabiveis.includes(t),
        ),
      ])
    : [];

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

  // Ao menos um entre DFD e Objeto da Demanda alimenta o ETP — um dos dois é
  // obrigatório. O processo novo nasce sem DFD: o objeto da demanda é a saída.
  const dfdOuObjeto = dfdFile !== null || objetoDemanda.trim() !== "";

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
    barrar depois deixaria o processo criado com os anexos pela metade. Só
    entra na soma o arquivo que passou nas outras regras, que já têm o aviso
    dele; sem o espaço lido, nada barra, e o servidor decide.
  */
  const problemaDoEspaco = problemaDeEspaco(
    documentosEscolhidos.flatMap((tipo) => {
      const arquivo = rascunhoDe(tipo).arquivo;
      return arquivo && problemaNoArquivoExterno(arquivo) === null ? [arquivo.size] : [];
    }),
    espacoExterno.data,
  );

  const canProceed =
    (step === 1 &&
      modalidade !== "" &&
      (!ehDispensa || formaDaDispensa !== "")) ||
    (step === 2 &&
      secretaria !== "" &&
      objeto.trim() !== "" &&
      dfdOuObjeto &&
      problemaNoNumero === null &&
      problemaNaAbertura === null) ||
    step === 3 ||
    (step === 4 &&
      // O quarto passo do processo novo são os pontos herdados: nenhum é escolha válida.
      (partida !== undefined ||
        (documentosEscolhidos.every((tipo) => problemaNoRascunhoExterno(rascunhoDe(tipo)) === null) &&
          problemaDoEspaco === null)));

  // A numeração é atribuída de forma atômica pelo back-end na criação.
  // Não antecipamos um número no cliente para evitar colisões entre usuários.
  // "pelo servidor" era ambíguo justamente aqui: nesta plataforma "servidor" é
  // a pessoa que usa o sistema, não a máquina que responde.
  const numeroProcesso = "Gerado na criação";
  const secretariaNome = tenant?.secretarias.find((item) => item.id === secretaria)?.nome ?? "";

  /*
    Só os documentos que ficaram no processo: quem voltou e trocou a
    modalidade pode ter escolhido arquivo para um documento que já não cabe.
  */
  const anexosDeFora = incorporar
    ? documentosEscolhidos.flatMap((tipo) => {
        const rascunho = rascunhoDe(tipo);
        return rascunho.arquivo
          ? [
              {
                tipo,
                arquivo: rascunho.arquivo,
                ...(rascunho.autor.trim() ? { autor: rascunho.autor.trim() } : {}),
                ...(rascunho.datadoEm ? { datadoEm: rascunho.datadoEm } : {}),
                ...(rascunho.peca.trim() ? { peca: rascunho.peca.trim() } : {}),
              },
            ]
          : [];
      })
    : [];

  /*
    O processo já existe quando os arquivos sobem. Falhou algum, a pessoa vai
    ao processo, onde o cartão do documento deixa anexar de novo; criar outra
    vez duplicaria o processo.
  */
  const anexarDocumentosDeFora = (processoId: string) => {
    const detalhe = `/processos/detalhe?id=${encodeURIComponent(processoId)}`;
    anexarDeFora.mutate(
      { processoId, anexos: anexosDeFora },
      {
        onSuccess: ({ anexados, falhas }) => {
          if (falhas.length === 0) {
            showToast(
              anexados.length === 1
                ? "Processo incorporado com 1 documento de fora. Confira a divisão dele em seções."
                : `Processo incorporado com ${anexados.length} documentos de fora. Confira a divisão de cada um em seções.`,
            );
            // A conferência, um documento por vez, é o último passo da incorporação (ADR-129 do back-end).
            const [primeiro, ...resto] = ordenar(anexados);
            router.push(primeiro ? rotaDaConferenciaDaDivisao(processoId, primeiro, resto) : detalhe);
            return;
          }
          showToast(
            `Processo incorporado. Não foi possível anexar: ${falhas
              .map((f) => `${f.tipo} (${f.mensagem})`)
              .join("; ")}. Anexe pelo cartão do documento.`,
          );
          router.push(detalhe);
        },
        onError: () => {
          showToast("Processo incorporado. Confira os documentos de fora no processo.");
          router.push(detalhe);
        },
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
        secretaria,
        valorEstimado: valorNumerico,
        fundamentoLegal: fundamento.trim() || undefined,
        dfdConteudo,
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
          if (anexosDeFora.length > 0) {
            anexarDocumentosDeFora(processo.id);
            return;
          }
          // A lista já é integrada e exibe o rascunho persistido.
          router.push("/processos");
        },
        onError: (erro) => showToast(erro.message),
      },
    );
  };


  return (
    <div className="w-full p-4 sm:p-5 lg:p-7">
      <div className="mb-8">
        <StepIndicator steps={passos} current={step} />
      </div>
      {local.recuperado && (
        <RascunhoRecuperado recuperado={local.recuperado} onDescartar={local.descartar} className="mb-6" />
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          {/* ── Passo 1 ── */}
          {step === 1 && (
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
              <h2 className={headingClasses}>Selecione a Modalidade</h2>
              <p className={subtextClasses}>
                Escolha a modalidade de licitação de acordo com o objeto e os
                valores estimados.
              </p>

              <div className="mb-6 flex flex-col gap-2.5">
                {modalidades.map((m) => (
                  <ChoiceCard
                    key={m.key}
                    selected={modalidade === m.key}
                    onClick={() => escolherModalidade(m.key)}
                    icon={m.icon}
                    title={MODALIDADE_LABEL[m.valor]}
                    desc={m.desc}
                  />
                ))}
              </div>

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

          {/* ── Passo 2 ── */}
          {step === 2 && (
            <div>
              <h2 className={headingClasses}>Identificação do Processo</h2>
              <p className={subtextClasses}>
                Informe os dados básicos. A descrição do processo é obrigatória
                e identifica-o no painel e nos documentos.
              </p>

              <div className="flex flex-col gap-4.5">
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
                            <Link href="/configuracoes/secretarias" className="font-semibold underline">
                              Configurações
                            </Link>
                            .
                          </>
                        ) : (
                          "Peça ao coordenador para cadastrar uma."
                        )}
                      </InfoBanner>
                    </div>
                  ) : (
                    secretaria === "" && (
                      <div className="mt-2">
                        <ValidationMsg
                          type="error"
                          msg="Selecione a secretaria requisitante para continuar."
                        />
                      </div>
                    )
                  )}
                </FormField>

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
                  {objeto.trim() === "" && (
                    <div className="mt-2">
                      <ValidationMsg
                        type="error"
                        msg="Informe a descrição do processo para continuar."
                      />
                    </div>
                  )}
                </FormField>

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
                  {problemaNoNumero && (
                    <div className="mt-2">
                      <ValidationMsg type="error" msg={problemaNoNumero} />
                    </div>
                  )}
                </FormField>

                {incorporar && (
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
                    {problemaNaAbertura && (
                      <div className="mt-2">
                        <ValidationMsg type="error" msg={problemaNaAbertura} />
                      </div>
                    )}
                  </FormField>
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
                ) : (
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
                    onArquivo={setDfdConteudo}
                    placeholder="Clique para selecionar o DFD ou arraste o arquivo aqui"
                    accept=".pdf,.docx,.doc"
                  />
                </div>
                )}

                <FormField
                  label="Objeto da Demanda"
                  required={!dfdFile}
                  hint={dfdFile ? undefined : partida ? "Obrigatório: o processo novo abre sem DFD." : "Obrigatório sem DFD."}
                >
                  <Textarea
                    value={objetoDemanda}
                    onChange={(e) => setObjetoDemanda(e.target.value)}
                    placeholder="Ex: Aquisição de 150 microcomputadores tipo desktop e periféricos para os laboratórios..."
                    rows={3}
                  />
                  {!dfdOuObjeto && (
                    <div className="mt-2">
                      <ValidationMsg
                        type="error"
                        msg={
                          partida
                            ? "Preencha o Objeto da Demanda para continuar."
                            : "Anexe o DFD ou preencha o Objeto da Demanda para continuar."
                        }
                      />
                    </div>
                  )}
                </FormField>

                <FormField
                  label="Natureza do Objeto"
                  hint="Escolhe a minuta da AGU do TR e do Contrato e traz ao ETP os tópicos dela."
                >
                  <NaturezaDoObjetoEmPilulas
                    valor={naturezaDoObjeto}
                    onChange={setNaturezaDoObjeto}
                    rotuloVazio="Não informar agora"
                  />
                </FormField>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    label="Valor de Referência Estimado"
                    hint={partida ? "Vem zerado: a base econômica do processo novo é refeita." : undefined}
                  >
                    <MoneyInput value={valorRef} onChange={setValorRef} />
                  </FormField>
                  <FormField label="Fundamento Legal">
                    <Input
                      value={fundamento}
                      onChange={(e) => setFundamento(e.target.value)}
                      placeholder="Ex: Art. 75, II, Lei 14.133/21"
                    />
                  </FormField>
                </div>
              </div>
            </div>
          )}

          {/* ── Passo 3 ── */}
          {step === 3 && (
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
          {step === 4 && partida && (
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

          {/* ── Passo 4, só ao incorporar ── */}
          {step === 4 && incorporar && (
            <div>
              <h2 className={headingClasses}>Documentos de Fora</h2>
              <p className={subtextClasses}>
                Anexe o que o órgão já produziu. O arquivo fica guardado como chegou, como versão 0, e pode
                ser baixado a qualquer momento. Sem arquivo, o documento é elaborado na plataforma.
              </p>
              <div className="mb-3">
                <EspacoDoOrgao espaco={espacoExterno.data} problema={problemaDoEspaco} />
              </div>
              <div className="flex flex-col gap-3">
                {documentosEscolhidos.map((tipo) => (
                  <section
                    key={tipo}
                    aria-label={CATALOGO[tipo].titulo}
                    className="rounded-card border border-border bg-surface p-4"
                  >
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-text-1">
                        {CATALOGO[tipo].titulo}
                      </span>
                      <Tag tone={rascunhoDe(tipo).arquivo ? "info" : "neutral"}>
                        {rascunhoDe(tipo).arquivo ? "Versão 0 feita fora" : "Elaborar na plataforma"}
                      </Tag>
                    </div>
                    <CamposDoDocumentoExterno
                      tipo={tipo}
                      valor={rascunhoDe(tipo)}
                      onChange={(valor) => setDeFora((atual) => ({ ...atual, [tipo]: valor }))}
                    />
                  </section>
                ))}
              </div>
            </div>
          )}

          {/* Ações */}
          <div className="mt-8 flex flex-wrap gap-3">
            {step > 1 && (
              <Button
                variant="secondary"
                size="lg"
                onClick={() => setStep((s) => s - 1)}
              >
                Voltar
              </Button>
            )}
            <p id="motivo-avancar" className="sr-only">
              Preencha os campos obrigatórios desta etapa para avançar.
            </p>
            <Button
              size="lg"
              disabled={
                !canProceed || criarProcesso.isPending || anexarDeFora.isPending || abrirProcessoNovo.isPending
              }
              ariaDescribedBy="motivo-avancar"
              onClick={() => {
                if (step < ultimoPasso) setStep((s) => s + 1);
                else handleCreate();
              }}
            >
              {abrirProcessoNovo.isPending
                ? "Abrindo processo novo..."
                : anexarDeFora.isPending
                ? "Anexando documentos de fora..."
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
          </div>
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
                    (dfdFile ? "Definido pelo DFD anexado" : ""),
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
                        rotulo: "Documentos de fora",
                        valor: anexosDeFora.map((a) => a.tipo).join(" · "),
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
              ].map((item) => (
                <div key={item.rotulo}>
                  <dt className="text-2xs font-semibold tracking-caps text-text-muted uppercase">
                    {item.rotulo}
                  </dt>
                  <dd className="m-0 mt-0.5 text-base break-words text-text-1">
                    {item.valor ? (
                      item.valor
                    ) : (
                      <span className="text-text-faint">Não definido</span>
                    )}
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
