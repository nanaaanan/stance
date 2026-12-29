import Link from 'next/link'
import type { ReactNode } from 'react'
import { FactBadge } from '@/components/data-state/fact-badge'
import { MissingValue } from '@/components/data-state/missing-value'
import { StateNote } from '@/components/data-state/state-note'
import type { ListCard } from '@/lib/data/search-list'
import { describeVerdict } from '@/lib/domain/affordability'
import { formatManwon } from '@/lib/domain/budget-input'
import { detailHref } from '@/lib/domain/complex-detail'
import { listHref, thinSampleMessage } from '@/lib/domain/search-list'
import { BAND_NAMES } from './band-names'
import { VerdictBadge } from './verdict-badge'

function priceRange(min: number, max: number): string {
  return min === max
    ? formatManwon(min)
    : `${formatManwon(min)} ~ ${formatManwon(max)}`
}

export function GroupCard({
  card,
  districtName,
  titleAs: Title = 'h4',
  children,
}: {
  card: ListCard
  districtName: string | null
  // 카드를 감싼 구역의 제목 바로 아래 단계
  titleAs?: 'h3' | 'h4'
  children?: ReactNode
}) {
  const { row, verdict, alternatives } = card
  const hasPrice =
    row.validCount !== null &&
    row.validCount > 0 &&
    row.minPriceManwon !== null &&
    row.maxPriceManwon !== null
  const thin = thinSampleMessage(row.validCount)

  return (
    <li className="pressable relative flex flex-col gap-2 rounded-3xl bg-card p-5 hover:bg-grey-50">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Title className="truncate text-base font-bold">
            {/* 단지 이름 링크의 누름 영역을 카드 전체로 확장
                - 카드 안의 다른 링크는 z-10으로 그 위에 둘 것 */}
            <Link
              href={detailHref(row.aptSeq, { tab: row.groupId, pages: 1 })}
              className="underline-offset-4 after:absolute after:inset-0 hover:underline"
            >
              {row.aptName}
            </Link>
          </Title>
          <p className="text-sm text-sub-foreground">
            {districtName ?? row.sggCd}
            {row.groupLabel !== null ? `, 전용 ${row.groupLabel}㎡` : null}
          </p>
        </div>
        {hasPrice && verdict ? <VerdictBadge verdict={verdict} /> : null}
        {!hasPrice && row.groupId !== null ? (
          <FactBadge>최근 거래 없음</FactBadge>
        ) : null}
      </div>

      {row.groupId === null ? (
        <MissingValue reason="이 단지의 거래를 평형으로 묶지 못해 가격을 계산하지 못했습니다." />
      ) : hasPrice ? (
        <>
          <p className="mt-1 text-lg font-bold tabular-nums">
            {priceRange(row.minPriceManwon!, row.maxPriceManwon!)}
          </p>
          <p className="text-sm text-muted-foreground tabular-nums">
            최근 1년 유효 거래 {row.validCount}건
          </p>
        </>
      ) : (
        <StateNote
          state={{ kind: 'no_recent_trade', lastValidYm: row.lastValidYm }}
        />
      )}

      {hasPrice && verdict ? (
        <p className="text-sm text-sub-foreground">
          {describeVerdict(verdict).message}
        </p>
      ) : null}

      {hasPrice && thin ? (
        <div className="flex flex-col gap-1 text-sm text-muted-foreground">
          <p>{thin}</p>
          <StateNote state={{ kind: 'count_pending' }} />
          {alternatives ? (
            <p>
              같은 구, 같은 면적 구간에서 예산 안에 드는 곳이{' '}
              <span className="tabular-nums">{alternatives.count}</span>곳
              {verdict?.kind === 'comfortable' || verdict?.kind === 'partial'
                ? ' 더'
                : ''}{' '}
              있습니다.{' '}
              <Link
                href={listHref(
                  {
                    sggCd: alternatives.sggCd,
                    areaBand: alternatives.areaBand,
                  },
                  { showOver: false, page: 1 },
                )}
                aria-label={`${districtName ?? row.sggCd} ${BAND_NAMES[alternatives.areaBand]} 예산 안 목록 보기`}
                className="tap-area z-10 font-semibold text-primary-soft-foreground underline underline-offset-4"
              >
                보기
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      {row.excludedDirect !== null && row.excludedDirect > 0 ? (
        <StateNote
          state={{ kind: 'direct_excluded', count: row.excludedDirect }}
        />
      ) : null}

      {/* 카드 전체를 덮은 단지 링크 위로 올림 */}
      {children ? <div className="relative z-10">{children}</div> : null}
    </li>
  )
}
