// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { draftWorkout, startData } from '@/test/training-fixture'
import * as store from './training-store'

afterEach(() => {
  vi.restoreAllMocks()
  store.clearAll()
  localStorage.clear()
})

const full = () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('cheio', 'QuotaExceededError')
  })
}

describe('training-store', () => {
  it('o contador é um só para o aparelho e sobe a cada mudança', () => {
    const first = store.nextStamp()
    const second = store.nextStamp()
    expect(second.deviceId).toBe(first.deviceId)
    expect(second.seq).toBe(first.seq + 1)
  })

  it('relê o aparelho antes de somar: outra aba pode ter avançado o contador', () => {
    const { deviceId } = store.nextStamp()
    localStorage.setItem('zf-training:device', JSON.stringify({ v: 1, id: deviceId, seq: 50 }))
    expect(store.nextStamp()).toEqual({ deviceId, seq: 51 })
  })

  it('guarda cada rascunho numa chave e lê de volta', () => {
    expect(store.saveDraft(store.newRecord(draftWorkout()))).toBe(true)
    expect(store.readDraft('w1')?.workout.title).toBe('Treino A')
    expect(store.listDrafts()).toHaveLength(1)
    expect(localStorage.getItem('zf-training:draft:w1')).toContain('"v":1')
  })

  it.each([
    ['ilegível', '{nada'],
    ['de formato mais novo', '{"v":9,"workout":{}}'],
  ])('rascunho %s vai para uma chave à parte, sem apagar nem travar', (_label, text) => {
    localStorage.setItem('zf-training:draft:x', text)

    expect(store.listDrafts()).toEqual([])
    expect(localStorage.getItem('zf-training:broken:draft:x')).toBe(text)
    expect(store.hasBroken()).toBe(true)
  })

  it('sem espaço, avisa que não gravou e não perde o contador', () => {
    store.nextStamp()
    full()

    expect(store.saveDraft(store.newRecord(draftWorkout()))).toBe(false)
    expect(store.readDraft('w1')).toBeNull()
    const a = store.nextStamp()
    expect(store.nextStamp().seq).toBe(a.seq + 1)
  })

  it('o que o servidor confirmou sem caber no aparelho fica na memória', () => {
    full()
    store.keepInMemory(store.newRecord(draftWorkout()))
    expect(store.listDrafts()).toHaveLength(1)
  })

  it('sair apaga rascunhos, cópia local, aparelho e o que estava ilegível', () => {
    store.saveDraft(store.newRecord(draftWorkout()))
    store.saveStartData(startData())
    store.nextStamp()
    localStorage.setItem('zf-training:broken:draft:x', 'x')
    localStorage.setItem('zf-theme', 'dark')

    store.clearAll()

    expect(Object.keys(localStorage)).toEqual(['zf-theme'])
    expect(store.readStartData()).toBeNull()
  })
})
