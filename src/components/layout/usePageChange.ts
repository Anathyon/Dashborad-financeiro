import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * Troca de página (outro caminho, não só outros filtros na URL): a nova começa do topo e o foco vai para o conteúdo
 * principal, para o leitor de tela perceber a troca e o Tab seguir dali. Voltar/avançar fica com o navegador, que
 * devolve a rolagem de antes; com âncora (#casa), quem rola é a própria página.
 */
export function usePageChange() {
  const { pathname, hash } = useLocation()
  const navigation = useNavigationType()
  // só o caminho conta: filtros e abas na URL não são outra página
  const shown = useRef(pathname)
  useEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    if (navigation === 'POP' || hash) return
    window.scrollTo(0, 0)
    document.getElementById('conteudo')?.focus({ preventScroll: true })
  }, [pathname, hash, navigation])
}
