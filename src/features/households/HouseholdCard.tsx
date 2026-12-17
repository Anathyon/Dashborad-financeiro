import { Copy, Home, LogOut, Trash2, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import { Button, Card, Field, inputClass } from '@/components/ui/primitives'
import { useAuth } from '@/features/auth/AuthProvider'
import { useWorkspace } from '@/features/workspace/WorkspaceProvider'
import {
  createHousehold, createInvite, deleteHousehold, inviteLink, leaveHousehold, removeMember, renameHousehold, revokeInvite,
  subscribeHousehold, subscribeInvites, subscribeMembers, type Invite, type Member, type Membership,
} from './households'
import { cleanHouseholdName, MAX_HOUSEHOLD_NAME } from './plan'

const OFFLINE = 'Sem conexão: esta ação precisa de internet.'
const failMessage = (fallback: string) => (navigator.onLine ? fallback : OFFLINE)
const ROLE_LABEL = { owner: 'Dono(a)', member: 'Membro' } as const

/** Casa compartilhada: criar, convidar, ver membros, sair ou excluir. */
export function HouseholdCard() {
  const { current } = useWorkspace()
  const anchor = useRef<HTMLDivElement>(null)
  const { hash } = useLocation()
  // o link "Membros" da faixa da casa aponta para cá
  useEffect(() => { if (hash === '#casa') anchor.current?.scrollIntoView({ block: 'start' }) }, [hash])
  return (
    <div id="casa" ref={anchor} className="scroll-mt-4">
      {current ? <CurrentHousehold key={current.id} membership={current} /> : <PersonalHouseholds />}
    </div>
  )
}

function PersonalHouseholds() {
  const { user, displayName } = useAuth()
  const { households, switchTo } = useWorkspace()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!user) return null

  const create = () => {
    const clean = cleanHouseholdName(name)
    if (!clean) return setError('Dê um nome para a casa.')
    if (!navigator.onLine) return setError(OFFLINE)
    setBusy(true)
    setError(null)
    return createHousehold(user.uid, clean, displayName)
      .then((hid) => switchTo(hid))
      .catch(() => { setError(failMessage('Não foi possível criar a casa. Tente de novo.')); setBusy(false) })
  }

  return (
    <Card title="Casa compartilhada">
      <div className="space-y-4 text-sm text-slate-600">
        <p>
          Divida lançamentos, contas, orçamentos, metas, recorrências e categorias com quem mora com você. Cada pessoa entra com a
          própria conta e tudo o que um registra os outros veem e podem editar. Investimentos e proventos continuam só seus.
        </p>
        {households.length > 0 && (
          <ul aria-label="Suas casas" className="divide-y divide-slate-200 rounded-lg ring-1 ring-slate-200">
            {households.map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-3 py-2">
                <Home size={16} aria-hidden className="text-slate-400" />
                <span className="flex-1 font-medium text-slate-900">{h.name}</span>
                <span className="text-xs text-slate-500">{ROLE_LABEL[h.role]}</span>
                <Button type="button" variant="ghost" onClick={() => switchTo(h.id)} aria-label={`Abrir a casa ${h.name}`}>Abrir</Button>
              </li>
            ))}
          </ul>
        )}
        <form className="flex flex-wrap items-end gap-2" noValidate onSubmit={(e) => { e.preventDefault(); void create() }}>
          <div className="min-w-48 flex-1">
            <Field label="Nome da nova casa">
              <input className={inputClass} value={name} maxLength={MAX_HOUSEHOLD_NAME} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Casa da família" disabled={busy} />
            </Field>
          </div>
          <Button type="submit" disabled={busy}>{busy ? 'Criando…' : 'Criar casa'}</Button>
        </form>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <p className="text-xs text-slate-500">Para entrar na casa de outra pessoa, peça a ela um link de convite.</p>
      </div>
    </Card>
  )
}

function CurrentHousehold({ membership }: { membership: Membership }) {
  const { user } = useAuth()
  const { switchTo } = useWorkspace()
  const hid = membership.id
  const [household, setHousehold] = useState<{ name: string; ownerId: string } | null>(null)
  const [members, setMembers] = useState<Member[] | null>(null)
  const [invites, setInvites] = useState<Invite[]>([])
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const deleteDialog = useRef<HTMLDialogElement>(null)
  const uid = user?.uid ?? ''
  const isOwner = household ? household.ownerId === uid : membership.role === 'owner'
  const name = household?.name || membership.name

  useEffect(() => subscribeHousehold(hid, setHousehold, () => undefined), [hid])
  useEffect(() => subscribeMembers(hid, setMembers, () => setMembers([])), [hid])
  useEffect(() => (isOwner ? subscribeInvites(hid, setInvites, () => setInvites([])) : undefined), [hid, isOwner])

  if (!user) return null
  const report = (action: Promise<unknown>, done: string, fallback: string) => {
    setStatus(null)
    setError(null)
    action.then(() => setStatus(done), () => setError(failMessage(fallback)))
  }

  return (
    <Card title={`Casa “${name}”`}>
      <div className="space-y-5 text-sm text-slate-600">
        <p>Lançamentos, contas, orçamentos, metas, recorrências e categorias desta casa são vistos e editados por todos os membros.</p>

        {isOwner && <RenameForm key={name} name={name} onRename={(next) => report(renameHousehold(uid, hid, next), 'Nome da casa atualizado.', 'Não foi possível renomear.')} />}

        <section aria-labelledby="membros-titulo" className="space-y-2">
          <h3 id="membros-titulo" className="font-medium text-slate-900">Membros</h3>
          {members === null ? <p>Carregando membros…</p> : (
            <ul aria-label="Membros da casa" className="divide-y divide-slate-200 rounded-lg ring-1 ring-slate-200">
              {members.map((m) => (
                <MemberRow
                  key={m.uid}
                  member={m}
                  isMe={m.uid === uid}
                  canRemove={isOwner && m.uid !== uid}
                  onRemove={() => report(removeMember(hid, m.uid), `${m.name} foi removido(a) da casa.`, 'Não foi possível remover.')}
                />
              ))}
            </ul>
          )}
        </section>

        {isOwner && (
          <section aria-labelledby="convites-titulo" className="space-y-2">
            <h3 id="convites-titulo" className="font-medium text-slate-900">Convites</h3>
            <p>Cada link vale por 7 dias e serve para uma pessoa só. Envie apenas para quem você quer na casa.</p>
            <Button
              type="button"
              variant="ghost"
              className="inline-flex items-center gap-2"
              onClick={() => report(createInvite(uid, hid, name), 'Convite criado. Copie o link e envie para a pessoa.', 'Não foi possível criar o convite.')}
            >
              <UserPlus size={16} aria-hidden /> Gerar link de convite
            </Button>
            {invites.length > 0 && (
              <ul aria-label="Convites pendentes" className="space-y-2">
                {invites.map((invite) => (
                  <InviteRow key={invite.code} hid={hid} invite={invite} onRevoke={() => report(revokeInvite(hid, invite.code), 'Convite revogado.', 'Não foi possível revogar.')} />
                ))}
              </ul>
            )}
          </section>
        )}

        {status && <p role="status" className="text-brand-700">{status}</p>}
        {error && <p role="alert" className="text-red-700">{error}</p>}

        <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
          <Button type="button" variant="ghost" onClick={() => switchTo(null)}>Ir para a área pessoal</Button>
          {isOwner ? (
            <Button type="button" variant="danger" className="inline-flex items-center gap-2" onClick={() => deleteDialog.current?.showModal()}>
              <Trash2 size={16} aria-hidden /> Excluir casa
            </Button>
          ) : (
            <LeaveButton onLeave={() => leaveHousehold(uid, hid).then(() => switchTo(null), () => setError(failMessage('Não foi possível sair da casa.')))} />
          )}
        </div>
        {isOwner && <p className="text-xs text-slate-500">Como dono(a), você só sai da casa excluindo-a.</p>}
      </div>
      {isOwner && <DeleteHouseholdDialog ref={deleteDialog} name={name} onDelete={(onProgress) => deleteHousehold(uid, hid, onProgress).then(() => switchTo(null))} />}
    </Card>
  )
}

function RenameForm({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [value, setValue] = useState(name)
  const clean = cleanHouseholdName(value)
  return (
    <form className="flex flex-wrap items-end gap-2" noValidate onSubmit={(e) => { e.preventDefault(); if (clean && clean !== name) onRename(clean) }}>
      <div className="min-w-48 flex-1">
        <Field label="Nome da casa">
          <input className={inputClass} value={value} maxLength={MAX_HOUSEHOLD_NAME} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>
      <Button type="submit" variant="ghost" disabled={!clean || clean === name}>Renomear</Button>
    </form>
  )
}

function MemberRow({ member, isMe, canRemove, onRemove }: { member: Member; isMe: boolean; canRemove: boolean; onRemove: () => void }) {
  const [confirming, setConfirming] = useState(false)
  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-2">
      <span className="flex-1 font-medium text-slate-900">{member.name}{isMe && <span className="font-normal text-slate-500"> (você)</span>}</span>
      <span className="text-xs text-slate-500">{ROLE_LABEL[member.role]}</span>
      {canRemove && (confirming ? (
        <span className="flex gap-1">
          <Button type="button" variant="danger" onClick={onRemove}>Confirmar remoção</Button>
          <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button>
        </span>
      ) : (
        <Button type="button" variant="danger" onClick={() => setConfirming(true)} aria-label={`Remover ${member.name}`}>Remover</Button>
      ))}
    </li>
  )
}

function InviteRow({ hid, invite, onRevoke }: { hid: string; invite: Invite; onRevoke: () => void }) {
  const [copied, setCopied] = useState(false)
  const link = inviteLink(hid, invite.code)
  const copy = () => { navigator.clipboard?.writeText(link).then(() => setCopied(true), () => setCopied(false)) }
  return (
    <li className="space-y-2 rounded-lg bg-slate-50 p-3">
      <input
        readOnly
        value={link}
        aria-label={`Link do convite válido até ${invite.expiresAt.toLocaleDateString('pt-BR')}`}
        onFocus={(e) => e.currentTarget.select()}
        className={`${inputClass} font-mono text-xs`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 text-xs text-slate-500">Válido até {invite.expiresAt.toLocaleDateString('pt-BR')}</span>
        <Button type="button" variant="ghost" className="inline-flex items-center gap-1" onClick={copy}><Copy size={14} aria-hidden /> {copied ? 'Link copiado' : 'Copiar link'}</Button>
        <Button type="button" variant="danger" onClick={onRevoke}>Revogar</Button>
      </div>
    </li>
  )
}

function LeaveButton({ onLeave }: { onLeave: () => void }) {
  const [confirming, setConfirming] = useState(false)
  if (!confirming) {
    return <Button type="button" variant="danger" className="inline-flex items-center gap-2" onClick={() => setConfirming(true)}><LogOut size={16} aria-hidden /> Sair da casa</Button>
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span>Sair da casa? Você deixa de ver os dados dela.</span>
      <Button type="button" variant="danger" onClick={onLeave}>Sair</Button>
      <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button>
    </span>
  )
}

function DeleteHouseholdDialog({ ref, name, onDelete }: {
  ref: RefObject<HTMLDialogElement | null>
  name: string
  onDelete: (onProgress: (deleted: number) => void) => Promise<void>
}) {
  const [typed, setTyped] = useState('')
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = progress !== null
  const close = () => { ref.current?.close(); setTyped(''); setError(null) }
  const confirm = () => {
    if (!navigator.onLine) return setError(OFFLINE)
    setError(null)
    setProgress('Excluindo…')
    return onDelete((n) => setProgress(`Apagando dados… ${n} registro(s)`))
      .catch(() => { setError(failMessage('Não foi possível concluir. Tente de novo; o que já foi apagado não volta.')); setProgress(null) })
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="excluir-casa-titulo"
      onCancel={(e) => { if (busy) e.preventDefault() }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl bg-surface p-6 text-slate-900 shadow-xl ring-1 ring-slate-200 backdrop:bg-slate-950/60"
    >
      <h2 id="excluir-casa-titulo" className="text-lg font-semibold">Excluir a casa</h2>
      <p className="mt-2 text-sm text-slate-600">
        Todos os lançamentos, contas, orçamentos, metas, recorrências e categorias da casa “{name}” serão apagados para todos os membros.
        Esta ação não pode ser desfeita.
      </p>
      <form className="mt-4 space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); void confirm() }}>
        <Field label="Digite o nome da casa para confirmar">
          <input className={inputClass} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" disabled={busy} />
        </Field>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {progress && <p role="status" className="text-sm text-slate-600">{progress}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>Cancelar</Button>
          <Button type="submit" disabled={busy || typed.trim() !== name.trim()} className="bg-negative text-white hover:bg-negative">Excluir casa definitivamente</Button>
        </div>
      </form>
    </dialog>
  )
}
