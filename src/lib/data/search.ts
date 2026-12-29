import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  filterConditions,
  pageRange,
  sectionConditions,
  sectionOrder,
  type Condition,
  type PriceCeilings,
  type SearchFilters,
  type SectionRequest,
} from '@/lib/domain/search-query'
import type { DistrictFloorRow } from '@/lib/domain/search-list'
import type { Database } from '@/types/database.types'

// 검색 목록의 한 줄
//   - groupId가 null이면 표시그룹이 없는 단지
//   - validCount가 null이면 통계 행이 없는 것
//   - validCount가 0이면 창 안에 유효 거래가 없는 것
//   - 가격은 표시그룹 전체의 값
//   - 면적 구간으로 걸러도 그 구간만의 가격이 아님
export type SearchGroupRow = {
  aptSeq: string
  aptName: string
  sggCd: string
  groupId: string | null
  groupLabel: number | null
  minAreaM2: number | null
  maxAreaM2: number | null
  validCount: number | null
  minPriceManwon: number | null
  maxPriceManwon: number | null
  lastValidYm: string | null
  excludedDirect: number | null
  ungroupedValidCount: number | null
  statsWindowEndYm: string | null
}

export type SearchGroupsResult =
  | { ok: true; rows: SearchGroupRow[]; total: number }
  | { ok: false; code: string }

// 한 줄의 리터럴로 둘 것
//   - 문자열을 이어 붙이면 타입이 string이 되어 응답 행의 타입을 추론하지 못함
const COLUMNS =
  'apt_seq,apt_nm,sgg_cd,group_id,group_label,min_area,max_area,valid_count,min_price,max_price,last_valid_ym,excluded_direct,ungrouped_valid_count,window_end_ym' as const

type ViewRow = Pick<
  Database['public']['Views']['search_group_view']['Row'],
  | 'apt_seq'
  | 'apt_nm'
  | 'sgg_cd'
  | 'group_id'
  | 'group_label'
  | 'min_area'
  | 'max_area'
  | 'valid_count'
  | 'min_price'
  | 'max_price'
  | 'last_valid_ym'
  | 'excluded_direct'
  | 'ungrouped_valid_count'
  | 'window_end_ym'
>

// 뷰의 칸은 타입에서 전부 nullable
//   - 단지의 세 칸은 실제로는 항상 있음
//   - 하나라도 비면 null
function toRows(data: readonly ViewRow[]): SearchGroupRow[] | null {
  const rows: SearchGroupRow[] = []
  for (const row of data) {
    if (row.apt_seq === null || row.apt_nm === null || row.sgg_cd === null) {
      return null
    }
    rows.push({
      aptSeq: row.apt_seq,
      aptName: row.apt_nm,
      sggCd: row.sgg_cd,
      groupId: row.group_id,
      groupLabel: row.group_label,
      minAreaM2: row.min_area,
      maxAreaM2: row.max_area,
      validCount: row.valid_count,
      minPriceManwon: row.min_price,
      maxPriceManwon: row.max_price,
      lastValidYm: row.last_valid_ym,
      excludedDirect: row.excluded_direct,
      ungroupedValidCount: row.ungrouped_valid_count,
      statsWindowEndYm: row.window_end_ym,
    })
  }
  return rows
}

type ViewFilter<T> = {
  or(expression: string): T
  eq(column: string, value: string | number): T
  gt(column: string, value: string | number): T
  lte(column: string, value: string | number): T
}

function withConditions<T extends ViewFilter<T>>(
  start: T,
  conditions: Condition[],
): T {
  let builder = start
  for (const condition of conditions) {
    if (condition.op === 'or') builder = builder.or(condition.expression)
    else if (condition.op === 'eq') {
      builder = builder.eq(condition.column, condition.value)
    } else if (condition.op === 'gt') {
      builder = builder.gt(condition.column, condition.value)
    } else builder = builder.lte(condition.column, condition.value)
  }
  return builder
}

// 묶음 하나의 한 쪽과 그 묶음의 전체 건수
//   - 공개 데이터라 로그인 여부와 무관하게 같은 결과
//   - 상한은 앱이 계산한 정수
//   - DB는 비교만 함
export async function searchGroups(
  supabase: SupabaseClient<Database>,
  query: {
    request: SectionRequest
    filters: SearchFilters
    limit: number
    offset: number
  },
): Promise<SearchGroupsResult> {
  const conditions = sectionConditions(query.request)
  if (conditions === null) return { ok: false, code: 'bad_ceilings' }
  const range = pageRange(query)
  if (range === null) return { ok: false, code: 'bad_page' }

  let builder = withConditions(
    supabase.from('search_group_view').select(COLUMNS, { count: 'exact' }),
    [...conditions, ...filterConditions(query.filters)],
  )
  for (const key of sectionOrder(query.request.section)) {
    builder = builder.order(key.column, {
      ascending: key.ascending,
      nullsFirst: key.nullsFirst,
    })
  }

  const { data, count, error } = await builder.range(range.from, range.to)
  if (error) return { ok: false, code: error.code || 'no_code' }
  // 건수가 빠진 응답을 0건으로 읽지 않음
  if (count === null) return { ok: false, code: 'no_count' }

  const rows = toRows(data)
  if (rows === null) return { ok: false, code: 'bad_row' }
  return { ok: true, rows, total: count }
}

export type ComplexGroupsResult =
  { ok: true; rows: SearchGroupRow[] } | { ok: false; code: string }

// 단지 여러 곳의 줄 전부
//   - 저장 목록이 검색 목록과 같은 가격, 같은 건수를 보이게 같은 뷰를 읽음
//   - 단지 번호가 없으면 요청하지 않음
export async function getGroupsOfComplexes(
  supabase: SupabaseClient<Database>,
  aptSeqs: readonly string[],
): Promise<ComplexGroupsResult> {
  if (aptSeqs.length === 0) return { ok: true, rows: [] }
  const { data, count, error } = await supabase
    .from('search_group_view')
    .select(COLUMNS, { count: 'exact' })
    .in('apt_seq', [...aptSeqs])
  if (error) return { ok: false, code: error.code || 'no_code' }
  // API가 한 요청에 주는 행 수에 걸려 잘린 응답을 전부로 읽지 않음
  //   - 빠진 줄이 데이터에 없는 평형으로 보임
  if (count === null) return { ok: false, code: 'no_count' }
  if (count > data.length) return { ok: false, code: 'truncated' }
  const rows = toRows(data)
  return rows === null ? { ok: false, code: 'bad_row' } : { ok: true, rows }
}

export type ComplexCoord = { aptSeq: string; lat: number; lon: number }

// 단지 여러 곳의 좌표. 좌표가 없는 단지는 결과에 없음
//   - 지도는 없어도 되는 장식이라 실패하면 빈 목록
export async function getComplexCoords(
  supabase: SupabaseClient<Database>,
  aptSeqs: readonly string[],
): Promise<ComplexCoord[]> {
  if (aptSeqs.length === 0) return []
  const { data, error } = await supabase
    .from('complex')
    .select('apt_seq,lat,lon')
    .in('apt_seq', [...aptSeqs])
    .not('lat', 'is', null)
  if (error) return []
  return data.flatMap((row) =>
    row.lat === null || row.lon === null
      ? []
      : [{ aptSeq: row.apt_seq, lat: row.lat, lon: row.lon }],
  )
}

// 최근 1년 유효 거래가 많은 줄부터
//   - gt 조건을 빼지 말 것
//     - 뷰는 통계가 없는 단지도 내보냄
//     - 내림차순 정렬은 건수가 NULL인 줄을 맨 앞에 둠
export async function getMostTradedGroups(
  supabase: SupabaseClient<Database>,
  limit: number,
): Promise<ComplexGroupsResult> {
  const { data, error } = await supabase
    .from('search_group_view')
    .select(COLUMNS)
    .gt('valid_count', 0)
    .order('valid_count', { ascending: false })
    .order('apt_seq', { ascending: true })
    .order('group_id', { ascending: true })
    .limit(limit)
  if (error) return { ok: false, code: error.code || 'no_code' }
  const rows = toRows(data)
  return rows === null ? { ok: false, code: 'bad_row' } : { ok: true, rows }
}

export type CountGroupsResult =
  { ok: true; total: number } | { ok: false; code: string }

// 묶음의 건수만
//   - 행을 받지 않는 요청
export async function countGroups(
  supabase: SupabaseClient<Database>,
  query: { request: SectionRequest; filters: SearchFilters },
): Promise<CountGroupsResult> {
  const conditions = sectionConditions(query.request)
  if (conditions === null) return { ok: false, code: 'bad_ceilings' }

  const { count, error } = await withConditions(
    supabase
      .from('search_group_view')
      .select('apt_seq', { count: 'exact', head: true }),
    [...conditions, ...filterConditions(query.filters)],
  )
  if (error) return { ok: false, code: error.code || 'no_code' }
  if (count === null) return { ok: false, code: 'no_count' }
  return { ok: true, total: count }
}

export type GroupWithinResult =
  { ok: true; within: boolean } | { ok: false; code: string }

// 한 평형이 예산 안 묶음에 드는지
//   - countGroups의 예산 안 조건과 같은 조건
//     - 다르면 대안 개수에서 자신을 빼는 계산이 어긋남
export async function isGroupWithin(
  supabase: SupabaseClient<Database>,
  query: { aptSeq: string; groupId: string; ceilings: PriceCeilings },
): Promise<GroupWithinResult> {
  const conditions = sectionConditions({
    section: 'within',
    ceilings: query.ceilings,
  })
  if (conditions === null) return { ok: false, code: 'bad_ceilings' }

  const { count, error } = await withConditions(
    supabase
      .from('search_group_view')
      .select('apt_seq', { count: 'exact', head: true })
      .eq('apt_seq', query.aptSeq)
      .eq('group_id', query.groupId),
    conditions,
  )
  if (error) return { ok: false, code: error.code || 'no_code' }
  if (count === null) return { ok: false, code: 'no_count' }
  return { ok: true, within: count > 0 }
}

export type DistrictFloorRowsResult =
  { ok: true; rows: DistrictFloorRow[] } | { ok: false; code: string }

// 구마다 유효 거래가 있는 그룹의 최저가를 조회 하나로 읽음
//   - 경계의 양쪽을 DB 함수가 한번에 계산
//   - 유효 거래가 있는 그룹이 없는 구는 행이 없음
//   - 구마다 나눠 조회하는 꼴로 되돌리지 말 것
//     - 그러면 캐시가 빈 순간에 요청 하나가 구 수의 두 배만큼 조회를 보냄
export async function getDistrictFloorRows(
  supabase: SupabaseClient<Database>,
  boundaryAreaM2: number,
): Promise<DistrictFloorRowsResult> {
  const { data, error } = await supabase.rpc('district_floor_prices', {
    p_boundary_area: boundaryAreaM2,
  })
  if (error) return { ok: false, code: error.code || 'no_code' }
  return {
    ok: true,
    rows: data.map((row) => ({
      sggCd: row.sgg_cd,
      upToBoundary: row.up_to_boundary,
      aboveBoundary: row.above_boundary,
    })),
  }
}

export type DataAsOfResult =
  { ok: true; asOf: string | null } | { ok: false; code: string }

// 매매 원장을 마지막으로 확인한 시각
//   - 거래가 한건도 없거나 아직 계산된 적이 없으면 null
//   - 통계의 refreshed_at은 계산 시각이라 이 값을 대신할 수 없음
//   - trade에서 직접 최댓값을 찾지 말 것
//     - last_seen_at에 인덱스가 없어 전체를 훑고 익명 역할의 문장 제한에 걸림
//     - 인덱스를 걸면 수집 때마다 고쳐지는 행이 전부 인덱스를 다시 씀
export async function getDataAsOf(
  supabase: SupabaseClient<Database>,
): Promise<DataAsOfResult> {
  const { data, error } = await supabase
    .from('data_as_of')
    .select('trade_last_seen_at')
    .maybeSingle()
  if (error) return { ok: false, code: error.code || 'no_code' }
  return { ok: true, asOf: data?.trade_last_seen_at ?? null }
}
