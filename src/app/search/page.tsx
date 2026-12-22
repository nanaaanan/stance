import type { Metadata } from 'next'
import { connection } from 'next/server'
import { BudgetSummary } from '@/components/search/budget-summary'
import { GroupList } from '@/components/search/group-list'
import { SearchFilter } from '@/components/search/search-filter'
import { ViewpointBanner } from '@/components/search/viewpoint-banner'
import { config, districts } from '@/lib/config'
import { readBudget, type ReadBudgetResult } from '@/lib/data/budget'
import {
  loadDataAsOf,
  loadSearchList,
  type SearchListResult,
} from '@/lib/data/search-list'
import { formatAsOfDate, parseListParams } from '@/lib/domain/search-list'
import { parseSearchFilters } from '@/lib/domain/search-query'
import { createPublicClient } from '@/lib/supabase/public'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: '검색 | stance',
}

// 첫 방문의 첫 요청에는 세션 쿠키가 없음
//   - 익명 세션은 브라우저에서 발급되어 다음 요청부터 실림
//   - 세션이 없으면 저장한 예산도 없으므로 없음으로 읽음
//   - 세션 확인의 오류는 없음으로 읽지 말 것
//     - 토큰 갱신이 통신 문제로 실패해도 오류가 옴
//     - 없음으로 읽으면 예산이 있는 사람에게 계산하라고 안내함
async function loadBudget(): Promise<ReadBudgetResult> {
  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error) return { ok: false, code: 'auth' }
    if (!userId) return { ok: true, budget: null }
    return await readBudget(supabase, userId)
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '예산 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return { ok: false, code: 'exception' }
  }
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

  const budget = await loadBudget()
  if (!budget.ok) console.error('예산 읽기 실패:', budget.code)
  const budgetManwon =
    budget.ok && budget.budget ? budget.budget.maxPriceManwon : null

  const [list, asOf] = await Promise.all([
    loadList({ budgetManwon, filters, params, now: new Date() }),
    loadDataAsOf(),
  ])
  if (!list.ok) console.error('목록 읽기 실패:', list.code)
  const asOfDate = asOf.ok ? formatAsOfDate(asOf.asOf) : null

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 md:py-10">
      <h1 className="text-2xl font-bold">검색</h1>
      <ViewpointBanner />
      <BudgetSummary result={budget} />
      <div className="flex flex-col gap-4 md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8">
        <SearchFilter
          districts={districts}
          filters={filters}
          showOver={params.showOver}
        />
        <section aria-labelledby="search-list" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="search-list" className="text-lg font-semibold">
              단지와 평형
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {asOfDate
                ? `데이터 기준 ${asOfDate}`
                : '데이터 기준일을 확인하지 못했습니다'}
            </p>
          </div>
          {list.ok ? (
            <GroupList
              list={list.list}
              filters={filters}
              params={{ ...params, page: list.list.page }}
              districts={districts}
              budgetState={
                !budget.ok ? 'failed' : budgetManwon === null ? 'unset' : 'set'
              }
            />
          ) : (
            <p className="text-sm">
              목록을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
