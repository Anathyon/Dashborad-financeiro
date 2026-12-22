import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { migrateLegacyStorage } from './legacyStorage'

const themeInit = readFileSync(resolve(__dirname, '../../public/theme-init.js'), 'utf8')

// As duas cópias da migração precisam se comportar igual: a do app e a do script que roda antes dele.
const implementations: [string, () => void][] = [
  ['src/lib/legacyStorage.ts', () => migrateLegacyStorage()],
  // oxlint-disable-next-line no-new-func -- é exatamente o arquivo servido ao navegador
  ['public/theme-init.js', () => new Function(themeInit)()],
]

beforeEach(() => {
  localStorage.clear()
  document.documentElement.className = ''
  window.matchMedia = ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia
})

describe.each(implementations)('migração do nome antigo (%s)', (_, migrate) => {
  it('leva as chaves "findash:" para "prumo:" e apaga as antigas', () => {
    localStorage.setItem('findash:theme', 'dark')
    localStorage.setItem('findash:workspace:u1', 'h1')
    localStorage.setItem('findash:mercado:["quote","b3","PETR4"]:u1', '{"at":1}')
    localStorage.setItem('outra-coisa', 'x')
    migrate()
    expect(Object.fromEntries(Object.entries(localStorage))).toEqual({
      'prumo:theme': 'dark',
      'prumo:workspace:u1': 'h1',
      'prumo:mercado:["quote","b3","PETR4"]:u1': '{"at":1}',
      'outra-coisa': 'x',
    })
  })

  it('se a chave nova já existe, ela vale e a antiga só é apagada', () => {
    localStorage.setItem('findash:theme', 'dark')
    localStorage.setItem('prumo:theme', 'light')
    migrate()
    expect(localStorage.getItem('prumo:theme')).toBe('light')
    expect(localStorage.getItem('findash:theme')).toBeNull()
  })

  it('rodar de novo não muda nada', () => {
    localStorage.setItem('findash:a11y', '{"textSize":130}')
    migrate()
    migrate()
    expect(Object.keys(localStorage)).toEqual(['prumo:a11y'])
  })

  it('sem espaço para gravar, segue com as outras chaves sem quebrar', () => {
    localStorage.setItem('findash:theme', 'dark')
    localStorage.setItem('findash:a11y', '{}')
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('cheio', 'QuotaExceededError')
    })
    expect(migrate).not.toThrow()
    setItem.mockRestore()
    expect(Object.keys(localStorage).filter((k) => k.startsWith('findash:'))).toEqual([])
    expect(Object.keys(localStorage)).toHaveLength(1)
  })
})

it('o theme-init.js aplica o tema escuro que estava salvo com o nome antigo já no primeiro carregamento', () => {
  localStorage.setItem('findash:theme', 'dark')
  new Function(themeInit)() // oxlint-disable-line no-new-func
  expect(document.documentElement.classList.contains('dark')).toBe(true)
})
