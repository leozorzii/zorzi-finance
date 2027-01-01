import { describe, expect, it } from 'vitest'
import type { ExerciseDay } from '@/types/workouts'
import { draftWorkout, startData, template } from '@/test/training-fixture'
import { lastTime, suggestion } from './workout-prefill'

const day = (workoutId: string, date: string, reps: number): ExerciseDay => ({
  workout_id: workoutId,
  day: date,
  sets: [
    { id: `${workoutId}-1`, exercise_id: 'supino', exercise_name: 'Supino', exercise_position: 1, set_number: 1, reps, weight_kg: '40.00' },
  ],
})

const data = startData({
  templates: [template()],
  recent: [{ exercise_id: 'supino', workouts: [day('novo', '2026-12-30', 10), day('velho', '2026-12-23', 8)] }],
})

describe('lastTime', () => {
  it('é o treino mais recente com o exercício, sem o atual', () => {
    expect(lastTime('supino', data, [], 'outro')).toEqual([{ reps: 10, weight_kg: '40.00' }])
    // Excluindo o atual, ainda sobra o anterior.
    expect(lastTime('supino', data, [], 'novo')).toEqual([{ reps: 8, weight_kg: '40.00' }])
  })

  it('rascunho ainda não enviado conta, e ganha no mesmo dia', () => {
    const draft = draftWorkout({ id: 'local', day: '2026-12-30', sets: [{ reps: 12, weight_kg: '45' }] })
    expect(lastTime('supino', data, [draft], 'outro')).toEqual([{ reps: 12, weight_kg: '45' }])
  })

  it('treino excluído no aparelho não serve de referência, mesmo vindo do servidor', () => {
    const removed = { ...draftWorkout({ id: 'novo', day: '2026-12-30', sets: [] }), removed: true }
    expect(lastTime('supino', data, [removed], 'outro')).toEqual([{ reps: 8, weight_kg: '40.00' }])
  })

  it('exercício nunca feito não tem referência', () => {
    expect(lastTime('remada', data, [], 'outro')).toEqual([])
  })
})

describe('suggestion', () => {
  const reference = [
    { reps: 10, weight_kg: '40.00' },
    { reps: 9, weight_kg: '42.50' },
  ]

  it('a série n vem com a série n da última vez', () => {
    expect(suggestion(reference, [])).toEqual(reference[0])
    // Depois de enviar a série 1, a sugestão da 2 continua sendo a 2 de antes.
    expect(suggestion(reference, [{ reps: 11, weight_kg: '45' }])).toEqual(reference[1])
  })

  it('a série extra copia a anterior deste treino', () => {
    const done = [reference[0], { reps: 7, weight_kg: null }]
    expect(suggestion(reference, done)).toEqual({ reps: 7, weight_kg: null })
  })

  it('sem referência e sem série, campos vazios', () => {
    expect(suggestion([], [])).toBeNull()
  })
})
