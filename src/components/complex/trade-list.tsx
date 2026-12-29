import Link from 'next/link'
import type { ReactNode } from 'react'
import { FactBadge } from '@/components/data-state/fact-badge'
import { buttonVariants } from '@/components/ui/button'
import type { TradeRow } from '@/lib/data/complex'
import { formatManwon } from '@/lib/domain/budget-input'
import {
  detailHref,
  formatArea,
  formatDealDate,
  formatFloor,
  isReportPending,
  MAX_TRADE_PAGES,
  tabName,
  tradeMark,
  TRADE_PAGE_SIZE,
  type AreaTab,
  type TradeMark,
} from '@/lib/domain/complex-detail'
import { describeDataState } from '@/lib/domain/data-state'
import { cn } from '@/lib/utils'

const MARK_BADGES: Record<TradeMark, string> = {
  cancelled: '해제',
  partly_cancelled: '일부 해제',
  direct: '직거래 제외',
}

// 표시가 붙은 이유를 그 줄에서 밝힘
//   - 직거래는 배지의 글자가 이유라 문장을 덧붙이지 않음
const MARK_NOTES: Record<TradeMark, string | null> = {
  cancelled: describeDataState({ kind: 'cancelled' }).message,
  partly_cancelled:
    '같은 조건으로 신고된 거래 가운데 일부가 해제되어 시세 판정에서 제외했습니다.',
  direct: null,
}

function TradeItem({ trade, pending }: { trade: TradeRow; pending: boolean }) {
  const mark = tradeMark(trade.flags)
  const note = mark === null ? null : MARK_NOTES[mark]
  // 시세에 들어가지 않은 거래의 금액은 흐리게
  const counted = mark === null

  return (
    <li className="flex flex-col gap-1.5 py-4 first:pt-0">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="flex flex-wrap gap-x-1 text-sm text-sub-foreground tabular-nums">
            <span className="w-full sm:w-auto">
              {formatDealDate(trade.dealDate)},
            </span>
            <span>전용 {formatArea(trade.areaM2)},</span>
            <span>
              {formatFloor(trade.floor)}
              {trade.tradeCount > 1 ? ',' : null}
            </span>
            {trade.tradeCount > 1 ? (
              <span>같은 조건 {trade.tradeCount}건</span>
            ) : null}
          </p>
          {mark !== null || pending ? (
            <div className="flex flex-wrap gap-1">
              {mark !== null ? (
                <FactBadge>{MARK_BADGES[mark]}</FactBadge>
              ) : null}
              {pending ? <FactBadge>신고 기한 안</FactBadge> : null}
            </div>
          ) : null}
        </div>
        <p
          className={cn(
            'shrink-0 text-base font-bold tabular-nums',
            !counted && 'font-normal text-muted-foreground',
            mark === 'cancelled' && 'line-through',
          )}
        >
          {formatManwon(trade.amountManwon)}
        </p>
      </div>
      {note !== null ? (
        <p className="text-xs text-muted-foreground">{note}</p>
      ) : null}
    </li>
  )
}

export function TradeList({
  aptSeq,
  tabs,
  active,
  trades,
  total,
  pages,
  asOf,
  reportDeadlineDays,
  summary,
  actions,
}: {
  aptSeq: string
  tabs: AreaTab[]
  // 면적 정보가 없는 단지는 null
  //   - 탭 없이 전체를 보임
  active: AreaTab | null
  trades: TradeRow[]
  total: number
  pages: number
  asOf: string | null
  // 기한을 모르면 null
  //   - 신고 기한 표시를 하지 않음
  reportDeadlineDays: number | null
  // 고른 평형의 요약
  //   - 탭 바로 아래에 두어 어느 평형의 값인지 알게 함
  summary?: ReactNode
  actions?: ReactNode
}) {
  const ungrouped = active?.kind === 'ungrouped'
  const hasHead = tabs.length > 1 || ungrouped || !!actions || !!summary
  return (
    <div className="flex flex-col gap-3">
      {hasHead ? (
        <div className="flex flex-col gap-5 rounded-3xl bg-card p-5 md:p-7">
          {tabs.length > 1 ? (
            <nav aria-label="평형" className="flex flex-wrap gap-2">
              {tabs.map((tab) => {
                const current = tab.id === active?.id
                return (
                  <Link
                    key={tab.id}
                    href={detailHref(aptSeq, { tab: tab.id, pages: 1 })}
                    aria-current={current ? 'page' : undefined}
                    // 탭을 바꿔도 보던 자리에 머묾
                    scroll={false}
                    className={cn(
                      'pressable inline-flex h-11 items-center rounded-xl px-4 text-sm tabular-nums',
                      current
                        ? 'bg-primary-soft font-bold text-primary-soft-foreground'
                        : 'bg-muted font-medium text-sub-foreground hover:bg-grey-200',
                    )}
                  >
                    {tabName(tab)}
                  </Link>
                )
              })}
            </nav>
          ) : null}

          {ungrouped ? (
            <p className="text-sm text-sub-foreground">
              어느 평형으로도 묶지 못한 면적의 거래입니다.
            </p>
          ) : null}

          {actions}

          {summary}
        </div>
      ) : null}

      <div className="flex flex-col gap-4 rounded-3xl bg-card p-5 md:p-7">
        {total === 0 ? (
          <p className="text-sm text-sub-foreground">
            수집한 기간에 신고된 매매 거래가 없습니다.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {trades.map((trade) => (
                <TradeItem
                  key={trade.id}
                  trade={trade}
                  pending={
                    reportDeadlineDays !== null &&
                    isReportPending(trade.dealDate, asOf, reportDeadlineDays)
                  }
                />
              ))}
            </ul>
            <div className="flex flex-col gap-3">
              {trades.length >= total ? null : pages >= MAX_TRADE_PAGES ? (
                <p className="text-sm text-muted-foreground">
                  최근 {MAX_TRADE_PAGES * TRADE_PAGE_SIZE}개까지 보입니다.
                </p>
              ) : (
                <Link
                  href={detailHref(aptSeq, {
                    tab: active?.id ?? null,
                    pages: pages + 1,
                  })}
                  scroll={false}
                  className={cn(
                    buttonVariants({ variant: 'outline' }),
                    'w-full',
                  )}
                >
                  더 보기
                </Link>
              )}
              {/* 건이라고 쓰지 말 것
                    - 한 줄에 같은 조건의 거래 여러 건이 들어 있을 수 있음 */}
              <p className="text-center text-xs text-muted-foreground tabular-nums">
                신고 내역 {total}개 중 {trades.length}개
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
