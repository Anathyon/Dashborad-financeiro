import { Accessibility, ExternalLink, Pause, Play, Square, Volume2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Switch } from '@/components/ui/Switch'
import { useBackdropClose } from '@/components/ui/useBackdropClose'
import { resetPrefs, setPref, TEXT_SIZES, useA11yPrefs, isDefault, type TextSize } from '@/lib/a11y'
import { cn } from '@/lib/cn'
import { THEME_LABELS, useTheme, type ThemePreference } from '@/lib/theme'
import { isApple, SHORTCUTS } from '@/features/quick/events'
import { OPEN_A11Y_EVENT, openA11yPanel } from './panel'
import { pauseSpeech, readCurrentPage, resumeSpeech, speechSupported, stopSpeech, useSpeechState } from './speech'

const SIZE_LABELS: Record<TextSize, string> = { 100: 'Padrão', 115: 'Grande', 130: 'Maior', 150: 'Máximo' }
const SIZE_SAMPLE: Record<TextSize, string> = { 100: 'text-sm', 115: 'text-base', 130: 'text-lg', 150: 'text-xl' }

const segment = (active: boolean) => cn(
  'flex-1 rounded-lg px-2 py-2 font-medium ring-1 transition-colors',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
  active ? 'bg-primary text-white ring-primary' : 'bg-surface text-slate-700 ring-slate-300 hover:bg-slate-50',
)

/** Controles de leitura em voz alta (usados no painel e na barra flutuante). */
export function SpeechControls({ compact }: { compact?: boolean }) {
  const state = useSpeechState()
  if (!speechSupported()) return <p className="text-xs text-slate-500">Este navegador não oferece leitura em voz alta.</p>
  return (
    <div className="flex flex-wrap gap-2">
      {state === 'idle' ? (
        <button type="button" onClick={readCurrentPage} className={cn(segment(false), 'inline-flex flex-none items-center gap-2 text-sm')}>
          <Volume2 size={16} aria-hidden /> {compact ? 'Ler' : 'Ler a página (ou o texto selecionado)'}
        </button>
      ) : (
        <>
          {state === 'speaking'
            ? <button type="button" onClick={pauseSpeech} className={cn(segment(false), 'inline-flex flex-none items-center gap-2 text-sm')}><Pause size={16} aria-hidden /> Pausar</button>
            : <button type="button" onClick={resumeSpeech} className={cn(segment(false), 'inline-flex flex-none items-center gap-2 text-sm')}><Play size={16} aria-hidden /> Continuar</button>}
          <button type="button" onClick={stopSpeech} className={cn(segment(false), 'inline-flex flex-none items-center gap-2 text-sm')}><Square size={14} aria-hidden /> Parar</button>
        </>
      )}
    </div>
  )
}

/** Todas as opções de acessibilidade (no painel e em Configurações). Cada mudança vale na hora e fica salva no aparelho. */
export function A11yControls({ showTheme = true }: { showTheme?: boolean }) {
  const prefs = useA11yPrefs()
  const { preference, setPreference } = useTheme()
  const sizeLabel = useId()
  const themeLabel = useId()
  const apple = isApple()

  return (
    <div className="space-y-6">
      <section aria-labelledby={sizeLabel}>
        <h3 id={sizeLabel} className="mb-2 text-sm font-semibold">Tamanho do texto</h3>
        <div role="group" aria-labelledby={sizeLabel} className="flex gap-2">
          {TEXT_SIZES.map((size) => (
            <button key={size} type="button" aria-pressed={prefs.textSize === size} onClick={() => setPref('textSize', size)} className={segment(prefs.textSize === size)}>
              <span aria-hidden className={cn('block font-semibold leading-none', SIZE_SAMPLE[size])}>A</span>
              <span className="mt-1 block text-[11px]">{SIZE_LABELS[size]}</span>
            </button>
          ))}
        </div>
      </section>

      {showTheme && <section aria-labelledby={themeLabel}>
        <h3 id={themeLabel} className="mb-2 text-sm font-semibold">Tema</h3>
        <div role="group" aria-labelledby={themeLabel} className="flex gap-2">
          {(Object.keys(THEME_LABELS) as ThemePreference[]).map((t) => (
            <button key={t} type="button" aria-pressed={preference === t} onClick={() => setPreference(t)} className={cn(segment(preference === t), 'text-sm')}>{THEME_LABELS[t]}</button>
          ))}
        </div>
      </section>}

      <section className="space-y-4">
        <h3 className="text-sm font-semibold">Ver e ler melhor</h3>
        <Switch label="Alto contraste" description="Textos e bordas mais fortes, sem tons apagados." checked={prefs.contrast} onChange={(v) => setPref('contrast', v)} />
        <Switch label="Destacar links" description="Todo link fica sublinhado." checked={prefs.underlineLinks} onChange={(v) => setPref('underlineLinks', v)} />
        <Switch label="Espaçar o texto" description="Mais espaço entre linhas, letras e palavras." checked={prefs.textSpacing} onChange={(v) => setPref('textSpacing', v)} />
        <Switch label="Fonte mais legível" description="Letras mais abertas, fáceis de distinguir (útil para dislexia)." checked={prefs.legibleFont} onChange={(v) => setPref('legibleFont', v)} />
        <Switch label="Guia de leitura" description="Uma faixa acompanha o ponteiro para não perder a linha." checked={prefs.readingGuide} onChange={(v) => setPref('readingGuide', v)} />
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-semibold">Movimento e navegação</h3>
        <Switch label="Reduzir animações" description="Desliga transições e animações (também segue o sistema)." checked={prefs.reduceMotion} onChange={(v) => setPref('reduceMotion', v)} />
        <Switch label="Cursor grande" description="Ponteiro do mouse maior e com contorno." checked={prefs.bigCursor} onChange={(v) => setPref('bigCursor', v)} />
        <Switch label="Foco reforçado" description="Contorno grosso no que está selecionado pelo teclado (Tab)." checked={prefs.strongFocus} onChange={(v) => setPref('strongFocus', v)} />
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Leitura em voz alta</h3>
        <p className="text-xs text-slate-500">Usa a voz do seu aparelho; nada é enviado para fora. Selecione um trecho para ouvir só ele.</p>
        <SpeechControls />
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Atalhos do teclado</h3>
        <dl className="space-y-1.5 text-sm">
          {SHORTCUTS.map((s) => (
            <div key={s.label} className="flex items-center justify-between gap-3">
              <dt className="text-slate-700">{s.label}</dt>
              <dd className="flex flex-none gap-1">
                {(apple ? s.apple : s.keys).map((k) => <kbd key={k} className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-sans text-xs text-slate-700">{k}</kbd>)}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-slate-500">A busca e o novo lançamento funcionam depois de entrar na conta. Tab e Shift + Tab passam pelos controles; Esc fecha janelas.</p>
      </section>

      <section className="space-y-1">
        <h3 className="text-sm font-semibold">Libras</h3>
        <p className="text-xs text-slate-500">
          Para traduzir os textos para Libras, use o VLibras, ferramenta gratuita do Governo Federal que funciona em qualquer site pela extensão do navegador.
        </p>
        <a href="https://www.gov.br/governodigital/pt-br/vlibras" target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 underline-offset-2 hover:underline">
          Conhecer o VLibras <ExternalLink size={14} aria-hidden /><span className="sr-only">(abre em nova aba)</span>
        </a>
      </section>

      <button type="button" onClick={resetPrefs} disabled={isDefault(prefs)} className="w-full rounded-lg px-4 py-2 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50">
        Restaurar o padrão
      </button>
    </div>
  )
}

/** Botão que abre o painel de acessibilidade (menu lateral, barra do celular e tela de login). */
export function A11yButton({ className, withLabel }: { className?: string; withLabel?: boolean }) {
  return (
    <button
      type="button"
      onClick={openA11yPanel}
      aria-label={withLabel ? undefined : 'Acessibilidade'}
      aria-haspopup="dialog"
      title="Acessibilidade (Alt + Shift + A)"
      className={cn('inline-flex items-center gap-2 rounded-lg p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-600', className)}
    >
      <Accessibility size={18} aria-hidden />
      {withLabel && <span className="text-sm font-medium">Acessibilidade</span>}
    </button>
  )
}

/** Faixa horizontal que acompanha o ponteiro (guia de leitura). Decorativa para leitores de tela. */
function ReadingGuide() {
  const band = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const move = (e: PointerEvent) => { if (band.current) band.current.style.transform = `translateY(${Math.max(0, e.clientY - 22)}px)` }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [])
  return <div ref={band} aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-11 border-y-2 border-amber-500 bg-amber-300/15 print:hidden" />
}

/** Barra flutuante enquanto a leitura em voz alta acontece (dá para parar sem abrir o painel). */
function SpeechBar() {
  const state = useSpeechState()
  if (state === 'idle') return null
  return (
    <div role="region" aria-label="Leitura em voz alta" className="fixed bottom-24 left-1/2 z-[60] md:bottom-4 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-surface px-4 py-2 shadow-lg ring-1 ring-slate-300 print:hidden">
      <span className="flex items-center gap-2 text-sm font-medium"><Volume2 size={16} aria-hidden /> {state === 'paused' ? 'Leitura pausada' : 'Lendo em voz alta'}</span>
      <SpeechControls compact />
    </div>
  )
}

/**
 * O painel (um só para o app inteiro), o guia de leitura, a barra de leitura e o atalho Alt + Shift + A.
 * Fica fora das rotas: funciona também na tela de login e nos documentos públicos.
 */
export function A11yLayer() {
  const dialog = useRef<HTMLDialogElement>(null)
  const backdropClose = useBackdropClose()
  const [open, setOpen] = useState(false)
  const prefs = useA11yPrefs()

  useEffect(() => {
    const show = () => { if (!dialog.current?.open) dialog.current?.showModal() }
    const onKey = (e: KeyboardEvent) => {
      if (!(e.altKey && e.shiftKey && e.code === 'KeyA')) return
      e.preventDefault()
      if (dialog.current?.open) dialog.current.close()
      else show()
    }
    window.addEventListener(OPEN_A11Y_EVENT, show)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener(OPEN_A11Y_EVENT, show)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <>
      {prefs.readingGuide && <ReadingGuide />}
      <SpeechBar />
      <dialog
        ref={dialog}
        aria-label="Acessibilidade" // nome fixo: o título só existe com o painel aberto
        onToggle={(e) => setOpen(e.currentTarget.open)}
        {...backdropClose} // clique no fundo escurecido (não um arrasto que termina nele)
        className="m-0 ml-auto h-dvh max-h-none w-[26rem] max-w-[92vw] bg-surface p-0 text-slate-900 backdrop:bg-slate-950/50"
      >
        {open && (
          <div className="flex h-full flex-col">
            <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Accessibility size={20} aria-hidden /> Acessibilidade</h2>
              <button type="button" aria-label="Fechar" onClick={() => dialog.current?.close()} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
                <X size={20} aria-hidden />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto px-5 py-5"><A11yControls /></div>
            <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">As escolhas ficam salvas neste aparelho. Atalho: Alt + Shift + A.</p>
          </div>
        )}
      </dialog>
    </>
  )
}
