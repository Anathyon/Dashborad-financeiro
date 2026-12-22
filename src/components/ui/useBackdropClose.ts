import { useRef, type MouseEvent, type PointerEvent } from 'react'

/**
 * Fecha o <dialog> com um clique no fundo escurecido, mas não quando um arrasto começa dentro da caixa e termina
 * fora (ao selecionar o texto de um campo, por exemplo): o navegador manda esse clique para o próprio <dialog>, e
 * fechar ali perderia o que foi digitado. Espalhe o retorno nas props do <dialog>.
 */
export function useBackdropClose() {
  const pressedOnBackdrop = useRef(false)
  return {
    onPointerDown: (e: PointerEvent<HTMLDialogElement>) => { pressedOnBackdrop.current = e.target === e.currentTarget },
    onClick: (e: MouseEvent<HTMLDialogElement>) => {
      const close = pressedOnBackdrop.current && e.target === e.currentTarget
      pressedOnBackdrop.current = false
      if (close) e.currentTarget.close()
    },
  }
}
