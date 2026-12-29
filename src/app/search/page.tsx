import type { Metadata } from 'next'
import { connection } from 'next/server'
import { BudgetSummary } from '@/components/search/budget-summary'
import { ComplexMap, type MapPoint } from '@/components/search/complex-map'
import { GroupList } from '@/components/search/group-list'
import { SearchFilter } from '@/components/search/search-filter'
import { SaveFirstNotice } from '@/components/search/save-first-notice'
import { SearchSplit } from '@/components/search/search-split'
import { ViewpointBanner } from '@/components/search/viewpoint-banner'
import { config, districts } from '@/lib/config'
import { readSessionBudget } from '@/lib/data/session-budget'
import {
  loadDataAsOf,
  loadSearchList,
  type SearchListResult,
} from '@/lib/data/search-list'
import { formatAsOfDate, parseListParams } from '@/lib/domain/search-list'
import { parseSearchFilters } from '@/lib/domain/search-query'
import { createPublicClient } from '@/lib/supabase/public'
import { KAKAO_MAP_KEY } from '@/lib/kakao-map'
import { getComplexCoords } from '@/lib/data/search'
import { detailHref } from '@/lib/domain/complex-detail'

export const metadata: Metadata = {
  title: '검색 | stance',
}

// 목록은 공개 데이터라 쿠키 없는 클라이언트로 읽음
//   - 세션 클라이언트로 읽으면 깨진 토큰이 요청에 실려 공개 조회까지 거절됨
//   - 예산 읽기가 실패해도 판정 없이 목록은 보임
async function loadList(
  query: Parameters<typeof loadSearchList>[1],
): Promise<SearchListResult> {
  try {
    return await loadSearchList(
      createPublicClient(),
      query,
      config.regulation.cost,
    )
  } catch (error) {
    console.error(
      '목록 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return { ok: false, code: 'exception' }
  }
}

// 지도 표시에 쓰는 짧은 가격. 6억 5500만원은 6.55억
//   - 백만원 단위까지 그대로. 반올림하지 않음
function pinPrice(manwon: number): string {
  if (manwon < 10000) return `${manwon}만`
  return `${Number((Math.floor(manwon / 100) / 100).toFixed(2))}억`
}

const DISTRICT_CODES = districts.map((district) => district.code)

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  // 요청 때 그리는 화면임을 먼저 알림
  //   - 빌드 때의 미리 그리기는 cookies()에서 예외를 던져 멈추는 방식
  //   - 그 예외가 아래 try에 잡히면 읽기 실패로 기록됨
  await connection()
  const raw = await searchParams
  const filters = parseSearchFilters(raw, DISTRICT_CODES)
  const params = parseListParams(raw)

  const budget = await readSessionBudget()
  if (!budget.ok) console.error('예산 읽기 실패:', budget.code)
  const budgetManwon =
    budget.ok && budget.budget ? budget.budget.maxPriceManwon : null

  const [list, asOf] = await Promise.all([
    loadList({ budgetManwon, filters, params, now: new Date() }),
    loadDataAsOf(),
  ])
  if (!list.ok) console.error('목록 읽기 실패:', list.code)
  const asOfDate = asOf.ok ? formatAsOfDate(asOf.asOf) : null

  // 지도에는 지금 쪽의 단지만 올림. 한 단지에 평형이 여럿이면 먼저 나온 줄 하나
  const showMap = KAKAO_MAP_KEY !== '' && list.ok
  const mapCards = !list.ok
    ? []
    : [
        ...list.list.blocks.flatMap((block) =>
          block.cards.map((card) => ({
            card,
            within: budgetManwon === null ? null : block.section === 'within',
          })),
        ),
        ...(list.list.closest ?? []).map((card) => ({
          card,
          within: false as boolean | null,
        })),
      ]
  const firstByComplex = new Map(
    [...mapCards].reverse().map((entry) => [entry.card.row.aptSeq, entry]),
  )
  const coords = showMap
    ? await getComplexCoords(createPublicClient(), [...firstByComplex.keys()])
    : []
  const mapPoints: MapPoint[] = coords.flatMap((coord) => {
    const entry = firstByComplex.get(coord.aptSeq)
    if (!entry) return []
    const { row } = entry.card
    return [
      {
        key: coord.aptSeq,
        name: row.aptName,
        lat: coord.lat,
        lon: coord.lon,
        href: detailHref(row.aptSeq, { tab: row.groupId, pages: 1 }),
        price:
          row.minPriceManwon === null ? null : pinPrice(row.minPriceManwon),
        within: entry.within,
      },
    ]
  })

  const filter = (
    <SearchFilter
      districts={districts}
      filters={filters}
      showOver={params.showOver}
      split={showMap}
    />
  )
  const listSection = (
    <section aria-labelledby="search-list" className="flex flex-col gap-3">
      <h2 id="search-list" className="sr-only">
        단지와 평형
      </h2>
      {list.ok ? (
        <GroupList
          list={list.list}
          filters={filters}
          params={{ ...params, page: list.list.page }}
          districts={districts}
          asOfDate={asOfDate}
          mapMissing={showMap ? firstByComplex.size - mapPoints.length : 0}
          budgetState={
            !budget.ok ? 'failed' : budgetManwon === null ? 'unset' : 'set'
          }
        />
      ) : (
        <p className="rounded-3xl bg-card p-5 text-sm md:p-7">
          목록을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
        </p>
      )}
    </section>
  )
  const notice = raw.notice === 'save-first' ? <SaveFirstNotice /> : null

  if (showMap) {
    return (
      <div className="bg-surface">
        {notice}
        <SearchSplit
          filter={filter}
          map={<ComplexMap points={mapPoints} />}
          panel={
            // 패널은 폰 폭이라 넓은 화면에서도 목록을 한 줄로 둠
            <div className="flex w-full flex-col gap-3 px-5 pt-4 pb-10 md:px-8 [&_ul]:grid-cols-1">
              <h1 className="sr-only">검색</h1>
              <ViewpointBanner />
              <BudgetSummary result={budget} compact />
              {listSection}
            </div>
          }
        />
      </div>
    )
  }

  return (
    <div className="bg-surface">
      {notice}
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-5 pt-5 pb-12 md:pt-10 md:pb-16">
        <ViewpointBanner />
        <h1 className="rise text-2xl font-bold">검색</h1>
        <BudgetSummary result={budget} />
        <div
          className="rise flex flex-col gap-3 md:grid md:grid-cols-[17rem_minmax(0,1fr)] md:gap-6 md:pt-5"
          style={{ '--i': 3 } as React.CSSProperties}
        >
          {filter}
          {listSection}
        </div>
      </div>
    </div>
  )
}
