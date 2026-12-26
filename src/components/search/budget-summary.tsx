import Link from 'next/link'
import type { ReadBudgetResult } from '@/lib/data/budget'
import { formatManwon } from '@/lib/domain/budget-input'

// 세 경우를 한 문장으로 합치지 말 것
//   - 예산을 계산하지 않은 것과 읽지 못한 것은 사용자가 할 일이 다름
export function BudgetSummary({ result }: { result: ReadBudgetResult }) {
  if (!result.ok) {
    return (
      <section aria-labelledby="search-budget" className="flex flex-col gap-1">
        <h2 id="search-budget" className="text-sm text-muted-foreground">
          검토 가능한 금액
        </h2>
        <p className="text-sm">
          저장한 예산을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
        </p>
      </section>
    )
  }

  if (result.budget === null) {
    return (
      <section aria-labelledby="search-budget" className="flex flex-col gap-1">
        <h2 id="search-budget" className="text-sm text-muted-foreground">
          검토 가능한 금액
        </h2>
        <p className="text-sm text-muted-foreground">저장한 예산이 없습니다.</p>
        <Link
          href="/onboarding"
          className="tap-area self-start text-sm font-medium underline underline-offset-4"
        >
          예산 계산하기
        </Link>
      </section>
    )
  }

  const { maxPriceManwon, asOf } = result.budget
  return (
    <section aria-labelledby="search-budget" className="flex flex-col gap-1">
      <h2 id="search-budget" className="text-sm text-muted-foreground">
        검토 가능한 금액
      </h2>
      <p className="text-2xl font-semibold tabular-nums">
        {formatManwon(maxPriceManwon)}
      </p>
      <p className="text-sm text-muted-foreground">
        {asOf.replaceAll('-', '.')} 계산.{' '}
        <Link
          href="/onboarding"
          className="tap-area underline underline-offset-4"
        >
          다시 계산하기
        </Link>
      </p>
    </section>
  )
}
