import { InfoBanner, Tag } from "@/components/ui"
import type { ItemDaOrigem, OrigemDaAlternativa as Origem } from "@/lib/api/atas-client"
import { linhasDosAvisos, nomeDoItem, rotuloDaAlternativa, situacaoDaAta } from "@/lib/dominio/atas"
import { formatPrecoUnitario, formatQuantidadeBR } from "@/lib/format"

/**
 * De onde saiu a alternativa que nasceu de uma compra do PNCP, como está hoje (§182): o órgão, o preço, a Ata e o
 * que conferir. Os avisos vêm prontos do servidor da API, e nenhum trava. Com orçamento sigiloso sai sem o preço (§189).
 */
export function OrigemDaAlternativa({ origem, sigilo = false }: { origem: Origem; sigilo?: boolean | undefined }) {
  const lembretes = origem.avisos.filter((aviso) => aviso.lembrete)
  const aConferir = linhasDosAvisos(origem)
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-lg bg-ice p-3 text-sm text-text-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Tag tone="info">{rotuloDaAlternativa(origem.tipo)}</Tag>
        <span className="min-w-0">
          {origem.orgao}
          {origem.lugar ? ` (${origem.lugar})` : ""}
        </span>
        {origem.link && <LinkDoPncp href={origem.link} texto="Ver a compra" nome={`Ver a compra de ${origem.orgao}`} />}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {origem.itens.map((item) => (
          <LinhaDoItem key={`${item.itemId}:${item.registro}`} item={item} sigilo={sigilo} />
        ))}
      </ul>
      {aConferir.length > 0 && (
        <InfoBanner tone="warning">
          <ul aria-label="O que Conferir" className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {aConferir.map((linha) => (
              <li key={linha}>{linha}</li>
            ))}
          </ul>
        </InfoBanner>
      )}
      {lembretes.map((aviso) => (
        <p key={aviso.texto} className="m-0 text-xs text-text-3">
          {aviso.texto}
        </p>
      ))}
    </div>
  )
}

function LinhaDoItem({ item, sigilo }: { item: ItemDaOrigem; sigilo: boolean }) {
  const { ata } = item
  return (
    <li>
      <span className="font-medium text-text-1">{nomeDoItem(item.descricao)}</span>
      {": "}
      {!sigilo && <span className="font-mono text-petroleum">{formatPrecoUnitario(item.preco)}</span>}
      {item.unidade ? `${sigilo ? "" : " "}por ${item.unidade}` : ""}
      {item.quantidade !== null && ` · quantidade ${formatQuantidadeBR(item.quantidade)}`}
      {item.limite !== null && ` · até ${formatQuantidadeBR(item.limite)} por adesão (Art. 86, § 4º)`}
      {ata && (
        <span className="block text-xs text-text-3">
          Ata {ata.rotulo}, {situacaoDaAta(ata)}
          {ata.link && (
            <>
              {" · "}
              <LinkDoPncp href={ata.link} texto="Ver a Ata" nome={`Ver a Ata ${ata.rotulo}`} />
            </>
          )}
        </span>
      )}
    </li>
  )
}

function LinkDoPncp({ href, texto, nome }: { href: string; texto: string; nome: string }) {
  return (
    <a
      className="text-xs font-semibold underline"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${nome} (abre em outra aba)`}
    >
      {texto}
    </a>
  )
}
