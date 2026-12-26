import Link from 'next/link'
import { FactBadge } from '@/components/data-state/fact-badge'
import { StateNote } from '@/components/data-state/state-note'
import { BAND_NAMES } from '@/components/search/band-names'
import { VerdictBadge } from '@/components/search/verdict-badge'
import { describeVerdict } from '@/lib/domain/affordability'
import { formatManwon } from '@/lib/domain/budget-input'
import {
  budgetSentences,
  lowFloorNotes,
  noTradeSentences,
  type GroupSummary,
  type ThinNote,
} from '@/lib/domain/complex-indicators'
import { listHref } from '@/lib/domain/search-list'
import type { AreaBand } from '@/lib/domain/search-query'
import { LensNote } from './lens'

export type BudgetState =
  { state: 'set'; manwon: number } | { state: 'unset' } | { state: 'failed' }

export type Alternatives = {
  count: number
  // 이 평형이 예산 안 묶음에 들어 count에서 빠졌는지
  selfExcluded: boolean
  sggCd: string
  districtName: string
  areaBand: AreaBand
}

function priceRange(min: number, max: number): string {
  return min === max
    ? formatManwon(min)
    : `${formatManwon(min)} ~ ${formatManwon(max)}`
}

// 평형 하나의 최근 1년 요약과 예산 기준 문장
export function GroupSummaryView({
  summary,
  budget,
  thin,
  alternatives,
}: {
  summary: GroupSummary
  budget: BudgetState
  thin: ThinNote | null
  alternatives: Alternatives | null
}) {
  if (summary.kind === 'no_trade') {
    return (
      <div className="flex flex-col gap-2 rounded-lg border p-4">
        <div>
          <FactBadge>
            {summary.excludedCount > 0 || summary.afterWindowCount > 0
              ? '유효 거래 없음'
              : '최근 거래 없음'}
          </FactBadge>
        </div>
        <div className="flex flex-col gap-1 text-sm text-muted-foreground tabular-nums">
          {noTradeSentences(summary).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
    )
  }

  const { fit } = summary
  const lowFloor = lowFloorNotes(summary)
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <p className="text-lg font-semibold tabular-nums">
            {priceRange(summary.minPriceManwon, summary.maxPriceManwon)}
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">
            최근 1년 유효 거래 {summary.validCount}건
          </p>
        </div>
        {fit !== null ? <VerdictBadge verdict={fit.verdict} /> : null}
      </div>

      {budget.state === 'set' && fit !== null ? (
        <div className="flex flex-col gap-1 text-sm tabular-nums">
          {budgetSentences(summary, budget.manwon).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {fit.verdict.kind === 'over' ? (
            <p>{describeVerdict(fit.verdict).message}</p>
          ) : null}
          {lowFloor !== null ? <LensNote notes={lowFloor} /> : null}
        </div>
      ) : budget.state === 'unset' ? (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <StateNote state={{ kind: 'budget_unset' }} />
          <Link
            href="/onboarding"
            className="tap-area text-sm font-medium underline underline-offset-4"
          >
            예산 계산하기
          </Link>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          저장한 예산을 불러오지 못해 예산 판정을 하지 않았습니다.
        </p>
      )}

      {thin !== null ? (
        <div className="flex flex-col gap-1 text-sm text-muted-foreground">
          <p>{thin.message}</p>
          {alternatives !== null ? (
            <p>
              같은 구, 같은 면적 구간에서 예산 안에 드는 곳이{' '}
              <span className="tabular-nums">{alternatives.count}</span>곳
              {alternatives.selfExcluded ? ' 더' : ''} 있습니다.{' '}
              <Link
                href={listHref(
                  {
                    sggCd: alternatives.sggCd,
                    areaBand: alternatives.areaBand,
                  },
                  { showOver: false, page: 1 },
                )}
                aria-label={`${alternatives.districtName} ${BAND_NAMES[alternatives.areaBand]} 예산 안 목록 보기`}
                className="text-foreground underline underline-offset-4"
              >
                보기
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
