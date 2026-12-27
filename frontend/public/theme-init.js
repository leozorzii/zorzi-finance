// Arquivo à parte (e não dentro do index.html) porque a CSP não permite script embutido na página.
try {
  var d = document.documentElement
  var t = localStorage.getItem('zf-theme') || 'system'
  var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  d.classList.toggle('dark', dark)
  var b = localStorage.getItem('zf-bank')
  d.dataset.bank = b === 'nubank' || b === 'inter' ? b : 'all'
} catch {
  document.documentElement.dataset.bank = 'all'
}
