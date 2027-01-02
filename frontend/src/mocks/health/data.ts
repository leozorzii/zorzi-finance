// Tudo inventado. Os índices vão do mais antigo (29 dias atrás) até o mais recente.
const wave = (base: number, amplitude: number) =>
  Array.from({ length: 30 }, (_, i) => Math.round(base + Math.sin(i * 1.7) * amplitude + Math.cos(i * 0.6) * amplitude * 0.5))

export const STEPS = wave(7900, 1800)
export const SLEEP_MINUTES = wave(408, 45)
export const RESTING_HEART = wave(60, 4)
export const ACTIVE_ENERGY = wave(470, 120)
/** Pesagens soltas, em quilos: quantos dias atrás e o valor. */
export const WEIGHTS: [number, number][] = [
  [29, 73.6],
  [23, 73.2],
  [17, 73.3],
  [12, 72.9],
  [6, 72.6],
  [2, 72.4],
]
