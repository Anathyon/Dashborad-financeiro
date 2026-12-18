import { BarChart3, CandlestickChart, ShieldCheck, Wallet, type LucideIcon } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Logo } from '@/components/ui/Logo'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { BRAND_SURFACE } from '@/components/ui/brand'
import { GridPattern } from '@/components/ui/GridPattern'
import { A11yButton } from '@/features/a11y/A11yPanel'
import { APP_NAME } from '@/lib/useDocumentTitle'

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Wallet, title: 'Dia a dia sob controle', text: 'Gastos, contas, cartões e orçamentos em um só lugar.' },
  { icon: CandlestickChart, title: 'Mercado na palma da mão', text: 'Cotações, indicadores e proventos de ações e FIIs da B3.' },
  { icon: BarChart3, title: 'Planejamento claro', text: 'Metas, relatórios e calculadoras para decidir melhor.' },
  { icon: ShieldCheck, title: 'Seguro e acessível', text: 'Verificação em duas etapas e ferramentas de acessibilidade.' },
]

/** Curva ilustrativa (não são dados reais): sobe com idas e vindas, como uma carteira de longo prazo. */
const LINE = 'M0 128 C 28 122, 44 108, 68 112 S 108 128, 134 104 S 172 70, 198 80 S 238 100, 264 72 S 306 42, 332 48 S 372 26, 400 14'

/** Moldura das telas de entrada: cartão dividido, com a marca à esquerda (no celular, uma faixa no topo). */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh overflow-hidden bg-slate-50">
      {/* brilho suave ao fundo, só decoração */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -left-40 -top-40 size-[28rem] rounded-full bg-brand-500/15 blur-3xl motion-safe:animate-float" />
        <div className="absolute -bottom-48 -right-32 size-[32rem] rounded-full bg-brand-300/20 blur-3xl motion-safe:animate-float" style={{ animationDelay: '-4s' }} />
      </div>

      <header className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-xl bg-surface/80 p-1 shadow-sm ring-1 ring-slate-200 backdrop-blur">
        <A11yButton withLabel className="px-2.5 py-1.5" />
        <ThemeToggle />
      </header>

      <main className="grid min-h-dvh place-items-center px-4 pb-8 pt-16 md:pb-10">
        <div className="grid w-full max-w-sm overflow-hidden rounded-3xl bg-surface shadow-xl shadow-slate-900/5 ring-1 ring-slate-200 motion-safe:animate-fade-up md:max-w-4xl md:grid-cols-[1.05fr_1fr]">
          <BrandPanel />
          <MobileBrand />
          <div className="flex flex-col justify-center bg-surface px-6 py-8 sm:px-10 md:py-12">{children}</div>
        </div>
      </main>
    </div>
  )
}

const useSvgId = () => `svg${useId().replace(/[^\w-]/g, '')}` // só caracteres seguros dentro de url(#...)

function BrandPanel() {
  return (
    <section aria-label={`Sobre o ${APP_NAME}`} className={`${BRAND_SURFACE} hidden flex-col p-10 md:flex`}>
      <GridPattern />
      <div aria-hidden className="absolute -right-16 top-24 -z-10 size-56 rounded-full bg-emerald-400/20 blur-3xl motion-safe:animate-float" style={{ animationDelay: '-2s' }} />

      <div className="flex items-center gap-2">
        <Logo size={34} />
        <span className="text-xl font-bold tracking-tight">{APP_NAME}</span>
      </div>

      <h2 className="mt-8 text-3xl font-bold leading-tight tracking-tight">
        Suas finanças e seus investimentos <span className="text-emerald-300">em um só lugar</span>
      </h2>
      <p className="mt-3 max-w-sm text-sm text-white/80">
        Organize o dia a dia, planeje o futuro e acompanhe a carteira com dados públicos da bolsa.
      </p>

      <ul className="mt-7 space-y-3.5">
        {FEATURES.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="flex gap-3 motion-safe:animate-fade-up" style={{ animationDelay: `${200 + i * 90}ms` }}>
            <span className="grid size-9 flex-none place-items-center rounded-xl bg-white/10 ring-1 ring-white/15">
              <Icon size={18} className="text-emerald-300" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold">{title}</span>
              <span className="block text-sm text-white/75">{text}</span>
            </span>
          </li>
        ))}
      </ul>

      <TrendArt />
    </section>
  )
}

/** Linha que se desenha ao abrir a tela (parada e completa com "reduzir movimento"). */
function TrendArt() {
  const area = useSvgId()
  return (
    <svg aria-hidden viewBox="0 0 400 160" className="-mx-10 -mb-10 mt-auto block h-auto w-[calc(100%+5rem)] max-w-none pt-6">
      <defs>
        <linearGradient id={area} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#34d399" stopOpacity="0.35" />
          <stop offset="1" stopColor="#34d399" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${LINE} L400 160 L0 160 Z`} fill={`url(#${area})`} className="motion-safe:animate-fade-in" style={{ animationDelay: '900ms', animationDuration: '1.2s' }} />
      <path
        d={LINE}
        pathLength={1}
        fill="none"
        stroke="#34d399"
        strokeWidth="2.5"
        strokeLinecap="round"
        className="[stroke-dasharray:1] motion-safe:animate-draw motion-safe:[stroke-dashoffset:1]"
        style={{ animationDelay: '300ms' }}
      />
    </svg>
  )
}

function MobileBrand() {
  return (
    <div className={`${BRAND_SURFACE} flex items-center gap-3 px-6 py-5 md:hidden`}>
      <GridPattern />
      <Logo size={30} />
      <div>
        <p className="text-lg font-bold leading-tight">{APP_NAME}</p>
        <p className="text-xs text-white/80">Finanças e investimentos em um só lugar</p>
      </div>
    </div>
  )
}
