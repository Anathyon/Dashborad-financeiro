/** Baixa um texto como arquivo, sem servidor: tudo acontece no navegador. */
export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  // revogar na hora cancelaria o download em alguns navegadores
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
