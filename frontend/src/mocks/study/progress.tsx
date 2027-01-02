import { duration } from './format'

export function Progress({ name, minutes, goalHours }: { name: string; minutes: number; goalHours: number }) {
  const percent = Math.round((minutes / (goalHours * 60)) * 100)
  return (
    <div
      role="progressbar"
      aria-label={name}
      aria-valuenow={Math.min(percent, 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${duration(minutes)} de ${goalHours} h`}
      className="my-1 h-2 overflow-hidden rounded-full bg-secondary"
    >
      <div className="h-full bg-primary" style={{ width: `${Math.min(percent, 100)}%` }} />
    </div>
  )
}
