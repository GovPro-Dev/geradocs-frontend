import { Redirecionar } from "@/components/layout/redirecionar"

/** As secretarias viraram seção da Equipe (§163); o endereço antigo leva a ela. */
export default function Page() {
  return <Redirecionar para="/configuracoes/equipe#secretarias" />
}
