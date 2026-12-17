const OFFSET = 0xcbf29ce484222325n
const PRIME = 0x100000001b3n
const MASK = 0xffffffffffffffffn
const encoder = new TextEncoder()

/**
 * FNV-1a de 64 bits em hexadecimal (16 caracteres). Serve para dar a cada linha do extrato um id de documento
 * que é sempre o mesmo para o mesmo lançamento: importar o arquivo de novo não duplica nada. Com 64 bits, a
 * chance de dois lançamentos diferentes colidirem é desprezível mesmo com centenas de milhares de lançamentos.
 */
export function fnv1a64(text: string): string {
  let h = OFFSET
  for (const byte of encoder.encode(text)) h = ((h ^ BigInt(byte)) * PRIME) & MASK
  return h.toString(16).padStart(16, '0')
}
