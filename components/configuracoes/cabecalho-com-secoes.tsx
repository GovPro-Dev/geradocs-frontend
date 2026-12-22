import { NavegacaoDaPagina, type SecaoNavegavel } from "@/components/configuracoes/navegacao-da-pagina"
import { TituloDaPagina } from "@/components/layout/titulo-da-pagina"

/**
 * O alto de uma página com seções (§163), na mesma altura do menu lateral.
 *
 * As linhas dos dois lados coincidem. Parada, a página tem o título e a
 * navegação em 144px, onde o menu termina a entidade (60px do logo e 84px
 * dela). Ao rolar, sobra a navegação, com os 60px do logo. O título fica em
 * 56px porque os 28px de cima são a margem da página.
 */
export function CabecalhoComSecoes({
  titulo,
  descricao,
  secoes,
}: {
  titulo: string
  descricao: string
  secoes: SecaoNavegavel[]
}) {
  return (
    <>
      <div className="lg:h-14">
        <TituloDaPagina titulo={titulo} descricao={descricao} />
      </div>
      <NavegacaoDaPagina secoes={secoes} />
    </>
  )
}
