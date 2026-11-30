import { describe, expect, it } from 'vitest'
import { TAG_COUNT, categoryStyle } from './category-style'

describe('categoryStyle', () => {
  it('traduz tag-N para o par fundo/texto do tema', () => {
    expect(categoryStyle('tag-3', 'Alimentação').style).toEqual({
      backgroundColor: 'var(--tag-3)',
      color: 'var(--tag-3-ink)',
    })
  })

  it('a categoria neutra usa as classes do tema, sem estilo inline', () => {
    const style = categoryStyle('neutral', 'Outros')
    expect(style.className).toContain('bg-secondary')
    expect(style.style).toBeUndefined()
  })

  it('sem cor (ou cor inválida) escolhe uma etiqueta estável pelo nome', () => {
    for (const color of [null, undefined, '', 'tag-99', '#ff0000']) {
      const style = categoryStyle(color, 'Pets')
      expect(style.style?.backgroundColor).toMatch(/^var\(--tag-(\d{1,2})\)$/)
      expect(style).toEqual(categoryStyle(null, 'Pets'))
    }
  })

  it('nunca sai do intervalo de etiquetas existentes', () => {
    for (const name of ['a', 'Mercado', 'Viagens', 'Pets', 'Ç', 'x'.repeat(200)]) {
      const index = Number(/--tag-(\d+)\)/.exec(String(categoryStyle(null, name).style?.backgroundColor))?.[1])
      expect(index).toBeGreaterThanOrEqual(1)
      expect(index).toBeLessThanOrEqual(TAG_COUNT)
    }
  })
})
