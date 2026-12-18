import { useSyncExternalStore } from 'react'

/**
 * Leitura em voz alta com a voz do próprio aparelho (Web Speech API): nada sai do navegador. O texto é dividido em
 * frases curtas porque alguns navegadores cortam falas longas no meio.
 */
export type SpeechState = 'idle' | 'speaking' | 'paused'

const listeners = new Set<() => void>()
let state: SpeechState = 'idle'
/** cada leitura nova invalida os eventos das anteriores (cancelar dispara "end" das falas antigas) */
let session = 0

const set = (next: SpeechState) => {
  state = next
  for (const l of listeners) l()
}

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'

/** Frases de até `max` caracteres (quebra em pontuação; palavras longas demais seguem inteiras). */
export function splitSentences(text: string, max = 220): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const out: string[] = []
  for (const sentence of clean.match(/[^.!?;:]+[.!?;:]*/g) ?? [clean]) {
    let piece = sentence.trim()
    while (piece.length > max) {
      const cut = piece.lastIndexOf(' ', max)
      const at = cut > max / 2 ? cut : max
      out.push(piece.slice(0, at).trim())
      piece = piece.slice(at).trim()
    }
    if (piece) out.push(piece)
  }
  return out
}

/** Texto visível de um elemento, sem o que é escondido ou só para leitor de tela duplicado (ícones, gráficos). */
export function readableText(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement
  for (const el of clone.querySelectorAll('[aria-hidden="true"], script, style, svg, button, select, input, textarea, .sr-only')) el.remove()
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
}

const ptVoice = () => window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('pt-br')) ??
  window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('pt'))

export function speak(text: string) {
  if (!speechSupported()) return
  const synth = window.speechSynthesis
  const id = ++session
  synth.cancel()
  const parts = splitSentences(text)
  if (parts.length === 0) { set('idle'); return }
  const voice = ptVoice()
  parts.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part)
    u.lang = 'pt-BR'
    if (voice) u.voice = voice
    u.rate = 1
    if (i === parts.length - 1) u.onend = () => { if (id === session) set('idle') }
    u.onerror = () => { if (id === session) set('idle') }
    synth.speak(u)
  })
  set('speaking')
}

export function pauseSpeech() {
  if (!speechSupported() || state !== 'speaking') return
  window.speechSynthesis.pause()
  set('paused')
}

export function resumeSpeech() {
  if (!speechSupported() || state !== 'paused') return
  window.speechSynthesis.resume()
  set('speaking')
}

export function stopSpeech() {
  if (!speechSupported()) return
  session++
  window.speechSynthesis.cancel()
  set('idle')
}

/** O texto selecionado na página ou, sem seleção, o conteúdo principal (#conteudo) ou o <main>. */
export function readCurrentPage() {
  const selected = window.getSelection()?.toString().trim()
  if (selected) return speak(selected)
  const main = document.getElementById('conteudo') ?? document.querySelector('main')
  if (main instanceof HTMLElement) speak(readableText(main))
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useSpeechState = () => useSyncExternalStore(subscribe, () => state, () => 'idle' as SpeechState)
