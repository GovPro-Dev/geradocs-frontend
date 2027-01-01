/**
 * Leva a uma seção da própria página pela âncora (decisão 220): a seção recolhida abre e a navegação rola até ela.
 *
 * O endereço acompanha, para a seção ter link, sem entrada nova no histórico. O navegador só avisa a mudança de
 * âncora que ele mesmo faz, e não avisa o segundo clique no mesmo atalho: por isso o aviso é nosso.
 */
export function irParaSecao(id: string): void {
  window.history.replaceState(window.history.state, "", `#${id}`)
  window.dispatchEvent(new HashChangeEvent("hashchange"))
}
