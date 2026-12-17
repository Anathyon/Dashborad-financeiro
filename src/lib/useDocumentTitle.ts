import { useEffect } from 'react'

export const APP_NAME = 'FinDash'

/** Título da aba: "Transações · FinDash". Ajuda quem tem várias abas abertas e leitores de tela. */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])
}
