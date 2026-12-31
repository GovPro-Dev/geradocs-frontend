import { useEffect, useState } from "react"

/** O valor depois de parar de mudar por um instante: evita um pedido ao servidor por tecla. */
export function useValorEstavel(valor: string, esperaMs = 500): string {
  const [estavel, setEstavel] = useState(valor)

  useEffect(() => {
    const espera = setTimeout(() => setEstavel(valor), esperaMs)
    return () => clearTimeout(espera)
  }, [valor, esperaMs])

  return estavel
}
