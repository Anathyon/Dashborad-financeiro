/**
 * Texto de um arquivo de extrato. Bancos brasileiros ainda exportam muito em Windows-1252/Latin-1 (OFX com
 * "CHARSET:1252"): se os bytes não forem UTF-8 válido, a leitura cai para Windows-1252 e os acentos saem certos.
 */
export function decodeStatement(bytes: ArrayBuffer | Uint8Array): string {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    text = new TextDecoder('windows-1252').decode(data)
  }
  return text.replace(/^﻿/, '')
}
