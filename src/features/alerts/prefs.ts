/**
 * Preferências da central de alertas, por usuário e por aparelho (localStorage): o que foi dispensado,
 * se os lembretes do navegador estão ligados e o dia do último lembrete (no máximo um por dia).
 */
const key = (uid: string, name: string) => `findash:alerts:${name}:${uid}`

function read(k: string): string | null {
  try { return localStorage.getItem(k) } catch { return null }
}
function write(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch { /* sem armazenamento: vale só nesta sessão */ }
}

export function readDismissed(uid: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(read(key(uid, 'dismissed')) ?? '[]')
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [])
  } catch {
    return new Set()
  }
}

export const writeDismissed = (uid: string, ids: Iterable<string>) => write(key(uid, 'dismissed'), JSON.stringify([...ids]))

export const remindersEnabled = (uid: string) => read(key(uid, 'reminders')) === 'on'
export const setRemindersEnabled = (uid: string, on: boolean) => write(key(uid, 'reminders'), on ? 'on' : null)

export const lastReminder = (uid: string) => read(key(uid, 'reminded'))
export const setLastReminder = (uid: string, day: string) => write(key(uid, 'reminded'), day)
