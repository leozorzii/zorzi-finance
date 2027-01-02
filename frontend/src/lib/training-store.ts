/**
 * O que o módulo de treinos guarda no aparelho (`localStorage`), e só ele mexe nessas chaves:
 * rascunhos (um por chave), a cópia de `GET /workouts/start-data` e o par `device_id`/`device_seq`.
 * Tudo é relido antes de mudar, porque outra aba do mesmo aparelho usa as mesmas chaves.
 */
import type { Exercise, SetValues, StartData, WorkoutKind, WorkoutRead } from '@/types/workouts'

const FORMAT = 1
const PREFIX = 'zf-training:'
const DRAFT = `${PREFIX}draft:`
const BROKEN = `${PREFIX}broken:`
const DEVICE = `${PREFIX}device`
const START_DATA = `${PREFIX}start-data`
const REVISION = `${PREFIX}start-data-revision`

export interface LocalSet extends SetValues {
  id: string
  /** Contador do aparelho na última mudança: enviada quando o servidor confirmou até ele. */
  seq: number
}

export interface LocalExercise {
  exercise_id: string
  name: string
  /** Quantas linhas de série a tela mostra. */
  planned: number
  target_reps: number | null
  /** A última vez, congelada quando o exercício entrou no treino. */
  reference: SetValues[]
  sets: LocalSet[]
}

export interface LocalWorkout {
  id: string
  template_id: string | null
  kind: WorkoutKind
  title: string
  day: string
  started_at: string | null
  finished_at: string | null
  duration_minutes: number | null
  effort: number | null
  note: string | null
  exercises: LocalExercise[]
}

/** Por que o envio parou e espera uma decisão da pessoa. */
export type Block =
  | { kind: 'conflict'; current: WorkoutRead }
  | { kind: 'gone' }
  | { kind: 'rejected'; message: string }

export interface DraftRecord {
  workout: LocalWorkout
  /** Contador na última mudança; 0 = nada a enviar ainda. */
  changedSeq: number
  /** Até onde o servidor confirmou. */
  sentSeq: number
  baseVersion: number
  /** Excluído no aparelho: falta avisar o servidor. */
  removed: boolean
  updatedAt: number
  block: Block | null
}

export const newRecord = (workout: LocalWorkout): DraftRecord => ({
  workout,
  changedSeq: 0,
  sentSeq: 0,
  baseVersion: 0,
  removed: false,
  updatedAt: Date.now(),
  block: null,
})

export const isPending = (record: DraftRecord) => record.changedSeq > record.sentSeq

// O que não coube no aparelho, mas o servidor já confirmou (ou a cópia local que não gravou).
const memory = new Map<string, unknown>()
let lastSeq = 0
let version = 0
const listeners = new Set<() => void>()

function changed(): void {
  version += 1
  for (const listener of listeners) listener()
}

export const storeVersion = () => version

export function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(PREFIX)) changed()
  }
  listeners.add(listener)
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function keys(prefix: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix))
  } catch {
    return []
  }
}

function read<T>(key: string): T | null {
  if (memory.has(key)) return memory.get(key) as T
  let text: string | null = null
  try {
    text = localStorage.getItem(key)
    if (text === null) return null
    const { v, ...value } = JSON.parse(text) as { v?: number }
    if (v !== FORMAT) throw new Error('formato desconhecido')
    return value as T
  } catch {
    if (text !== null) setAside(key, text)
    return null
  }
}

/** Não trava nem apaga: guarda o texto numa chave à parte. */
function setAside(key: string, text: string): void {
  try {
    localStorage.setItem(`${BROKEN}${key.slice(PREFIX.length)}`, text)
    localStorage.removeItem(key)
  } catch {
    /* sem espaço: fica onde está */
  }
}

export const hasBroken = () => keys(BROKEN).length > 0

function write(key: string, value: object): boolean {
  try {
    localStorage.setItem(key, JSON.stringify({ v: FORMAT, ...value }))
    memory.delete(key)
    changed()
    return true
  } catch {
    return false
  }
}

function remove(key: string): void {
  memory.delete(key)
  try {
    localStorage.removeItem(key)
  } catch {
    /* armazenamento indisponível */
  }
  changed()
}

/** O id do aparelho e o próximo número do contador. Os dois são gravados e apagados juntos. */
export function nextStamp(): { deviceId: string; seq: number } {
  const stored = read<{ id: string; seq: number }>(DEVICE)
  const id = stored?.id ?? crypto.randomUUID()
  lastSeq = Math.max(lastSeq, stored?.seq ?? 0) + 1
  if (!write(DEVICE, { id, seq: lastSeq })) memory.set(DEVICE, { id, seq: lastSeq })
  return { deviceId: id, seq: lastSeq }
}

export const deviceId = () => read<{ id: string }>(DEVICE)?.id ?? nextStamp().deviceId

export const readDraft = (id: string) => read<DraftRecord>(`${DRAFT}${id}`)

export function listDrafts(): DraftRecord[] {
  const names = new Set([...keys(DRAFT), ...[...memory.keys()].filter((key) => key.startsWith(DRAFT))])
  return [...names]
    .map((key) => read<DraftRecord>(key))
    .filter((record) => record !== null)
    .sort((a, b) => a.updatedAt - b.updatedAt)
}

/** `false` quando o aparelho não gravou. */
export const saveDraft = (record: DraftRecord) => write(`${DRAFT}${record.workout.id}`, record)

export function keepInMemory(record: DraftRecord): void {
  memory.set(`${DRAFT}${record.workout.id}`, record)
  changed()
}

export const removeDraft = (id: string) => remove(`${DRAFT}${id}`)

export const readStartData = () => read<{ data: StartData }>(START_DATA)?.data ?? null

/** Sobe a cada mudança confirmada de exercício: um pacote pedido antes dela está velho. */
export const startDataRevision = () => read<{ revision: number }>(REVISION)?.revision ?? 0

/** `false` quando `revision` (a de quando o pacote foi pedido) já ficou para trás: nada é gravado. */
export function saveStartData(data: StartData, revision?: number): boolean {
  if (revision !== undefined && revision !== startDataRevision()) return false
  if (!write(START_DATA, { data })) {
    memory.set(START_DATA, { data })
    changed()
  }
  return true
}

/**
 * Aplica à cópia do aparelho o que o servidor confirmou de um exercício (nome e arquivamento), sem
 * depender de buscar o pacote de novo.
 */
export function applyExercise(saved: Exercise): void {
  const revision = startDataRevision() + 1
  if (!write(REVISION, { revision })) memory.set(REVISION, { revision })
  const data = readStartData()
  if (!data) return
  const others = data.exercises.filter((e) => e.id !== saved.id)
  saveStartData({
    ...data,
    exercises: saved.archived ? others : [...others, saved].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    templates: data.templates.map((template) => ({
      ...template,
      exercises: template.exercises.map((e) =>
        e.exercise_id === saved.id ? { ...e, name: saved.name, archived: saved.archived } : e,
      ),
    })),
  })
}

export function forgetMemory(): void {
  memory.clear()
  changed()
}

/**
 * Troca o nome de um exercício nos rascunhos. Não é mudança do treino: não mexe no contador nem
 * no que falta enviar (o servidor guarda o id, não o nome).
 */
export function renameExercise(id: string, name: string): void {
  for (const record of listDrafts()) {
    if (!record.workout.exercises.some((e) => e.exercise_id === id)) continue
    const exercises = record.workout.exercises.map((e) => (e.exercise_id === id ? { ...e, name } : e))
    const updated = { ...record, workout: { ...record.workout, exercises } }
    if (!saveDraft(updated)) keepInMemory(updated)
  }
}

/** Sair da conta: apaga tudo o que é dos treinos. */
export function clearAll(): void {
  memory.clear()
  lastSeq = 0
  for (const key of keys(PREFIX)) {
    try {
      localStorage.removeItem(key)
    } catch {
      /* armazenamento indisponível */
    }
  }
  changed()
}
