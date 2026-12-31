"use client"

import { useState } from "react"

import { useToast } from "@/components/shared/providers"
import { Button } from "@/components/ui"
import { IconDownload } from "@/components/ui/icons"
import { baixarCopiaDoRegistro } from "@/lib/api/procurement-client"
import { salvarArquivo } from "@/lib/navegador/salvar-arquivo"

/** Baixa a cópia do registro da base pública, a prova do preço importado (§199). Funciona no processo encerrado. */
export function CopiaDoRegistro({ processoId, coletaId }: { processoId: string; coletaId: string }) {
  const showToast = useToast()
  const [baixando, setBaixando] = useState(false)
  const [cpfCoberto, setCpfCoberto] = useState(false)

  const baixar = async () => {
    setBaixando(true)
    try {
      const copia = await baixarCopiaDoRegistro(processoId, coletaId)
      salvarArquivo(copia.conteudo, copia.nomeSugerido ?? "copia-do-registro.json")
      setCpfCoberto(copia.cpfCoberto)
    } catch (erro) {
      showToast(erro instanceof Error ? erro.message : "Não foi possível baixar a cópia do registro.")
    } finally {
      setBaixando(false)
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="secondary"
        icon={<IconDownload size={13} />}
        disabled={baixando}
        onClick={() => void baixar()}
      >
        {baixando ? "Baixando..." : "Baixar Cópia do Registro"}
      </Button>
      <span role="status" className="text-xs text-text-3">
        {cpfCoberto ? "O CPF saiu coberto. O SHA-256 é o do registro original." : ""}
      </span>
    </div>
  )
}
