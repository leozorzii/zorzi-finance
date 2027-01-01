/**
 * A fila que envia os rascunhos de treino (spec 0101). Cada treino vai inteiro, com o contador do
 * aparelho, então repetir um envio não duplica nada. Há um envio por vez para cada treino, e
 * nenhuma resposta apaga um rascunho sem a pessoa pedir, fora o caso de sucesso.
 */
import { ApiError } from '@/lib/api'
import type { StartData, WorkoutRead } from '@/types/workouts'
import * as store from './training-store'
import type { DraftRecord, LocalWorkout } from './training-store'
import { deleteWorkout, putWorkout } from './workouts-api'

const STALE_AFTER_MS = 6 * 3600_000

const inFlight = new Map<string, Promise<boolean>>()
let reachable = true
const listeners = new Set<() => void>()
const answerListeners = new Set<() => void>()

function setReachable(value: boolean) {
  if (value === reachable) return
  reachable = value
  for (const listener of listeners) listener()
}

/** `false` depois de um envio que ficou sem resposta. */
export const isReachable = () => reachable

export function subscribeReachable(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Avisa quando o servidor respondeu a um envio (aceitando ou recusando). */
export function onAnswer(listener: () => void) {
  answerListeners.add(listener)
  return () => void answerListeners.delete(listener)
}

export function payload(record: DraftRecord) {
  const { workout } = record
  return {
    device_id: store.deviceId(),
    device_seq: record.changedSeq,
    base_version: record.baseVersion,
    template_id: workout.template_id,
    kind: workout.kind,
    title: workout.title,
    day: workout.day,
    started_at: workout.started_at,
    finished_at: workout.finished_at,
    duration_minutes: workout.duration_minutes,
    effort: workout.effort,
    note: workout.note,
    sets: workout.exercises.flatMap((exercise, position) =>
      exercise.sets.map((set, number) => ({
        id: set.id,
        exercise_id: exercise.exercise_id,
        exercise_position: position + 1,
        set_number: number + 1,
        reps: set.reps,
        weight_kg: set.weight_kg,
      })),
    ),
  }
}

/** Faz o pedido e devolve o registro atualizado (ou o bloqueio que a resposta pede). */
async function deliver(record: DraftRecord): Promise<{ saved?: WorkoutRead; block?: store.Block; ok: boolean }> {
  try {
    const saved = record.removed
      ? await deleteWorkout(record.workout.id)
      : await putWorkout(record.workout.id, payload(record))
    setReachable(true)
    return { ok: true, saved }
  } catch (error) {
    // Sem resposta, tempo esgotado, 5xx ou corpo ilegível: guarda e tenta de novo.
    if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) {
      setReachable(false)
      return { ok: false }
    }
    setReachable(true)
    if (error.status === 401) return { ok: false } // envia depois do login
    if (error.status === 409) {
      const current = (error.body as { current: WorkoutRead }).current
      return { ok: false, block: { kind: 'conflict', current } }
    }
    if (error.status === 410) return { ok: false, block: { kind: 'gone' } }
    return { ok: false, block: { kind: 'rejected', message: error.message } }
  }
}

const ready = (record: DraftRecord) => store.isPending(record) && record.block === null

async function sendOne(id: string): Promise<boolean> {
  for (;;) {
    const record = store.readDraft(id)
    if (!record || !ready(record)) return true
    const result = await deliver(record)
    if (result.ok || result.block) for (const listener of answerListeners) listener()
    // Relê: pode ter mudado (ou sido apagado, ao sair da conta) com o pedido no ar.
    const latest = store.readDraft(id)
    if (!latest) return result.ok
    if (!result.ok) {
      // Uma correção feita enquanto isso é enviada antes de valer o bloqueio.
      if (result.block && latest.changedSeq === record.changedSeq) {
        persist({ ...latest, block: result.block })
        return false
      }
      if (result.block) continue
      return false
    }
    if (record.removed) {
      store.removeDraft(id)
      return true
    }
    const updated = {
      ...latest,
      sentSeq: Math.max(latest.sentSeq, record.changedSeq),
      baseVersion: result.saved!.version,
    }
    persist(updated)
    if (!store.isPending(updated) && finished(updated)) retire(updated)
  }
}

function persist(record: DraftRecord) {
  if (!store.saveDraft(record)) store.keepInMemory(record)
}

function send(id: string): Promise<boolean> {
  let running = inFlight.get(id)
  if (!running) {
    running = sendOne(id).finally(() => inFlight.delete(id))
    inFlight.set(id, running)
  }
  return running
}

/** Envia tudo o que está pendente. Cada treino é independente. */
export async function flush(): Promise<void> {
  await Promise.all(store.listDrafts().filter(ready).map((record) => send(record.workout.id)))
}

/**
 * Grava no aparelho **antes** de qualquer coisa e envia sozinho. Se o aparelho não gravar, envia
 * direto e a mudança só vale se o servidor confirmar.
 */
export async function commit(record: DraftRecord): Promise<{ stored: boolean; sent: boolean }> {
  const updated = { ...record, updatedAt: Date.now() }
  if (store.saveDraft(updated)) {
    if (ready(updated)) void send(updated.workout.id)
    return { stored: true, sent: false }
  }
  if (!ready(updated)) {
    store.keepInMemory(updated)
    return { stored: false, sent: false }
  }
  const result = await deliver(updated)
  if (!result.ok) return { stored: false, sent: false }
  if (updated.removed) store.removeDraft(updated.workout.id)
  else store.keepInMemory({ ...updated, sentSeq: updated.changedSeq, baseVersion: result.saved!.version })
  return { stored: false, sent: true }
}

/** Exclui o treino. Sem série nenhuma vez, não há o que avisar ao servidor. */
export async function remove(id: string) {
  const record = store.readDraft(id)
  if (!record) return
  if (record.changedSeq === 0) return store.removeDraft(id)
  await commit({ ...record, removed: true, block: null, changedSeq: store.nextStamp().seq })
}

/** 409: reenvia o que está no aparelho sobre a versão que o servidor mandou. */
export async function keepMine(id: string) {
  const record = store.readDraft(id)
  if (record?.block?.kind !== 'conflict') return
  persist({
    ...record,
    baseVersion: record.block.current.version,
    block: null,
    changedSeq: store.nextStamp().seq,
  })
  await send(id)
}

export function fromServer(server: WorkoutRead, local: LocalWorkout): LocalWorkout {
  // A lista do aparelho fica (com os exercícios ainda sem série); as séries passam a ser as do servidor.
  const exercises = new Map(local.exercises.map((e) => [e.exercise_id, { ...e, sets: [] as store.LocalSet[] }]))
  const ordered = [...server.sets].sort(
    (a, b) => a.exercise_position - b.exercise_position || a.set_number - b.set_number,
  )
  for (const set of ordered) {
    const exercise = exercises.get(set.exercise_id) ?? {
      exercise_id: set.exercise_id,
      name: set.exercise_name,
      planned: 1,
      target_reps: null,
      reference: [],
      sets: [],
    }
    exercise.sets.push({ id: set.id, seq: 0, reps: set.reps, weight_kg: set.weight_kg })
    exercise.planned = Math.max(exercise.planned, exercise.sets.length)
    exercises.set(set.exercise_id, exercise)
  }
  const { template_id, kind, title, day, started_at, finished_at, duration_minutes, effort, note } = server
  return {
    id: server.id,
    template_id,
    kind,
    title,
    day,
    started_at,
    finished_at,
    duration_minutes,
    effort,
    note,
    exercises: [...exercises.values()],
  }
}

/** 409: descarta o que está no aparelho e fica com a versão do servidor. */
export function takeServer(id: string) {
  const record = store.readDraft(id)
  if (record?.block?.kind !== 'conflict') return
  const { current } = record.block
  const updated: DraftRecord = {
    ...record,
    workout: fromServer(current, record.workout),
    baseVersion: current.version,
    sentSeq: record.changedSeq,
    removed: false,
    block: null,
    updatedAt: Date.now(),
  }
  persist(updated)
  if (finished(updated)) retire(updated)
}

/** O mesmo treino com ids novos (o antigo foi excluído no servidor). */
export function withNewIds(workout: LocalWorkout): LocalWorkout {
  return {
    ...workout,
    id: crypto.randomUUID(),
    exercises: workout.exercises.map((exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) => ({ ...set, id: crypto.randomUUID() })),
    })),
  }
}

/** 410: salva como treino novo e devolve o id dele. */
export async function saveAsNew(id: string): Promise<string | null> {
  const record = store.readDraft(id)
  if (!record) return null
  const workout = withNewIds(record.workout)
  const { seq } = store.nextStamp()
  for (const exercise of workout.exercises) for (const set of exercise.sets) set.seq = seq
  const created = { ...store.newRecord(workout), changedSeq: seq }
  persist(created)
  store.removeDraft(id)
  await send(workout.id)
  return workout.id
}

const finished = (record: DraftRecord) =>
  !record.removed && (record.workout.kind === 'activity' || record.workout.finished_at !== null)

/** Junta o treino à cópia local, para a "última vez" não voltar atrás sem o servidor. */
function remember(record: DraftRecord, data: StartData): StartData {
  const { workout } = record
  const sets = payload(record).sets.map((set) => ({
    ...set,
    exercise_name: workout.exercises[set.exercise_position - 1].name,
  }))
  const read: WorkoutRead = {
    ...workout,
    created_at: new Date(record.updatedAt).toISOString(),
    version: record.baseVersion,
    device_id: store.deviceId(),
    sets,
  }
  const recent = [...data.recent]
  for (const exercise of workout.exercises) {
    if (!exercise.sets.length) continue
    const index = recent.findIndex((r) => r.exercise_id === exercise.exercise_id)
    const mine = {
      workout_id: workout.id,
      day: workout.day,
      sets: sets.filter((s) => s.exercise_id === exercise.exercise_id),
    }
    const others = (recent[index]?.workouts ?? []).filter((w) => w.workout_id !== workout.id)
    const workouts = [mine, ...others].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 2)
    recent[index < 0 ? recent.length : index] = { exercise_id: exercise.exercise_id, workouts }
  }
  const lastDurations =
    workout.kind === 'activity'
      ? [
          { template_id: workout.template_id, title: workout.title, duration_minutes: workout.duration_minutes! },
          ...data.last_durations.filter((d) =>
            workout.template_id ? d.template_id !== workout.template_id : d.title !== workout.title,
          ),
        ]
      : data.last_durations
  const inWeek = workout.day >= data.week_start
  const week = [...(inWeek ? [read] : []), ...data.week.filter((w) => w.id !== workout.id)]
  return { ...data, recent, last_durations: lastDurations, week }
}

/** Rascunho todo enviado que já cumpriu o papel: vai para a cópia local e sai. */
function retire(record: DraftRecord) {
  const data = store.readStartData()
  if (data) store.saveStartData(remember(record, data))
  store.removeDraft(record.workout.id)
}

/** Tira os rascunhos concluídos ou parados há 6 h, desde que não falte enviar nada. */
export function prune(now = Date.now()) {
  for (const record of store.listDrafts()) {
    if (store.isPending(record) || record.block) continue
    if (finished(record) || now - record.updatedAt >= STALE_AFTER_MS) {
      if (record.changedSeq === 0) store.removeDraft(record.workout.id)
      else retire(record)
    }
  }
}

/** Treinos com mudança que o servidor não tem (o aviso de "sair apaga"). */
export const unsentCount = () => store.listDrafts().filter(store.isPending).length
