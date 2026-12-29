import Link from 'next/link'
import { StateNote } from './state-note'

export function BudgetUnsetNote() {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <StateNote state={{ kind: 'budget_unset' }} />
      <Link
        href="/onboarding"
        className="tap-area text-sm font-semibold text-primary-soft-foreground underline underline-offset-4"
      >
        예산 계산하기
      </Link>
    </div>
  )
}
