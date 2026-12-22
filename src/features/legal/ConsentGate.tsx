import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/primitives'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCollection } from '@/lib/useCollection'
import { acceptedThisSession, hasCurrentConsent, noteConsentSeen, recordConsent, rerecordConsent, type Consent } from './consent'
import { legalVersionLabel } from './legal'

/**
 * Pede o aceite da versão vigente dos termos a quem ainda não aceitou: contas anteriores a eles, quem entrou
 * pelo Google sem passar pelo cadastro e todos quando a versão muda. O app aparece por trás normalmente e o
 * aviso só surge depois de confirmar no banco que falta o aceite (sem piscar para quem já aceitou). Se a
 * leitura falhar (ex.: regras antigas publicadas), o app segue sem bloquear.
 */
export function ConsentGate() {
  const { user } = useAuth()
  // metadata: para saber quando a resposta veio do servidor (e não só do cache local)
  const consents = useCollection<Consent>('consents', undefined, { metadata: true })
  const [accepted, setAccepted] = useState(false)
  const uid = user?.uid
  const acceptedHere = uid !== undefined && acceptedThisSession(uid)
  const hasCurrent = hasCurrentConsent(consents.items)
  const confirmedMissing = !consents.loading && !consents.error && !consents.fromCache && !hasCurrent

  // Aceitou nesta aba, mas a gravação se perdeu (ex.: recarregou logo após o cadastro): grava de novo.
  // Se o aceite já apareceu e depois sumiu (ex.: exclusão da conta), não é recriado.
  useEffect(() => {
    if (uid === undefined) return
    if (hasCurrent) noteConsentSeen(uid)
    else if (acceptedHere && confirmedMissing) rerecordConsent(uid)
  }, [uid, hasCurrent, acceptedHere, confirmedMissing])

  if (!user || accepted || consents.loading || consents.error || acceptedHere || hasCurrent) return null
  return <ConsentDialog uid={user.uid} onAccepted={() => setAccepted(true)} />
}

function ConsentDialog({ uid, onAccepted }: { uid: string; onAccepted: () => void }) {
  const { logout } = useAuth()
  const ref = useRef<HTMLDialogElement>(null)
  const [checked, setChecked] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const accept = () => {
    // A gravação local é imediata e a do servidor pode chegar depois (sem rede, quando ela voltar). Se falhar,
    // o aceite simplesmente será pedido de novo no próximo acesso.
    recordConsent(uid).catch(() => undefined)
    onAccepted()
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="aceite-titulo"
      onCancel={(e) => e.preventDefault()} // Esc não fecha: é preciso aceitar ou sair
      // O Chrome deixa um segundo Esc fechar mesmo assim (proteção contra janelas que prendem a pessoa): reabre.
      onClose={(e) => { if (e.currentTarget.isConnected) e.currentTarget.showModal() }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-slate-900 shadow-xl ring-1 ring-slate-200 backdrop:bg-slate-950/60"
    >
      <h2 id="aceite-titulo" className="text-lg font-semibold">Termos de uso e privacidade</h2>
      <p className="mt-3 text-sm text-slate-600">
        Para continuar usando o Prumo, leia e aceite a versão de {legalVersionLabel()} dos{' '}
        <Link to="/termos" target="_blank" rel="noopener" className="text-brand-700 underline">Termos de uso</Link> e da{' '}
        <Link to="/privacidade" target="_blank" rel="noopener" className="text-brand-700 underline">Política de privacidade</Link>
        {' '}(abrem em outra aba).
      </p>
      <label className="mt-4 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 accent-brand-600" />
        <span>Li e aceito os Termos de uso e a Política de privacidade</span>
      </label>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => void logout()}>Sair</Button>
        <Button type="button" disabled={!checked} onClick={accept}>Aceitar e continuar</Button>
      </div>
    </dialog>
  )
}
