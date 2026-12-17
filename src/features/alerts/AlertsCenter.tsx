import { AlertOctagon, AlertTriangle, Bell, BellRing, Info, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/cn'
import { ALERT_KIND_LABELS, type Alert, type AlertLevel } from './alerts'
import { useAlerts } from './AlertsProvider'

export const ALERTS_PANEL_ID = 'central-de-alertas'

const LEVEL_STYLE: Record<AlertLevel, { icon: typeof Info; className: string; label: string }> = {
  critical: { icon: AlertOctagon, className: 'text-red-600', label: 'Urgente' },
  warning: { icon: AlertTriangle, className: 'text-amber-700', label: 'Atenção' },
  info: { icon: Info, className: 'text-slate-500', label: 'Lembrete' },
}

/** Sino com a contagem. Abre o painel (Popover API: fecha com Esc ou clique fora, e fica acima de tudo). */
export function AlertsButton() {
  const { alerts, ready } = useAlerts()
  const urgent = alerts.some((a) => a.level !== 'info')
  const count = alerts.length
  return (
    <button
      type="button"
      popoverTarget={ALERTS_PANEL_ID}
      aria-label={!ready ? 'Alertas' : count === 0 ? 'Alertas: nenhum' : `Alertas: ${count}`}
      className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
    >
      {urgent ? <BellRing size={20} aria-hidden /> : <Bell size={20} aria-hidden />}
      {ready && count > 0 && (
        <span aria-hidden className={cn('absolute -right-0.5 -top-0.5 min-w-5 rounded-full px-1 text-center text-[11px] font-semibold leading-5 text-white', urgent ? 'bg-negative' : 'bg-primary')}>
          {count > 9 ? '9+' : count}
        </span>
      )}
    </button>
  )
}

function AlertItem({ alert, onOpen, onDismiss }: { alert: Alert; onOpen: () => void; onDismiss: () => void }) {
  const style = LEVEL_STYLE[alert.level]
  const Icon = style.icon
  return (
    <li className="flex gap-3 py-3">
      <Icon size={18} className={cn('mt-0.5 shrink-0', style.className)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-500"><span className={cn('font-medium', style.className)}>{style.label}</span> · {ALERT_KIND_LABELS[alert.kind]}</p>
        <Link to={alert.to} onClick={onOpen} className="font-medium hover:underline">{alert.title}</Link>
        <p className="text-sm text-slate-600">{alert.detail}</p>
      </div>
      <button type="button" onClick={onDismiss} aria-label={`Dispensar: ${alert.title}`} title="Dispensar" className="h-fit rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
        <X size={16} aria-hidden />
      </button>
    </li>
  )
}

function RemindersControl() {
  const { reminders } = useAlerts()
  if (reminders.permission === 'unsupported') return null
  return (
    <div className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
      {reminders.permission === 'denied' ? (
        <p>Os lembretes estão bloqueados nas permissões do navegador para este site.</p>
      ) : reminders.enabled ? (
        <p className="flex flex-wrap items-center justify-between gap-2">
          <span>Lembretes do navegador ativos.</span>
          <button type="button" onClick={reminders.disable} className="font-medium text-brand-700 hover:underline">Desativar</button>
        </p>
      ) : (
        <button type="button" onClick={() => void reminders.enable()} className="font-medium text-brand-700 hover:underline">Ativar lembretes do navegador</button>
      )}
      <p className="mt-1 text-xs text-slate-500">No máximo um por dia, com o FinDash aberto ou ao abrir: o app não envia nada com ele fechado.</p>
    </div>
  )
}

export function AlertsPanel() {
  const { alerts, ready, dismiss, dismissedCount, restoreDismissed } = useAlerts()
  const close = () => document.getElementById(ALERTS_PANEL_ID)?.hidePopover()
  return (
    <div
      id={ALERTS_PANEL_ID}
      popover="auto"
      role="dialog"
      aria-labelledby={`${ALERTS_PANEL_ID}-titulo`}
      className="fixed inset-x-2 bottom-auto top-16 m-0 max-h-[80dvh] w-auto overflow-y-auto rounded-xl border-0 bg-surface p-0 text-slate-900 shadow-xl ring-1 ring-slate-200 backdrop:bg-transparent md:left-64 md:right-auto md:top-4 md:w-[26rem] print:hidden"
    >
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 id={`${ALERTS_PANEL_ID}-titulo`} className="font-semibold">Alertas</h2>
        <button type="button" popoverTarget={ALERTS_PANEL_ID} popoverTargetAction="hide" aria-label="Fechar alertas" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
          <X size={18} aria-hidden />
        </button>
      </header>
      <div className="px-4">
        {!ready ? (
          <p className="py-4 text-sm text-slate-500">Carregando…</p>
        ) : alerts.length === 0 ? (
          <p className="py-4 text-sm text-slate-500">Nada pedindo atenção agora. Aqui aparecem orçamentos perto do limite, faturas e contas a vencer, renda fixa vencendo e DARF a pagar.</p>
        ) : (
          <ul className="divide-y divide-slate-100" aria-label="Alertas ativos">
            {alerts.map((a) => <AlertItem key={a.id} alert={a} onOpen={close} onDismiss={() => dismiss(a.id)} />)}
          </ul>
        )}
        {dismissedCount > 0 && (
          <p className="pb-3 text-xs text-slate-500">
            {dismissedCount} {dismissedCount === 1 ? 'alerta dispensado' : 'alertas dispensados'}.{' '}
            <button type="button" onClick={restoreDismissed} className="font-medium text-brand-700 hover:underline">Mostrar de novo</button>
          </p>
        )}
      </div>
      <RemindersControl />
    </div>
  )
}
