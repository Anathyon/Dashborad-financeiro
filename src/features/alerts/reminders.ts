import type { Alert } from './alerts'

/** Lembretes do navegador (Notification API). Sem servidor de push: só aparecem com o app aberto ou ao abrir. */
export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window

export type ReminderPermission = NotificationPermission | 'unsupported'

export const reminderPermission = (): ReminderPermission => (notificationsSupported() ? Notification.permission : 'unsupported')

export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (!notificationsSupported()) return 'unsupported'
  return Notification.requestPermission()
}

/** Título e texto do lembrete diário: quantos alertas e os três mais importantes. */
export function reminderContent(alerts: readonly Alert[]) {
  const n = alerts.length
  return {
    title: `FinDash: ${n} ${n === 1 ? 'alerta' : 'alertas'}`,
    body: alerts.slice(0, 3).map((a) => `• ${a.title}`).join('\n') + (n > 3 ? `\n+ ${n - 3} no app` : ''),
  }
}

/**
 * Mostra o lembrete. No Android o Chrome só aceita notificação pelo service worker; no computador (e em
 * desenvolvimento, sem service worker) vale o construtor direto.
 */
export async function showReminder(alerts: readonly Alert[]): Promise<boolean> {
  if (reminderPermission() !== 'granted' || alerts.length === 0) return false
  const { title, body } = reminderContent(alerts)
  const options: NotificationOptions = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'findash-alertas', data: { url: '/' } }
  try {
    const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
    if (registration) await registration.showNotification(title, options)
    else new Notification(title, options) // oxlint-disable-line no-new -- o objeto não é usado: criar já exibe
    return true
  } catch {
    return false
  }
}
