import { z } from 'zod'
import type {
  PriceCeilings,
  SearchFilters,
  SearchSection,
} from './search-query'

// 검색 목록의 조립
//   - 묶음 여러 개를 정해진 순서로 이어 붙여 한 목록으로 쪽을 넘김
//   - 묶음마다 조회가 따로라 쪽마다 어느 묶음의 몇 번째부터 읽을지 계산

export const LIST_PAGE_SIZE = 20

// 예산 안에 드는 곳이 없을 때 대신 보이는 곳의 수
export const CLOSEST_COUNT = 5

export type ListParams = {
  showOver: boolean
  // 1부터 셈
  page: number
}

// 주소 쿼리의 값을 목록 상태로 바꿈
//   - 숫자가 아닌 값과 범위 밖의 값은 첫 쪽으로 봄
export function parseListParams(raw: {
  over?: unknown
  page?: unknown
}): ListParams {
  const text = typeof raw.page === 'string' ? raw.page : ''
  const page = /^[1-9]\d{0,5}$/.test(text) ? Number(text) : 1
  return { showOver: raw.over === '1', page }
}

// 화면에 이어 붙일 묶음의 순서
//   - 예산이 없으면 판정을 못 하므로 가격이 있는 곳과 없는 곳 둘
//   - 초과는 사용자가 열었을 때만
//   - 거래 없는 곳은 숨기지 않고 맨 뒤
export function listSequence(state: {
  hasBudget: boolean
  showOver: boolean
}): SearchSection[] {
  if (!state.hasBudget) return ['priced', 'no_price']
  return state.showOver
    ? ['within', 'undecided', 'over', 'no_price']
    : ['within', 'undecided', 'no_price']
}

export type SectionTotal = { section: SearchSection; total: number }

export type SectionSlice = {
  section: SearchSection
  offset: number
  limit: number
}

// 이어 붙인 목록의 한 쪽이 묶음마다 어디에 걸치는지
//   - 건수가 0인 묶음과 쪽에 걸치지 않는 묶음은 결과에 없음
export function planPage(
  totals: SectionTotal[],
  page: number,
  pageSize: number,
): SectionSlice[] {
  const slices: SectionSlice[] = []
  let start = (page - 1) * pageSize
  let room = pageSize
  for (const { section, total } of totals) {
    if (room === 0) break
    if (start >= total) {
      start -= total
      continue
    }
    const limit = Math.min(room, total - start)
    slices.push({ section, offset: start, limit })
    room -= limit
    start = 0
  }
  return slices
}

export function pageCount(totals: SectionTotal[], pageSize: number): number {
  const sum = totals.reduce((acc, { total }) => acc + total, 0)
  return Math.max(1, Math.ceil(sum / pageSize))
}

// 표본이 얇다고 알리는 건수
//   - 1건과 2건만
//   - 0건은 판정 자체를 하지 않는 다른 상태
export function thinSampleMessage(validCount: number | null): string | null {
  if (validCount === 1) {
    return '최근 1년간 유효 거래 사례가 단 1건뿐입니다. 표기된 시세를 적정 시세로 판단하기에 데이터 근거가 지극히 얇으니 주의하십시오.'
  }
  if (validCount === 2) {
    return '최근 1년간 유효한 거래 사례가 단 2건 등록되어 있습니다. (거래 빈도 부족 주의)'
  }
  return null
}

// 같은 구와 같은 면적 구간에서 예산 안에 드는 다른 곳의 수
//   - withinCount는 그 조건의 예산 안 묶음 전체 건수
//   - 자신이 그 묶음에 들어 있으면 하나를 뺌
//   - 0곳이면 알릴 것이 없어 null
export function alternativeCount(
  withinCount: number,
  selfIsWithin: boolean,
): number | null {
  const others = selfIsWithin ? withinCount - 1 : withinCount
  return others > 0 ? others : null
}

// 목록 상태를 주소로
//   - 기본값은 주소에 싣지 않음
//   - 필터를 바꾸는 링크는 page를 1로 넘길 것
export function listHref(filters: SearchFilters, params: ListParams): string {
  const query = new URLSearchParams()
  if (filters.sggCd !== null) query.set('sgg', filters.sggCd)
  if (filters.areaBand !== null) query.set('area', filters.areaBand)
  if (params.showOver) query.set('over', '1')
  if (params.page > 1) query.set('page', String(params.page))
  const text = query.toString()
  return text === '' ? '/search' : `/search?${text}`
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

// 데이터 기준 시각을 KST 날짜로
//   - 읽을 수 없는 값이면 null
export function formatAsOfDate(iso: string | null): string | null {
  if (iso === null) return null
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return null
  const kst = new Date(time + KST_OFFSET_MS)
  const month = String(kst.getUTCMonth() + 1).padStart(2, '0')
  const day = String(kst.getUTCDate()).padStart(2, '0')
  return `${kst.getUTCFullYear()}.${month}.${day}`
}

// 결과 화면에 미리 보이는 곳의 수
export const PREVIEW_COUNT = 3

// 구마다 유효 거래가 있는 그룹의 최저가(만원)
//   - 면적 경계의 양쪽을 따로 둠
//     - 경계를 넘는 면적은 부대비용이 더 붙어 상한이 다름
//   - 경계에 걸친 그룹은 넘는 쪽에 넣음
//     - 목록의 예산 안 조건과 같은 규칙
//   - 그쪽에 거래가 없으면 null
const districtFloorSchema = z.object({
  sggCd: z.string(),
  upToBoundary: z.number().int().positive().nullable(),
  aboveBoundary: z.number().int().positive().nullable(),
})

export const districtFloorsSchema = z.object({
  floors: z.array(districtFloorSchema),
})

export type DistrictFloor = z.infer<typeof districtFloorSchema>

export type DistrictFloorRow = {
  sggCd: string
  upToBoundary: number | null
  aboveBoundary: number | null
}

// DB가 돌려준 구별 행을 구 목록의 순서와 수에 맞춤
//   - DB는 유효 거래가 있는 구만 돌려줌
//     - 목록에 있는데 행이 없는 구는 양쪽 다 거래 없음
//   - 목록에 없는 구의 행은 버림
//   - 같은 구가 두번 오면 null
//     - 어느 값이 맞는지 알 수 없어 읽기 실패로 다룸
export function fillDistrictFloors(
  sggCds: readonly string[],
  rows: readonly DistrictFloorRow[],
): DistrictFloor[] | null {
  const bySggCd = new Map<string, DistrictFloorRow>()
  for (const row of rows) {
    if (bySggCd.has(row.sggCd)) return null
    bySggCd.set(row.sggCd, row)
  }
  return sggCds.map((sggCd) => ({
    sggCd,
    upToBoundary: bySggCd.get(sggCd)?.upToBoundary ?? null,
    aboveBoundary: bySggCd.get(sggCd)?.aboveBoundary ?? null,
  }))
}

// 응답에 구가 빠짐없이 한번씩 들어 있는지
//   - 빠진 구를 드는 곳이 없는 구로 세면 안내하는 숫자가 틀림
export function coversDistricts(
  floors: DistrictFloor[],
  sggCds: readonly string[],
): boolean {
  if (floors.length !== sggCds.length) return false
  const seen = new Set(floors.map((floor) => floor.sggCd))
  return seen.size === sggCds.length && sggCds.every((code) => seen.has(code))
}

// 예산 안에 드는 그룹이 하나라도 있는 구의 수
export function countReachableDistricts(
  floors: DistrictFloor[],
  ceilings: PriceCeilings,
): number {
  return floors.filter(
    (floor) =>
      (floor.upToBoundary !== null &&
        floor.upToBoundary <= ceilings.upToBoundary) ||
      (floor.aboveBoundary !== null &&
        floor.aboveBoundary <= ceilings.aboveBoundary),
  ).length
}
