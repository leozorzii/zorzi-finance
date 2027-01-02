import { cardClass } from '@/components/training/styles'
import { longDate } from '../dates'
import { MockPage } from '../mock-page'
import { PAST } from './data'
import { MealItem } from './meals'
import { totals } from './totals'

export default function HistoryPage() {
  return (
    <MockPage title="Histórico de refeições">
      {PAST.map(({ days, meals }) => (
        <section key={days} aria-label={longDate(days)} className={cardClass}>
          <h2 className="font-semibold first-letter:uppercase">{longDate(days)}</h2>
          <p className="text-xs text-muted-foreground">{totals(meals)}</p>
          <ul className="mt-2">
            {meals.map((meal, index) => (
              <MealItem key={meal.time} id={`past-${days}-${index}`} meal={meal} repeat />
            ))}
          </ul>
        </section>
      ))}
    </MockPage>
  )
}
