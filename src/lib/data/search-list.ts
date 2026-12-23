import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { unstable_cache } from 'next/cache'
import {
  closestOver,
  judgeAffordability,
  priceCeilings,
  type Verdict,
} from '@/lib/domain/affordability'
import type { CostPolicy } from '@/lib/domain/cost'
import {
  alternativeCount,
  CLOSEST_COUNT,
  LIST_PAGE_SIZE,
  PREVIEW_COUNT,
  listSequence,
  pageCount,
  planPage,
  thinSampleMessage,
  type DistrictFloor,
  type ListParams,
  type SectionTotal,
} from '@/lib/domain/search-list'
import {
  bandOfArea,
  statsFreshness,
  type AreaBand,
  type PriceCeilings,
  type SearchFilters,
  type SearchSection,
  type SectionRequest,
  type StatsFreshness,
} from '@/lib/domain/search-query'
import { createPublicClient } from '@/lib/supabase/public'
import type { Database } from '@/types/database.types'
import {
  countGroups,
  getDataAsOf,
  getFloorPrice,
  searchGroups,
  type SearchGroupRow,
} from './search'

export type AlternativeLink = {
  count: number
  sggCd: string
  areaBand: AreaBand
}

export type ListCard = {
  row: SearchGroupRow
  // 예산이 없으면 null
  verdict: Verdict | null
  alternatives: AlternativeLink | null
}

export type ListBlock = {
  section: SearchSection
  total: number
  // 이 쪽에서 묶음이 시작하면 true
  //   - 이어지는 쪽의 제목에는 이어짐을 표시
  startsHere: boolean
  cards: ListCard[]
}

export type SearchList = {
  totals: Partial<Record<SearchSection, number>>
  blocks: ListBlock[]
  // 예산 안에 드는 곳이 없을 때만
  closest: ListCard[] | null
  page: number
  pages: number
  // 이 쪽에 통계가 있는 행이 없으면 null
  freshness: StatsFreshness | null
}

export type SearchListResult =
  { ok: true; list: SearchList } | { ok: false; code: string }

function requestFor(
  section: SearchSection,
  ceilings: PriceCeilings | null,
): SectionRequest | null {
  if (section === 'priced' || section === 'no_price') return { section }
  return ceilings === null ? null : { section, ceilings }
}

// 한 쪽의 목록
//   - 건수를 먼저 세고 그 건수로 묶음마다 읽을 범위를 정함
//   - 판정은 여기서 붙임
//     - 조회의 묶음은 최저가만 보므로 여유와 일부 가능을 가르지 못함
export async function loadSearchList(
  supabase: SupabaseClient<Database>,
  query: {
    budgetManwon: number | null
    filters: SearchFilters
    params: ListParams
    now: Date
  },
  policy: CostPolicy,
): Promise<SearchListResult> {
  const { budgetManwon, filters, params } = query
  const ceilings =
    budgetManwon === null ? null : priceCeilings(budgetManwon, policy)

  const counted: SearchSection[] =
    ceilings === null
      ? ['priced', 'no_price']
      : ['within', 'undecided', 'over', 'no_price']
  const totals: Partial<Record<SearchSection, number>> = {}
  const counts = await Promise.all(
    counted.map(async (section) => {
      const request = requestFor(section, ceilings)
      if (request === null) return { ok: false as const, code: 'no_ceilings' }
      return countGroups(supabase, { request, filters })
    }),
  )
  for (const [index, result] of counts.entries()) {
    if (!result.ok) return { ok: false, code: result.code }
    totals[counted[index]] = result.total
  }

  // 예산 안에 드는 곳이 없으면 빈 목록 대신 차이가 작은 곳을 보임
  const nothingWithin =
    ceilings !== null &&
    (totals.within ?? 0) + (totals.undecided ?? 0) === 0 &&
    (totals.over ?? 0) > 0

  const sequence: SectionTotal[] = listSequence({
    hasBudget: ceilings !== null,
    showOver: params.showOver,
  }).map((section) => ({ section, total: totals[section] ?? 0 }))
  const pages = pageCount(sequence, LIST_PAGE_SIZE)
  const page = Math.min(params.page, pages)

  const slices = planPage(sequence, page, LIST_PAGE_SIZE)
  const fetched = await Promise.all(
    slices.map(async (slice) => {
      const request = requestFor(slice.section, ceilings)
      if (request === null) return { ok: false as const, code: 'no_ceilings' }
      return searchGroups(supabase, {
        request,
        filters,
        limit: slice.limit,
        offset: slice.offset,
      })
    }),
  )

  const judge = (row: SearchGroupRow): Verdict | null =>
    budgetManwon === null
      ? null
      : judgeAffordability(
          {
            budgetManwon,
            validCount: row.validCount,
            minPriceManwon: row.minPriceManwon,
            maxPriceManwon: row.maxPriceManwon,
            minAreaM2: row.minAreaM2,
            maxAreaM2: row.maxAreaM2,
          },
          policy,
        )

  const blocks: ListBlock[] = []
  for (const [index, result] of fetched.entries()) {
    if (!result.ok) return { ok: false, code: result.code }
    const slice = slices[index]
    blocks.push({
      section: slice.section,
      total: totals[slice.section] ?? 0,
      startsHere: slice.offset === 0,
      cards: result.rows.map((row) => ({
        row,
        verdict: judge(row),
        alternatives: null,
      })),
    })
  }

  let closest: ListCard[] | null = null
  if (nothingWithin && !params.showOver && page === 1 && ceilings !== null) {
    // 갈래마다 최저가 순으로 받아 실제 총액의 차이로 다시 줄 세움
    //   - 넓은 면적은 세금이 더 붙어 최저가 순서와 차이 순서가 다름
    const branches = await Promise.all(
      (['fromUpToBoundary', 'aboveBoundary'] as const).map((branch) =>
        searchGroups(supabase, {
          request: { section: 'over', ceilings, branch },
          filters,
          limit: CLOSEST_COUNT,
          offset: 0,
        }),
      ),
    )
    const candidates: { verdict: Verdict; value: ListCard }[] = []
    for (const result of branches) {
      if (!result.ok) return { ok: false, code: result.code }
      for (const row of result.rows) {
        const verdict = judge(row)
        if (verdict === null) continue
        candidates.push({
          verdict,
          value: { row, verdict, alternatives: null },
        })
      }
    }
    closest = closestOver(candidates, CLOSEST_COUNT)
  }

  if (ceilings !== null) {
    await attachAlternatives(supabase, {
      blocks,
      ceilings,
      filters,
      withinTotal: totals.within ?? 0,
    })
  }

  const windowEnd = [
    ...(closest ?? []),
    ...blocks.flatMap((b) => b.cards),
  ].find((card) => card.row.statsWindowEndYm !== null)
  return {
    ok: true,
    list: {
      totals,
      blocks,
      closest,
      page,
      pages,
      freshness: windowEnd
        ? statsFreshness(windowEnd.row.statsWindowEndYm, query.now)
        : null,
    },
  }
}

// 거래가 한두 건뿐인 카드에 같은 구, 같은 면적 구간의 예산 안 건수를 붙임
//   - 같은 조건은 한번만 셈
//   - 지금 필터가 그 조건과 같으면 이미 센 값을 씀
//   - 세지 못한 조건의 카드에는 안내를 붙이지 않음
//     - 덧붙이는 정보의 실패로 읽어 둔 목록을 버리지 않음
async function attachAlternatives(
  supabase: SupabaseClient<Database>,
  input: {
    blocks: ListBlock[]
    ceilings: PriceCeilings
    filters: SearchFilters
    withinTotal: number
  },
): Promise<void> {
  const targets: { card: ListCard; section: SearchSection; key: string }[] = []
  const conditions = new Map<string, { sggCd: string; areaBand: AreaBand }>()
  for (const block of input.blocks) {
    for (const card of block.cards) {
      if (thinSampleMessage(card.row.validCount) === null) continue
      const areaBand = bandOfArea(card.row.minAreaM2)
      if (areaBand === null) continue
      const key = `${card.row.sggCd}|${areaBand}`
      conditions.set(key, { sggCd: card.row.sggCd, areaBand })
      targets.push({ card, section: block.section, key })
    }
  }

  const withinCounts = new Map<string, number>()
  const results = await Promise.all(
    [...conditions.entries()].map(async ([key, condition]) => {
      if (
        input.filters.sggCd === condition.sggCd &&
        input.filters.areaBand === condition.areaBand
      ) {
        return { key, result: { ok: true as const, total: input.withinTotal } }
      }
      const result = await countGroups(supabase, {
        request: { section: 'within', ceilings: input.ceilings },
        filters: condition,
      })
      return { key, result }
    }),
  )
  for (const { key, result } of results) {
    if (result.ok) withinCounts.set(key, result.total)
    else console.error('대안 개수 읽기 실패:', result.code)
  }

  for (const { card, section, key } of targets) {
    const condition = conditions.get(key)
    const withinCount = withinCounts.get(key)
    if (condition === undefined || withinCount === undefined) continue
    const count = alternativeCount(withinCount, section === 'within')
    if (count !== null) card.alternatives = { count, ...condition }
  }
}

const AS_OF_REVALIDATE_SECONDS = 3600

// 데이터 기준 시각
//   - 수집은 하루 한번이라 한 시간 묵은 값이어도 날짜가 같음
//   - 읽기 실패는 캐시에 남기지 않도록 예외로 바꿔 던짐
const cachedDataAsOf = unstable_cache(
  async () => {
    const result = await getDataAsOf(createPublicClient())
    if (!result.ok) throw new Error(`data_as_of:${result.code}`)
    return result.asOf
  },
  // 읽는 곳이 바뀌면 이름도 바꿀 것
  //   - 캐시는 배포를 넘어 남음
  ['data-as-of-table'],
  { revalidate: AS_OF_REVALIDATE_SECONDS },
)

export async function loadDataAsOf(): Promise<
  { ok: true; asOf: string | null } | { ok: false }
> {
  try {
    return { ok: true, asOf: await cachedDataAsOf() }
  } catch {
    return { ok: false }
  }
}

export type BudgetPreviewResult =
  { ok: true; cards: ListCard[]; total: number } | { ok: false; code: string }

// 예산 안에 드는 곳의 앞머리
//   - 목록의 예산 안 묶음과 같은 조건, 같은 순서
//   - 검색 화면으로 넘어갔을 때 맨 위에 같은 곳이 보임
export async function loadBudgetPreview(
  supabase: SupabaseClient<Database>,
  budgetManwon: number,
  policy: CostPolicy,
): Promise<BudgetPreviewResult> {
  const result = await searchGroups(supabase, {
    request: {
      section: 'within',
      ceilings: priceCeilings(budgetManwon, policy),
    },
    filters: { sggCd: null, areaBand: null },
    limit: PREVIEW_COUNT,
    offset: 0,
  })
  if (!result.ok) return result
  return {
    ok: true,
    total: result.total,
    cards: result.rows.map((row) => ({
      row,
      verdict: judgeAffordability(
        {
          budgetManwon,
          validCount: row.validCount,
          minPriceManwon: row.minPriceManwon,
          maxPriceManwon: row.maxPriceManwon,
          minAreaM2: row.minAreaM2,
          maxAreaM2: row.maxAreaM2,
        },
        policy,
      ),
      alternatives: null,
    })),
  }
}

const FLOORS_REVALIDATE_SECONDS = 3600

// 구마다의 최저가
//   - 구 하나에 요청 둘이라 요청마다 부르지 말고 캐시할 것
//   - 한 구라도 읽지 못하면 전체를 실패로 봄
//     - 빠진 구를 거래 없는 구로 세면 안내하는 숫자가 틀림
//   - 읽기 실패는 캐시에 남기지 않도록 예외로 바꿔 던짐
const cachedDistrictFloors = unstable_cache(
  async (
    sggCds: string[],
    boundaryAreaM2: number,
  ): Promise<DistrictFloor[]> => {
    const supabase = createPublicClient()
    return Promise.all(
      sggCds.map(async (sggCd) => {
        const [upTo, above] = await Promise.all(
          (['upTo', 'above'] as const).map((side) =>
            getFloorPrice(supabase, { sggCd, boundaryAreaM2, side }),
          ),
        )
        if (!upTo.ok) throw new Error(`district_floor:${upTo.code}`)
        if (!above.ok) throw new Error(`district_floor:${above.code}`)
        return {
          sggCd,
          upToBoundary: upTo.priceManwon,
          aboveBoundary: above.priceManwon,
        }
      }),
    )
  },
  ['search-district-floors'],
  { revalidate: FLOORS_REVALIDATE_SECONDS },
)

// 진행 중인 읽기를 요청끼리 나눠 씀
//   - 캐시가 빈 순간에 요청이 몰리면 요청마다 구 수의 두 배만큼 조회가 나감
let floorsInFlight: Promise<DistrictFloor[]> | null = null

export async function loadDistrictFloors(
  sggCds: string[],
  policy: CostPolicy,
): Promise<{ ok: true; floors: DistrictFloor[] } | { ok: false }> {
  try {
    floorsInFlight ??= cachedDistrictFloors(
      sggCds,
      policy.ruralSpecialTax.appliesAboveExclusiveAreaM2,
    ).finally(() => {
      floorsInFlight = null
    })
    return { ok: true, floors: await floorsInFlight }
  } catch (error) {
    console.error(
      '구별 최저가 읽기 실패:',
      error instanceof Error ? error.message : typeof error,
    )
    return { ok: false }
  }
}
