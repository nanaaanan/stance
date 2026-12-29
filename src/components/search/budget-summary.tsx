import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'
import type { ReadBudgetResult } from '@/lib/data/budget'
import { formatManwon } from '@/lib/domain/budget-input'

// 세 경우를 한 문장으로 합치지 말 것
//   - 예산을 계산하지 않은 것과 읽지 못한 것은 사용자가 할 일이 다름
export function BudgetSummary({
  result,
  compact = false,
}: {
  result: ReadBudgetResult
  // 지도와 함께 보이는 구성. 목록이 빨리 보이게 한 줄로 줄임
  compact?: boolean
}) {
  if (!result.ok) {
    return (
      <section
        aria-labelledby="search-budget"
        className="rise flex flex-col gap-1 rounded-3xl bg-card px-5 py-3.5 md:p-7"
        style={{ '--i': 2 } as React.CSSProperties}
      >
        <h2 id="search-budget" className="text-sm text-sub-foreground">
          검토 가능한 금액
        </h2>
        <p className="text-base font-semibold">
          저장한 예산을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
        </p>
      </section>
    )
  }

  if (result.budget === null) {
    return (
      <section
        aria-labelledby="search-budget"
        className="rise flex flex-col gap-1 rounded-3xl bg-card px-5 py-3.5 md:p-7"
        style={{ '--i': 2 } as React.CSSProperties}
      >
        <h2 id="search-budget" className="text-sm text-sub-foreground">
          검토 가능한 금액
        </h2>
        <p className="text-base font-semibold">저장한 예산이 없습니다.</p>
        <Link
          href="/onboarding"
          className="tap-area mt-2 inline-flex items-center gap-0.5 self-start text-sm font-semibold text-primary-soft-foreground"
        >
          예산 계산하기
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </section>
    )
  }

  const { maxPriceManwon, asOf } = result.budget
  if (compact) {
    return (
      <section
        aria-labelledby="search-budget"
        className="flex items-center justify-between gap-3 rounded-2xl bg-card py-2.5 pr-2.5 pl-5"
      >
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 id="search-budget" className="text-sm text-sub-foreground">
            검토 가능한 금액
          </h2>
          <p className="text-lg font-bold tabular-nums">
            {formatManwon(maxPriceManwon)}
          </p>
        </div>
        <Link
          href="/onboarding"
          className={buttonVariants({
            variant: 'outline',
            size: 'sm',
            className: 'text-sm',
          })}
        >
          다시 계산
        </Link>
      </section>
    )
  }
  return (
    <section
      aria-labelledby="search-budget"
      className="rise flex flex-col gap-1 rounded-3xl bg-card px-5 py-3.5 md:p-7"
      style={{ '--i': 2 } as React.CSSProperties}
    >
      <h2 id="search-budget" className="text-sm text-sub-foreground">
        검토 가능한 금액
      </h2>
      <p className="text-3xl font-bold tabular-nums">
        {formatManwon(maxPriceManwon)}
      </p>
      <p className="text-sm text-muted-foreground md:mt-1">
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
