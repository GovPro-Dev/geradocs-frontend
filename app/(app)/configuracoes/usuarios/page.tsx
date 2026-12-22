import { Redirecionar } from "@/components/layout/redirecionar"

/** Os usuários viraram seção da Equipe (§163); o endereço antigo leva a ela. */
export default function Page() {
  return <Redirecionar para="/configuracoes/equipe#usuarios" />
}
