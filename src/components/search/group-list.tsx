import Link from 'next/link'
import { StateNote } from '@/components/data-state/state-note'
import type { District } from '@/lib/config'
import type { SearchList } from '@/lib/data/search-list'
import { listHref, type ListParams } from '@/lib/domain/search-list'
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

const linkClass = 'tap-area font-medium underline underline-offset-4'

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

  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="tabular-nums">
        조건에 맞는 평형 {priced + noPrice}곳 가운데 {noPrice}곳은 최근 1년 유효
        거래가 없어 가격이 없습니다.
      </p>
      {hasBudget ? (
        <p className="tabular-nums text-muted-foreground">
          예산 안에 드는 거래가 있는 곳 {totals.within ?? 0}곳, 예산을 넘는 곳{' '}
          {over}곳
          {(totals.undecided ?? 0) > 0
            ? `, 면적에 따라 달라지는 곳 ${totals.undecided}곳`
            : null}
        </p>
      ) : null}
      {hasBudget && over > 0 ? (
        <Link
          href={listHref(filters, { showOver: !params.showOver, page: 1 })}
          className={`self-start ${linkClass}`}
        >
          {params.showOver
            ? '예산을 넘는 곳 숨기기'
            : `예산을 넘는 ${over}곳 보기`}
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
  budgetState,
}: {
  list: SearchList
  filters: SearchFilters
  params: ListParams
  districts: District[]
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
      <p className="text-sm text-muted-foreground">
        이 조건에 맞는 단지가 없습니다. 구나 면적 조건을 바꿔 보세요.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <Summary
        list={list}
        filters={filters}
        params={params}
        hasBudget={hasBudget}
      />
      {budgetState === 'unset' ? (
        <StateNote state={{ kind: 'budget_unset' }} />
      ) : null}
      {budgetState === 'failed' ? (
        <p className="text-sm text-muted-foreground">
          저장한 예산을 불러오지 못해 판정 없이 보입니다.
        </p>
      ) : null}
      {list.freshness === 'stale' ? (
        <p className="rounded-md bg-muted px-3 py-2 text-sm">
          가격과 거래건수는 지난 갱신 때의 값입니다. 이번 달 갱신이 아직
          반영되지 않았습니다.
        </p>
      ) : null}

      {list.closest ? (
        <section
          aria-labelledby="closest-title"
          className="flex flex-col gap-3"
        >
          <h3 id="closest-title" className="text-base font-semibold">
            예산 안에 드는 곳이 없습니다
          </h3>
          <p className="text-sm text-muted-foreground">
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
        <section key={block.section} className="flex flex-col gap-3">
          <h3 className="text-base font-semibold tabular-nums">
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
          className="flex items-center justify-between text-sm"
        >
          {list.page > 1 ? (
            <Link
              href={listHref(filters, { ...params, page: list.page - 1 })}
              className={linkClass}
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
              className={linkClass}
            >
              다음
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}

      {hasBudget ? (
        <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
          <li>
            판정은 집값에 취득세, 지방교육세, 농어촌특별세, 중개보수 상한을 더한
            금액을 예산과 비교한 결과입니다.
          </li>
          <li>1주택 취득 기준입니다.</li>
          <li>
            중개보수는 조례 상한 기준입니다. 실제 금액은 협의로 정해집니다
            (부가세 별도)
          </li>
          <li>생애최초 취득세 감면은 반영하지 않았습니다.</li>
        </ul>
      ) : null}
    </div>
  )
}
