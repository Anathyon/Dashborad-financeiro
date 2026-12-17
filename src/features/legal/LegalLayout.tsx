import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '@/components/ui/Logo'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { legalVersionLabel } from './legal'

/** Página pública (sem login) para textos longos: legível, com largura de leitura e versão visível. */
export function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  useDocumentTitle(title)
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-surface">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2 font-bold text-brand-700"><Logo /> FinDash</Link>
          <nav aria-label="Documentos" className="flex gap-4 text-sm">
            <Link to="/termos" className="text-slate-600 hover:underline">Termos de uso</Link>
            <Link to="/privacidade" className="text-slate-600 hover:underline">Privacidade</Link>
          </nav>
        </div>
      </header>
      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-8">
        <article className="rounded-xl bg-surface p-6 ring-1 ring-slate-200 sm:p-8 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1 [&_p]:mt-3 [&_p]:leading-relaxed [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:text-brand-700 [&_a]:underline">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-sm text-slate-500">Versão de {legalVersionLabel()}</p>
          {children}
        </article>
      </main>
    </div>
  )
}
