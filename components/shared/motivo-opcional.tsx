"use client"

import { Button, FormField, Textarea } from "@/components/ui"

/** O motivo cabe em 1.000 caracteres, como no servidor da API. */
export const MAXIMO_DO_MOTIVO = 1000

/**
 * O motivo que ninguém é obrigado a dar (§188): os prontos, de um toque, enchem o campo, que pode ser completado ou
 * ficar vazio. O texto vai à trilha do processo.
 */
export function MotivoOpcional({
  prontos,
  valor,
  onChange,
}: {
  prontos: readonly string[]
  valor: string
  onChange: (motivo: string) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <FormField label="Motivo (Opcional)">
        <Textarea
          value={valor}
          onChange={(e) => onChange(e.target.value.slice(0, MAXIMO_DO_MOTIVO))}
          rows={2}
          ariaLabel="Motivo (Opcional)"
        />
      </FormField>
      <div role="group" aria-label="Motivos prontos" className="flex flex-wrap gap-1.5">
        {prontos.map((motivo) => (
          <Button key={motivo} size="sm" variant="secondary" onClick={() => onChange(motivo)}>
            {motivo}
          </Button>
        ))}
      </div>
    </div>
  )
}
