import { useEffect } from 'react'

export const APP_NAME = 'Prumo'

/** Título da aba: "Transações · Prumo". Ajuda quem tem várias abas abertas e leitores de tela. */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])
}
