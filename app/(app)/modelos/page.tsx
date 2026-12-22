import { Redirecionar } from "@/components/layout/redirecionar"

/** Os modelos viraram seção dos Padrões do Órgão (§163); o endereço antigo leva a ela. */
export default function Page() {
  return <Redirecionar para="/configuracoes/orgao#modelos" />
}
