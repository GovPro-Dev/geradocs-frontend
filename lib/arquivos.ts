/**
 * ".pdf,.docx" → "PDF, DOCX": os formatos como a área de envio os mostra.
 * Tipo MIME ("application/pdf") não aparece: a extensão é o que a pessoa
 * reconhece no nome do arquivo.
 */
export function formatosLegiveis(accept: string): string {
  return accept
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.startsWith("."))
    .map((item) => item.slice(1).toUpperCase())
    .join(", ")
}
