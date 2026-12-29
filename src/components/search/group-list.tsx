import { ChevronDown, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { StateNote } from '@/components/data-state/state-note'
import type { District } from '@/lib/config'
import type { SearchList } from '@/lib/data/search-list'
import {
  LIST_PAGE_SIZE,
  listHref,
  type ListParams,
} from '@/lib/domain/search-list'
import type { SearchFilters, SearchSection } from '@/lib/domain/search-query'
import { GroupCard } from './group-card'

const SECTION_TITLES: Record<SearchSection, string> = {
  priced: '최근 1년 거래가 있는 곳',
  within: '예산 안에 드는 거래가 있는 곳',
  undecided: '면적에 따라 판정이 달라지는 곳',
  over: '예산을 넘는 곳',
  no_price: '최근 1년 유효 거래가 없어 가격이 없는 곳',
}

// 예산을 계산하지 않은 것과 읽지 못한 것은 안내가 다름
export type BudgetState = 'set' | 'unset' | 'failed'

// 예산을 넘는 곳 묶음의 위치
const OVER_ANCHOR = 'over-list'

const linkClass =
  'tap-area inline-flex items-center gap-0.5 font-semibold text-primary-soft-foreground'
const pageLinkClass =
  'pressable inline-flex h-11 items-center rounded-xl bg-card px-4 font-semibold hover:bg-grey-50'

function Summary({
  list,
  filters,
  params,
  hasBudget,
}: {
  list: SearchList
  filters: SearchFilters
  params: ListParams
  hasBudget: boolean
}) {
  const { totals } = list
  const noPrice = totals.no_price ?? 0
  const priced = hasBudget
    ? (totals.within ?? 0) + (totals.undecided ?? 0) + (totals.over ?? 0)
    : (totals.priced ?? 0)
  const over = totals.over ?? 0
  // 예산을 넘는 곳은 예산 안과 판정 미정 뒤에 이어짐
  //   - 1쪽으로 보내면 수백 쪽 뒤에 있어 찾지 못함. 그 묶음이 시작하는 쪽으로 보냄
  const overStartPage =
    Math.floor(
      ((totals.within ?? 0) + (totals.undecided ?? 0)) / LIST_PAGE_SIZE,
    ) + 1

  return (
    <div className="flex flex-col gap-2">
      <details className="group">
        <summary className="tap-area flex cursor-pointer list-none items-center justify-between gap-3 tabular-nums [&::-webkit-details-marker]:hidden">
          <span>
            조건에 맞는 평형{' '}
            <strong className="font-semibold">{priced + noPrice}곳</strong>
          </span>
          <ChevronDown
            aria-hidden
            className="size-4 shrink-0 text-grey-700 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="flex flex-col gap-1 pt-2 text-sub-foreground tabular-nums">
          <p>최근 1년 유효 거래가 없어 가격이 없는 곳 {noPrice}곳</p>
          {hasBudget ? (
            <>
              <p>예산 안에 드는 거래가 있는 곳 {totals.within ?? 0}곳</p>
              {(totals.undecided ?? 0) > 0 ? (
                <p>면적에 따라 달라지는 곳 {totals.undecided}곳</p>
              ) : null}
              <p>예산을 넘는 곳 {over}곳</p>
            </>
          ) : null}
        </div>
      </details>
      {hasBudget && over > 0 ? (
        <Link
          href={
            params.showOver
              ? listHref(filters, { showOver: false, page: 1 })
              : `${listHref(filters, { showOver: true, page: overStartPage })}#${OVER_ANCHOR}`
          }
          className={`self-start ${linkClass}`}
        >
          {params.showOver
            ? '예산을 넘는 곳 숨기기'
            : `예산을 넘는 ${over}곳 보기`}
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      ) : null}
    </div>
  )
}

export function GroupList({
  list,
  filters,
  params,
  districts,
  asOfDate,
  mapMissing = 0,
  budgetState,
}: {
  list: SearchList
  filters: SearchFilters
  params: ListParams
  districts: District[]
  // 확인하지 못했으면 null
  asOfDate: string | null
  // 좌표가 없어 지도에 표시하지 못한 단지 수
  mapMissing?: number
  budgetState: BudgetState
}) {
  const hasBudget = budgetState === 'set'
  const names = new Map(districts.map((d) => [d.code, d.name]))
  const total = Object.entries(list.totals).reduce(
    (acc, [, count]) => acc + (count ?? 0),
    0,
  )

  if (total === 0) {
    return (
      <p className="rounded-3xl bg-card p-5 text-sm text-sub-foreground md:p-7">
        이 조건에 맞는 단지가 없습니다. 구나 면적 조건을 바꿔 보세요.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {list.freshness === 'stale' ? (
        <p className="rounded-2xl bg-primary-soft px-5 py-4 text-sm">
          가격과 거래건수는 지난 갱신 때의 값입니다. 이번 달 갱신이 아직
          반영되지 않았습니다.
        </p>
      ) : null}

      {list.closest ? (
        <section
          aria-labelledby="closest-title"
          className="flex flex-col gap-3 pt-5"
        >
          <h3 id="closest-title" className="text-lg font-bold">
            예산 안에 드는 곳이 없습니다
          </h3>
          <p className="-mt-2 text-sm text-sub-foreground">
            예산과 차이가 가장 작은 {list.closest.length}곳입니다.
          </p>
          <ul className="grid gap-3 md:grid-cols-2">
            {list.closest.map((card) => (
              <GroupCard
                key={`${card.row.aptSeq}-${card.row.groupId}`}
                card={card}
                districtName={names.get(card.row.sggCd) ?? null}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {list.blocks.map((block) => (
        <section
          key={block.section}
          id={block.section === 'over' ? OVER_ANCHOR : undefined}
          className="flex scroll-mt-20 flex-col gap-3 pt-5 first:pt-1"
        >
          <h3 className="text-lg font-bold tabular-nums">
            {SECTION_TITLES[block.section]} {block.total}곳
            {block.startsHere ? null : ' (이어서)'}
          </h3>
          <ul className="grid gap-3 md:grid-cols-2">
            {block.cards.map((card) => (
              <GroupCard
                key={`${card.row.aptSeq}-${card.row.groupId}`}
                card={card}
                districtName={names.get(card.row.sggCd) ?? null}
              />
            ))}
          </ul>
        </section>
      ))}

      {list.pages > 1 ? (
        <nav
          aria-label="목록 쪽 이동"
          className="flex items-center justify-between pt-3 text-sm"
        >
          {list.page > 1 ? (
            <Link
              href={listHref(filters, { ...params, page: list.page - 1 })}
              className={pageLinkClass}
            >
              이전
            </Link>
          ) : (
            <span />
          )}
          <span className="tabular-nums text-muted-foreground">
            {list.page} / {list.pages}
          </span>
          {list.page < list.pages ? (
            <Link
              href={listHref(filters, { ...params, page: list.page + 1 })}
              className={pageLinkClass}
            >
              다음
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}

      {/* 목록을 먼저 보이고 전체 수와 예산 밖 보기는 그 아래 */}
      <div className="mt-3 flex flex-col gap-2 rounded-3xl bg-card px-5 py-4 text-sm md:p-7">
        <Summary
          list={list}
          filters={filters}
          params={params}
          hasBudget={hasBudget}
        />
        {budgetState === 'unset' ? (
          <div className="[&>p]:text-sub-foreground">
            <StateNote state={{ kind: 'budget_unset' }} />
          </div>
        ) : null}
        {budgetState === 'failed' ? (
          <p className="text-sm text-sub-foreground">
            저장한 예산을 불러오지 못해 판정 없이 보입니다.
          </p>
        ) : null}
      </div>
      {/* 화면 끝의 기준과 출처. 본문보다 작고 구분선 아래 */}
      <footer className="mt-6 flex flex-col gap-1 border-t border-grey-300 px-1 pt-4 text-[0.6875rem] leading-relaxed text-muted-foreground tabular-nums">
        <p>
          {asOfDate
            ? `데이터 기준 ${asOfDate}`
            : '데이터 기준일을 확인하지 못했습니다'}
        </p>
        {mapMissing > 0 ? (
          <p>위치 정보 미확인 {mapMissing}곳은 지도에 없습니다.</p>
        ) : null}
        {hasBudget ? (
          <>
            <p>
              판정은 집값에 취득세, 지방교육세, 농어촌특별세, 중개보수 상한을
              더한 금액을 예산과 비교한 결과입니다.
            </p>
            <p>1주택 취득 기준입니다.</p>
            <p>
              중개보수는 조례 상한 기준입니다. 실제 금액은 협의로 정해집니다
              (부가세 별도)
            </p>
            <p>생애최초 취득세 감면은 반영하지 않았습니다.</p>
          </>
        ) : null}
      </footer>
    </div>
  )
}
