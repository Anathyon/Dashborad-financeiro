import { Home } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Card, PageHeader } from '@/components/ui/primitives'
import { useAuth } from '@/features/auth/AuthProvider'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { joinHousehold, readInvite, type Invite } from './households'

/** ids do Firestore: letras, números, "_" e "-" (qualquer outra coisa no link é erro de cópia) */
const ID_RE = /^[\w-]{1,128}$/

/** Convite para uma casa compartilhada: /convite?casa={id}&codigo={código}. */
export function InvitePage() {
  useDocumentTitle('Convite')
  const [params] = useSearchParams()
  const hid = params.get('casa') ?? ''
  const code = params.get('codigo') ?? ''
  const wellFormed = ID_RE.test(hid) && ID_RE.test(code)
  const { user, displayName } = useAuth()
  const { households, switchTo } = useWorkspace()
  const navigate = useNavigate()
  /** invite undefined com failed: não deu para conferir (sem conexão); attempt refaz a consulta */
  const [lookup, setLookup] = useState<{ key: string; invite: Invite | null | undefined; failed?: boolean } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = `${hid}/${code}#${attempt}` // nova tentativa = nova consulta
  const alreadyMember = households.find((h) => h.id === hid)

  useEffect(() => {
    if (!wellFormed || alreadyMember) return undefined
    let active = true
    readInvite(hid, code).then(
      (invite) => { if (active) setLookup({ key, invite }) },
      () => { if (active) setLookup({ key, invite: undefined, failed: true }) },
    )
    return () => { active = false }
  }, [hid, code, key, wellFormed, alreadyMember])

  const open = (id: string) => { switchTo(id); navigate('/', { replace: true }) }

  const accept = (invite: Invite) => {
    if (!user) return
    if (!navigator.onLine) return setError('Sem conexão: entrar na casa precisa de internet.')
    setJoining(true)
    setError(null)
    joinHousehold(user.uid, hid, invite, displayName)
      .then(() => open(hid))
      .catch(() => {
        setError(navigator.onLine ? 'Não foi possível entrar. O convite pode ter sido usado, revogado ou ter vencido: peça um novo.' : 'Sem conexão: entrar na casa precisa de internet.')
        setJoining(false)
      })
  }

  const invite = lookup?.key === key ? lookup.invite : undefined
  const failed = lookup?.key === key && lookup.failed === true
  let body
  if (alreadyMember) {
    body = (
      <>
        <p>Você já faz parte da casa “{alreadyMember.name}”.</p>
        <Button type="button" onClick={() => open(alreadyMember.id)}>Abrir a casa</Button>
      </>
    )
  } else if (!wellFormed || invite === null) {
    body = (
      <>
        <p>Este convite não vale mais: ele pode ter sido usado, revogado ou ter vencido (cada convite vale por 7 dias e para uma pessoa só).</p>
        <p>Peça um novo link a quem convidou você.</p>
        <Link to="/" className="inline-block text-brand-700 underline">Ir para a visão geral</Link>
      </>
    )
  } else if (failed) {
    body = (
      <>
        <p role="alert">Não foi possível conferir o convite agora. Verifique sua conexão: o link continua valendo até vencer.</p>
        <Button type="button" onClick={() => setAttempt((n) => n + 1)}>Tentar de novo</Button>
      </>
    )
  } else if (invite === undefined) {
    body = <p role="status">Conferindo o convite…</p>
  } else {
    body = (
      <>
        <p className="flex items-center gap-2 text-base text-slate-900"><Home size={18} aria-hidden className="text-brand-700" /> Você foi convidado(a) para a casa <strong>“{invite.householdName}”</strong>.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Os membros da casa veem e editam os lançamentos, contas, orçamentos, metas, recorrências e categorias dela.</li>
          <li>Seus investimentos e os dados da sua área pessoal continuam só seus.</li>
          <li>Os outros membros veem o seu nome ({displayName?.trim() || 'Membro'}), mas não o seu e-mail.</li>
          <li>Você pode sair da casa quando quiser, em Configurações.</li>
        </ul>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => accept(invite)} disabled={joining}>{joining ? 'Entrando…' : 'Entrar na casa'}</Button>
          <Button type="button" variant="ghost" onClick={() => navigate('/', { replace: true })} disabled={joining}>Agora não</Button>
        </div>
      </>
    )
  }

  return (
    <section className="space-y-6">
      <PageHeader title="Convite para casa compartilhada" />
      <Card className="max-w-xl">
        <div className="space-y-4 text-sm text-slate-600">{body}</div>
      </Card>
    </section>
  )
}
