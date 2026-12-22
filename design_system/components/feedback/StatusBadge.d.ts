/** Process status pill with colored dot (fixed vocabulary). */
export interface StatusBadgeProps {
  status: "rascunho" | "em_revisao" | "aguardando" | "aprovado" | "rejeitado" | "concluido";
  size?: "sm" | "md";
  /** Concluded without contracting ("Revogado", "Anulado", "Arquivado"): replaces the label, in gray. */
  desfecho?: string;
}
