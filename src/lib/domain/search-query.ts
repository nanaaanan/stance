// 검색 목록 조회 조건
//   - search_group_view의 한 행은 단지의 표시그룹 하나
//   - 조건과 정렬을 값으로 만들고 요청에 붙이는 일은 lib/data가 맡음

export const AREA_BANDS = ['upTo60', 'upTo85', 'upTo102', 'over102'] as const
export type AreaBand = (typeof AREA_BANDS)[number]

// 전용면적 구간의 경계(㎡)
const BAND_SMALL_MAX = 60
const BAND_MID_MAX = 85
const BAND_LARGE_MAX = 102

export type SearchFilters = {
  sggCd: string | null
  areaBand: AreaBand | null
}

// 부대비용을 더해도 예산 안에 드는 가장 큰 집값(만원)
//   - 집값이 오르면 부대비용도 줄지 않으므로 상한과의 비교가 예산 판정과 같음
//   - 부대비용은 boundaryAreaM2를 넘는 면적에서 더 붙어 상한이 둘
//   - aboveBoundary는 upToBoundary보다 클 수 없음
//   - 셋 다 정수
//     - 소수나 큰 수는 지수 표기로 바뀌어 필터 문자열에 실릴 수 있음
export type PriceCeilings = {
  boundaryAreaM2: number
  upToBoundary: number
  aboveBoundary: number
}

// over를 면적 갈래로 나눠 읽을 때 쓰는 값
//   - 같은 갈래 안에서는 최저가 순서가 예산과의 차이 순서와 같음
//   - 경계에 걸친 그룹은 예외
//     - 최저가가 어느 면적의 거래인지 몰라 부대비용이 정해지지 않음
export type OverBranch = 'fromUpToBoundary' | 'aboveBoundary'

export type SectionRequest =
  | { section: 'priced' }
  | { section: 'no_price' }
  | { section: 'within'; ceilings: PriceCeilings }
  | { section: 'undecided'; ceilings: PriceCeilings }
  | { section: 'over'; ceilings: PriceCeilings; branch?: OverBranch }

export type SearchSection = SectionRequest['section']

export type SearchColumn =
  | 'apt_seq'
  | 'sgg_cd'
  | 'group_id'
  | 'min_area'
  | 'max_area'
  | 'valid_count'
  | 'min_price'
  | 'last_valid_ym'

export type Condition =
  | { op: 'eq' | 'gt' | 'lte'; column: SearchColumn; value: string | number }
  // PostgREST의 or 필터 문자열
  | { op: 'or'; expression: string }

export type SortKey = {
  column: SearchColumn
  ascending: boolean
  nullsFirst?: boolean
}

function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

export function isValidCeilings(ceilings: PriceCeilings): boolean {
  return (
    Number.isSafeInteger(ceilings.boundaryAreaM2) &&
    ceilings.boundaryAreaM2 > 0 &&
    isCount(ceilings.upToBoundary) &&
    isCount(ceilings.aboveBoundary) &&
    ceilings.aboveBoundary <= ceilings.upToBoundary
  )
}

const HAS_PRICE: Condition = { op: 'gt', column: 'valid_count', value: 0 }

// 묶음마다 걸 조건
//   - 상한이 잘못됐으면 null
//   - within, over, undecided, no_price는 서로 겹치지 않고 합치면 전체
//   - 경계 양쪽 면적이 섞인 그룹은 최저가가 어느 면적의 거래인지 알 수 없음
//     - 낮은 상한 이하면 어느 쪽이어도 예산 안
//     - 높은 상한 초과면 어느 쪽이어도 초과
//     - 그 사이만 undecided
export function sectionConditions(request: SectionRequest): Condition[] | null {
  if (request.section === 'priced') return [HAS_PRICE]
  if (request.section === 'no_price') {
    return [{ op: 'or', expression: 'valid_count.is.null,valid_count.eq.0' }]
  }

  if (!isValidCeilings(request.ceilings)) return null
  const { boundaryAreaM2: area, upToBoundary, aboveBoundary } = request.ceilings

  if (request.section === 'within') {
    return [
      HAS_PRICE,
      {
        op: 'or',
        expression:
          `and(max_area.lte.${area},min_price.lte.${upToBoundary}),` +
          `and(max_area.gt.${area},min_price.lte.${aboveBoundary})`,
      },
    ]
  }

  if (request.section === 'undecided') {
    return [
      HAS_PRICE,
      { op: 'lte', column: 'min_area', value: area },
      { op: 'gt', column: 'max_area', value: area },
      { op: 'gt', column: 'min_price', value: aboveBoundary },
      { op: 'lte', column: 'min_price', value: upToBoundary },
    ]
  }

  if (request.branch === 'fromUpToBoundary') {
    return [
      HAS_PRICE,
      { op: 'lte', column: 'min_area', value: area },
      { op: 'gt', column: 'min_price', value: upToBoundary },
    ]
  }
  if (request.branch === 'aboveBoundary') {
    return [
      HAS_PRICE,
      { op: 'gt', column: 'min_area', value: area },
      { op: 'gt', column: 'min_price', value: aboveBoundary },
    ]
  }
  return [
    HAS_PRICE,
    {
      op: 'or',
      expression:
        `and(min_area.lte.${area},min_price.gt.${upToBoundary}),` +
        `and(min_area.gt.${area},min_price.gt.${aboveBoundary})`,
    },
  ]
}

// 구와 면적 구간 조건
//   - 면적 구간은 그룹의 면적 범위와 겹치면 통과
//   - 경계에 걸친 그룹은 양쪽 구간에 모두 나옴
//   - 면적 구간을 고르면 표시그룹이 없는 단지는 빠짐
export function filterConditions(filters: SearchFilters): Condition[] {
  const conditions: Condition[] = []
  if (filters.sggCd !== null) {
    conditions.push({ op: 'eq', column: 'sgg_cd', value: filters.sggCd })
  }
  if (filters.areaBand === 'upTo60') {
    conditions.push({ op: 'lte', column: 'min_area', value: BAND_SMALL_MAX })
  } else if (filters.areaBand === 'upTo85') {
    conditions.push(
      { op: 'gt', column: 'max_area', value: BAND_SMALL_MAX },
      { op: 'lte', column: 'min_area', value: BAND_MID_MAX },
    )
  } else if (filters.areaBand === 'upTo102') {
    conditions.push(
      { op: 'gt', column: 'max_area', value: BAND_MID_MAX },
      { op: 'lte', column: 'min_area', value: BAND_LARGE_MAX },
    )
  } else if (filters.areaBand === 'over102') {
    conditions.push({ op: 'gt', column: 'max_area', value: BAND_LARGE_MAX })
  }
  return conditions
}

// 그룹이 속한 면적 구간
//   - 가장 작은 면적으로 정함
//   - 면적 구간 조건은 범위가 겹치면 통과
//     - 이 구간으로 조회하면 그룹 자신이 반드시 포함됨
export function bandOfArea(minAreaM2: number | null): AreaBand | null {
  if (minAreaM2 === null || !Number.isFinite(minAreaM2) || minAreaM2 <= 0) {
    return null
  }
  if (minAreaM2 <= BAND_SMALL_MAX) return 'upTo60'
  if (minAreaM2 <= BAND_MID_MAX) return 'upTo85'
  if (minAreaM2 <= BAND_LARGE_MAX) return 'upTo102'
  return 'over102'
}

// 마지막 두 키를 빼지 말 것
//   - 앞의 키만으로는 같은 값이 많아 쪽을 넘길 때 행이 겹치거나 빠짐
const TIE_BREAK: SortKey[] = [
  { column: 'apt_seq', ascending: true },
  { column: 'group_id', ascending: true, nullsFirst: false },
]

export function sectionOrder(section: SearchSection): SortKey[] {
  if (section === 'over') {
    return [{ column: 'min_price', ascending: true }, ...TIE_BREAK]
  }
  if (section === 'no_price') {
    return [
      { column: 'last_valid_ym', ascending: false, nullsFirst: false },
      ...TIE_BREAK,
    ]
  }
  return [
    { column: 'valid_count', ascending: false },
    { column: 'min_price', ascending: true },
    ...TIE_BREAK,
  ]
}

export const MAX_PAGE_SIZE = 50

// 요청할 행의 범위
//   - 양 끝 포함
export function pageRange(page: {
  limit: number
  offset: number
}): { from: number; to: number } | null {
  if (!isCount(page.limit) || !isCount(page.offset) || page.limit < 1) {
    return null
  }
  const size = Math.min(page.limit, MAX_PAGE_SIZE)
  if (page.offset > Number.MAX_SAFE_INTEGER - size) return null
  return { from: page.offset, to: page.offset + size - 1 }
}

// 주소 쿼리의 값을 필터로 바꿈
//   - 목록에 없는 값은 고르지 않은 것으로 봄
//   - 값이 PostgREST 요청에 그대로 실리므로 목록에 있는 값만 통과
export function parseSearchFilters(
  raw: { sgg?: unknown; area?: unknown },
  districtCodes: readonly string[],
): SearchFilters {
  const sggCd =
    typeof raw.sgg === 'string' && districtCodes.includes(raw.sgg)
      ? raw.sgg
      : null
  const areaBand = AREA_BANDS.find((band) => band === raw.area) ?? null
  return { sggCd, areaBand }
}

export function sameFilters(a: SearchFilters, b: SearchFilters): boolean {
  return a.sggCd === b.sggCd && a.areaBand === b.areaBand
}

export type StatsFreshness = 'current' | 'stale' | 'not_computed'

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

// 통계 창의 끝 달이 KST 기준 지난달이면 현재 값
//   - 통계 갱신 함수가 창의 끝을 KST 지난달로 잡는 것과 같은 규칙
export function statsFreshness(
  windowEndYm: string | null,
  now: Date,
): StatsFreshness {
  if (windowEndYm === null) return 'not_computed'
  const kst = new Date(now.getTime() + KST_OFFSET_MS)
  const lastMonth = new Date(
    Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth() - 1, 1),
  )
  const expected =
    String(lastMonth.getUTCFullYear()) +
    String(lastMonth.getUTCMonth() + 1).padStart(2, '0')
  return windowEndYm === expected ? 'current' : 'stale'
}
