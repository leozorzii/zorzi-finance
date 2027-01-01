import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Lê src/index.css e confere o contraste (WCAG 2.x) de cada par de cores em
 * todas as combinações claro/escuro × cartão. Só enxerga valores em hex.
 */

const css = readFileSync(path.resolve(import.meta.dirname, '../index.css'), 'utf8')

type Vars = Record<string, string>

function blocks(): Map<string, Vars> {
  const map = new Map<string, Vars>()
  // Só blocos de tema (:root / .dark); ignora @theme, @layer, @property etc.
  for (const match of css.matchAll(/(^|\n)((?::root|\.dark)[^{}]*)\{([^}]*)\}/g)) {
    const vars: Vars = {}
    for (const decl of match[3].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[decl[1]] = decl[2].trim()
    map.set(match[2].trim(), vars)
  }
  return map
}

const all = blocks()
const BANKS = ['all', 'nubank', 'inter'] as const
const MODES = ['light', 'dark'] as const

function theme(mode: (typeof MODES)[number], bank: (typeof BANKS)[number]): Vars {
  const layers = [all.get(':root')!]
  if (mode === 'dark') layers.push(all.get('.dark')!)
  if (bank !== 'all') {
    layers.push(all.get(`:root[data-bank="${bank}"]`)!)
    if (mode === 'dark') layers.push(all.get(`.dark[data-bank="${bank}"]`)!)
  }
  return Object.assign({}, ...layers)
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const TEXT = 4.5
const GRAPHIC = 3

const NAVY = '#12233d'
const MIST = '#eef2f6'
const MINT = '#2ee6c5'

/** Matiz (0 a 360) de uma cor com saturação. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  const sector = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return (sector * 60 + 360) % 360
}

describe('paleta do app', () => {
  it('parte de névoa e marinho no claro, e de marinho no escuro', () => {
    expect(theme('light', 'all')).toMatchObject({ '--background': MIST, '--foreground': NAVY })
    expect(theme('dark', 'all')).toMatchObject({ '--card': NAVY, '--foreground': MIST })
  })

  it('usa a menta no botão, com o mesmo botão em qualquer cartão', () => {
    for (const mode of MODES) {
      for (const bank of BANKS) {
        expect(theme(mode, bank)).toMatchObject({ '--primary': MINT, '--primary-foreground': NAVY })
      }
    }
  })

  it('não usa a menta em texto nem em linha no tema claro', () => {
    const light = theme('light', 'all')
    const inks = Object.keys(light).filter((key) => /(-ink|foreground|positive|negative|warning|ring|grad-[ab])$/.test(key))

    expect(inks.length).toBeGreaterThan(10)
    expect(inks.filter((key) => light[key] === MINT)).toEqual([])
  })

  it('mantém o verde de entrada longe da menta', () => {
    for (const mode of MODES) {
      expect(Math.abs(hue(theme(mode, 'all')['--positive']) - hue(MINT))).toBeGreaterThanOrEqual(40)
    }
  })
})

describe('blocos de tema', () => {
  it('cada cartão tem bloco claro e escuro com as mesmas chaves', () => {
    for (const bank of ['nubank', 'inter']) {
      const light = Object.keys(all.get(`:root[data-bank="${bank}"]`) ?? {}).sort()
      const dark = Object.keys(all.get(`.dark[data-bank="${bank}"]`) ?? {}).sort()
      expect(light.length).toBeGreaterThan(0)
      expect(dark).toEqual(light)
    }
  })
})

for (const mode of MODES) {
  for (const bank of BANKS) {
    describe(`contraste: ${mode} / ${bank}`, () => {
      const t = theme(mode, bank)
      const pairs: [string, string, string, number][] = [
        ['texto sobre fundo', 'foreground', 'background', TEXT],
        ['texto sobre card', 'card-foreground', 'card', TEXT],
        ['texto secundário sobre card', 'muted-foreground', 'card', TEXT],
        ['texto secundário sobre fundo', 'muted-foreground', 'background', TEXT],
        ['texto secundário sobre muted', 'muted-foreground', 'muted', TEXT],
        ['texto sobre popover', 'popover-foreground', 'popover', TEXT],
        ['texto sobre o destaque', 'bank-accent-fg', 'bank-accent', TEXT],
        ['destaque (texto) sobre card', 'bank-accent-ink', 'card', TEXT],
        ['destaque (texto) sobre fundo', 'bank-accent-ink', 'background', TEXT],
        ['gasto subiu sobre card', 'negative', 'card', TEXT],
        ['gasto caiu sobre card', 'positive', 'card', TEXT],
        ['meta em atenção sobre card', 'warning', 'card', TEXT],
        ['gasto subiu sobre fundo', 'negative', 'background', TEXT],
        ['gasto caiu sobre fundo', 'positive', 'background', TEXT],
        ['meta em atenção sobre fundo', 'warning', 'background', TEXT],
        ['texto do botão', 'primary-foreground', 'primary', TEXT],
        ['contorno de foco sobre card', 'ring', 'card', GRAPHIC],
        ['contorno de foco sobre fundo', 'ring', 'background', GRAPHIC],
        ['gradiente A sobre card', 'bank-grad-a', 'card', GRAPHIC],
        ['gradiente B sobre card', 'bank-grad-b', 'card', GRAPHIC],
        ['onda Nubank A sobre card', 'wave-nubank-a', 'card', GRAPHIC],
        ['onda Nubank B sobre card', 'wave-nubank-b', 'card', GRAPHIC],
        ['onda Inter A sobre card', 'wave-inter-a', 'card', GRAPHIC],
        ['onda Inter B sobre card', 'wave-inter-b', 'card', GRAPHIC],
        ['onda de outras contas A sobre card', 'wave-other-a', 'card', GRAPHIC],
        ['onda de outras contas B sobre card', 'wave-other-b', 'card', GRAPHIC],
        ['categoria neutra', 'secondary-foreground', 'secondary', TEXT],
        ['categoria neutra no gráfico', 'tag-neutral-ink', 'tag-neutral', TEXT],
        ['bloco neutro sobre card', 'tag-neutral', 'card', GRAPHIC],
        ['mockup Nubank: nome sobre o início', 'art-nubank-ink', 'art-nubank-a', TEXT],
        ['mockup Nubank: nome sobre o fim', 'art-nubank-ink', 'art-nubank-b', TEXT],
        ['mockup Inter: nome sobre o início', 'art-inter-ink', 'art-inter-a', TEXT],
        ['mockup Inter: nome sobre o fim', 'art-inter-ink', 'art-inter-b', TEXT],
        ...Array.from({ length: 14 }, (_, i) => i + 1).map((n): [string, string, string, number] => [
          `etiqueta de categoria ${n}: texto sobre o fundo`,
          `tag-${n}-ink`,
          `tag-${n}`,
          TEXT,
        ]),
        ...[1, 2, 3, 4, 5, 6].map((n): [string, string, string, number] => [
          `categoria ${n}: texto sobre o bloco`,
          `cat-${n}-ink`,
          `cat-${n}`,
          TEXT,
        ]),
      ]
      for (const [label, fg, bg, min] of pairs) {
        it(`${label} (>= ${min}:1)`, () => {
          expect(t[`--${fg}`], `--${fg} ausente`).toMatch(/^#[0-9a-f]{6}$/i)
          expect(t[`--${bg}`], `--${bg} ausente`).toMatch(/^#[0-9a-f]{6}$/i)
          expect(contrast(t[`--${fg}`], t[`--${bg}`])).toBeGreaterThanOrEqual(min)
        })
      }
    })
  }
}

// Módulo de treinos: substitui os tokens do app enquanto está aberto.
for (const mode of MODES) {
  describe(`contraste: ${mode} / treinos`, () => {
    const t = {
      ...theme(mode, 'all'),
      ...all.get(':root[data-module="training"]'),
      ...(mode === 'dark' ? all.get('.dark[data-module="training"]') : {}),
    }
    it.each([
      ['foreground', 'background', TEXT],
      ['card-foreground', 'card', TEXT],
      ['muted-foreground', 'card', TEXT],
      ['muted-foreground', 'background', TEXT],
      ['muted-foreground', 'muted', TEXT],
      ['popover-foreground', 'popover', TEXT],
      ['secondary-foreground', 'secondary', TEXT],
      ['bank-accent-fg', 'bank-accent', TEXT],
      ['bank-accent-ink', 'card', TEXT],
      ['bank-accent-ink', 'background', TEXT],
      ['negative', 'card', TEXT],
      ['negative', 'background', TEXT],
      ['positive', 'card', TEXT],
      ['warning', 'card', TEXT],
      ['warning', 'background', TEXT],
      ['training-card-ink', 'training-card', TEXT],
      ['training-card-muted', 'training-card', TEXT],
      ['training-ring-strength', 'training-card', GRAPHIC],
      ['training-ring-activity', 'training-card', GRAPHIC],
      ['training-ring-today', 'training-card', GRAPHIC],
    ] as const)('%s sobre %s (>= %d:1)', (fg, bg, min) => {
      expect(contrast(t[`--${fg}`], t[`--${bg}`])).toBeGreaterThanOrEqual(min)
    })
  })
}

describe('tema de treinos', () => {
  it('o bloco escuro define as mesmas chaves do claro', () => {
    const keys = (selector: string) => Object.keys(all.get(selector) ?? {}).sort()
    expect(keys(':root[data-module="training"]').length).toBeGreaterThan(0)
    expect(keys('.dark[data-module="training"]')).toEqual(keys(':root[data-module="training"]'))
  })
})
