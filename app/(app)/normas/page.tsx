import { Redirecionar } from "@/components/layout/redirecionar"

/** As normas viraram seção dos Padrões do Órgão (§163); o endereço antigo leva a ela. */
export default function Page() {
  return <Redirecionar para="/configuracoes/orgao#normas" />
}
