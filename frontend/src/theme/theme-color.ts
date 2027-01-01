/** A barra do navegador segue o tema do app, que pode não ser o do sistema. A cor sai do token. */
export function syncThemeColor(): void {
  const background = getComputedStyle(document.documentElement).getPropertyValue('--background').trim()
  if (!background) return
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute('content', background)
  }
}
