import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { APP_NAME } from './app-identity'

const read = (path: string) => readFileSync(new URL(path, import.meta.url))
const text = (path: string) => read(path).toString('utf-8')

const html = text('../../index.html')
const css = text('../index.css')
const manifest = JSON.parse(text('../../public/manifest.json')) as {
  name: string
  short_name: string
  id: string
  start_url: string
  scope: string
  display: string
  background_color: string
  theme_color: string
  icons: { src: string; sizes: string; type: string; purpose?: string }[]
}

/** `--background` do bloco `:root` (claro) ou `.dark`. */
const background = (selector: string) =>
  new RegExp(`^${selector} \\{[^}]*?--background: (#[0-9a-f]{6});`, 'm').exec(css)?.[1]

/** Largura e altura ficam nos bytes 16 a 23 de todo PNG. */
function pngSize(path: string) {
  const file = read(path)
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`
}

describe('nome e cores do app', () => {
  it('usa o mesmo nome no HTML e no manifest', () => {
    expect(html).toContain(`<title>${APP_NAME}</title>`)
    expect(html).toContain(`<meta name="apple-mobile-web-app-title" content="${APP_NAME}" />`)
    expect(manifest.name).toBe(APP_NAME)
    // O nome curto é o que aparece embaixo do ícone.
    expect(APP_NAME.startsWith(manifest.short_name)).toBe(true)
  })

  it('usa o fundo do tema atual no manifest e na barra do navegador', () => {
    const light = background(':root')
    const dark = background('\\.dark')
    expect(light).toBeDefined()
    expect(dark).toBeDefined()

    expect(manifest.background_color).toBe(light)
    expect(manifest.theme_color).toBe(light)
    expect(html).toContain(`<meta name="theme-color" media="(prefers-color-scheme: light)" content="${light}" />`)
    expect(html).toContain(`<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${dark}" />`)
  })
})

describe('adicionar à tela de início', () => {
  it('abre o app inteiro, em janela própria', () => {
    expect(manifest).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone' })
    expect(html).toContain('<link rel="manifest" href="/manifest.json" />')
    expect(html).toContain('viewport-fit=cover')
  })

  it('tem os ícones no tamanho declarado', () => {
    expect(manifest.icons.map((icon) => `${icon.sizes} ${icon.purpose ?? 'any'}`)).toEqual([
      '192x192 any',
      '512x512 any',
      '512x512 maskable',
    ])
    for (const icon of manifest.icons) {
      expect(icon.type).toBe('image/png')
      expect(pngSize(`../../public${icon.src}`)).toBe(icon.sizes)
    }
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />')
    expect(pngSize('../../public/apple-touch-icon.png')).toBe('180x180')
  })

  it('não instala service worker, então nenhuma resposta da API fica em cache', () => {
    expect(html).not.toContain('serviceWorker')
    expect(text('../main.tsx')).not.toContain('serviceWorker')
    expect(existsSync(new URL('../../public/sw.js', import.meta.url))).toBe(false)
  })
})
