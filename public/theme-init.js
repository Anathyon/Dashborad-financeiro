// Aplica o tema antes do primeiro desenho, para a tela não piscar branca no modo escuro.
// Mesma regra de src/lib/theme.ts (chave 'findash:theme': 'light' | 'dark'; ausente = seguir o sistema).
;(function () {
  try {
    var pref = localStorage.getItem('findash:theme')
    var dark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    if (!dark) return
    document.documentElement.classList.add('dark')
    var meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', '#111a2e')
  } catch {
    // sem localStorage ou matchMedia: fica o tema claro, e o app reaplica ao iniciar
  }
})()
