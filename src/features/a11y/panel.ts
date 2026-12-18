/** Pedido para abrir o painel de acessibilidade (um só, montado em A11yLayer). */
export const OPEN_A11Y_EVENT = 'findash:a11y-panel'

/** Abre o painel de acessibilidade de qualquer lugar (botões, paleta de comandos). */
export const openA11yPanel = () => window.dispatchEvent(new Event(OPEN_A11Y_EVENT))
