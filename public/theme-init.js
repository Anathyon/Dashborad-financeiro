// Aplica o tema e as preferências de acessibilidade antes do primeiro desenho (a tela não pisca branca no modo
// escuro nem muda de tamanho/contraste depois de aparecer). Mesmas regras de src/lib/theme.ts (chave 'prumo:theme':
// 'light' | 'dark'; ausente = seguir o sistema) e de src/lib/a11y.ts (chave 'prumo:a11y', JSON): mantenha em sincronia.
;(function () {
  var root = document.documentElement
  // O app se chamava FinDash: leva o que ficou salvo com o prefixo antigo para o novo, uma vez, antes de qualquer
  // leitura (tema, acessibilidade, casa escolhida, alertas, dados de mercado). Se a chave nova já existe, ela vale.
  // Mesma regra de src/lib/legacyStorage.ts: mantenha em sincronia.
  try {
    var legacy = []
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i)
      if (k && k.indexOf('findash:') === 0) legacy.push(k)
    }
    for (var j = 0; j < legacy.length; j++) {
      var value = localStorage.getItem(legacy[j])
      var renamed = 'prumo:' + legacy[j].slice('findash:'.length)
      localStorage.removeItem(legacy[j]) // antes de gravar: a cópia não dobra o espaço usado
      try {
        if (value !== null && localStorage.getItem(renamed) === null) localStorage.setItem(renamed, value)
      } catch {
        // sem espaço: perde-se só essa preferência (o app volta ao padrão nela)
      }
    }
  } catch {
    // sem localStorage: nada a migrar
  }
  try {
    var pref = localStorage.getItem('prumo:theme')
    var dark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    if (dark) {
      root.classList.add('dark')
      var meta = document.querySelector('meta[name="theme-color"]')
      if (meta) meta.setAttribute('content', '#111a2e')
    }
  } catch {
    // sem localStorage ou matchMedia: fica o tema claro, e o app reaplica ao iniciar
  }
  try {
    var a11y = JSON.parse(localStorage.getItem('prumo:a11y') || 'null')
    if (!a11y || typeof a11y !== 'object') return
    if (a11y.textSize === 115 || a11y.textSize === 130 || a11y.textSize === 150) root.setAttribute('data-text', String(a11y.textSize))
    var attrs = {
      contrast: ['data-contrast', 'high'], reduceMotion: ['data-motion', 'reduce'], underlineLinks: ['data-links', 'underline'],
      textSpacing: ['data-spacing', 'wide'], legibleFont: ['data-font', 'legible'], bigCursor: ['data-cursor', 'big'], strongFocus: ['data-focus', 'strong'],
    }
    for (var key in attrs) if (a11y[key] === true) root.setAttribute(attrs[key][0], attrs[key][1])
  } catch {
    // preferência ilegível: fica o padrão, e o app reaplica ao iniciar
  }
})()
