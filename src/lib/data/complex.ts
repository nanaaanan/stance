import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { TradeFlags } from '@/lib/domain/clean'
import type { AreaFilter, AreaRow } from '@/lib/domain/complex-detail'
import type { KaptRow } from '@/lib/domain/kapt-info'
import type { JeonseRatioRow } from '@/lib/domain/rent-indicators'
import type { Database } from '@/types/database.types'

export type ComplexHeader = {
  aptSeq: string
  aptName: string
  sggCd: string
  // 명부에 못 붙었거나 여러 단지가 한 명부를 나눠 쓰면 null
  households: number | null
  approvalDate: string | null
  // 좌표를 찾지 못한 단지는 null
  lat: number | null
  lon: number | null
}

export type ComplexHeaderResult =
  { ok: true; complex: ComplexHeader | null } | { ok: false; code: string }

// 단지 한 곳의 이름과 명부 속성
//   - 없는 번호면 complex가 null
//   - 세대수와 사용승인일은 뷰에서만 읽을 것
//     - 뷰가 명부를 나눠 쓰는 단지의 세대수를 가림
export async function getComplexHeader(
  supabase: SupabaseClient<Database>,
  aptSeq: string,
): Promise<ComplexHeaderResult> {
  const [complex, registry] = await Promise.all([
    supabase
      .from('complex')
      .select('apt_seq,apt_nm,sgg_cd,lat,lon')
      .eq('apt_seq', aptSeq)
      .maybeSingle(),
    supabase
      .from('complex_registry_view')
      .select('households,approval_date')
      .eq('apt_seq', aptSeq)
      .maybeSingle(),
  ])
  if (complex.error) {
    return { ok: false, code: complex.error.code || 'no_code' }
  }
  if (registry.error) {
    return { ok: false, code: registry.error.code || 'no_code' }
  }
  if (complex.data === null) return { ok: true, complex: null }
  return {
    ok: true,
    complex: {
      aptSeq: complex.data.apt_seq,
      aptName: complex.data.apt_nm,
      sggCd: complex.data.sgg_cd,
      households: registry.data?.households ?? null,
      approvalDate: registry.data?.approval_date ?? null,
      lat: complex.data.lat,
      lon: complex.data.lon,
    },
  }
}

export type ComplexAreasResult =
  { ok: true; areas: AreaRow[] } | { ok: false; code: string }

export async function getComplexAreas(
  supabase: SupabaseClient<Database>,
  aptSeq: string,
): Promise<ComplexAreasResult> {
  const { data, error } = await supabase
    .from('complex_area')
    .select('exclu_use_ar,group_id,group_label')
    .eq('apt_seq', aptSeq)
  if (error) return { ok: false, code: error.code || 'no_code' }
  return {
    ok: true,
    areas: data.map((row) => ({
      area: row.exclu_use_ar,
      groupId: row.group_id,
      groupLabel: row.group_label,
    })),
  }
}

export type TradeRow = {
  id: number
  dealDate: string
  areaM2: number
  floor: number
  amountManwon: number
  // 자연키가 같은 거래 여러 건이 한 행으로 저장된 수
  tradeCount: number
  flags: TradeFlags
}

export type ComplexTradesResult =
  { ok: true; rows: TradeRow[]; total: number } | { ok: false; code: string }

// 한 줄의 리터럴로 둘 것
//   - 문자열을 이어 붙이면 응답 행의 타입을 추론하지 못함
const TRADE_COLUMNS =
  'id,deal_date,exclu_use_ar,floor,deal_amount,trade_count,is_current,ambiguous_cancel,cdeal_type,dealing_gbn' as const

// 단지의 매매 거래를 최근 계약부터
//   - filter가 null이면 면적을 가리지 않음
//   - 정정으로 대체된 행(is_current가 false)은 싣지 않음
//     - 같은 거래의 옛 신고 내용이라 목록에 두면 한 거래가 두번 보임
//   - 계약일이 같은 행의 순서가 요청마다 바뀌지 않게 id로 한번 더 정렬
export async function getComplexTrades(
  supabase: SupabaseClient<Database>,
  query: { aptSeq: string; filter: AreaFilter | null; limit: number },
): Promise<ComplexTradesResult> {
  if (!Number.isInteger(query.limit) || query.limit < 1) {
    return { ok: false, code: 'bad_limit' }
  }
  const { filter } = query
  if (filter !== null && 'in' in filter && filter.in.length === 0) {
    return { ok: true, rows: [], total: 0 }
  }

  let builder = supabase
    .from('trade')
    .select(TRADE_COLUMNS, { count: 'exact' })
    .eq('apt_seq', query.aptSeq)
    .eq('is_current', true)
  if (filter !== null && 'in' in filter) {
    builder = builder.in('exclu_use_ar', filter.in)
  } else if (filter !== null && filter.notIn.length > 0) {
    // 값은 DB에서 읽은 숫자뿐이라 문자열로 이어도 조건이 바뀌지 않음
    builder = builder.not('exclu_use_ar', 'in', `(${filter.notIn.join(',')})`)
  }
  const { data, count, error } = await builder
    .order('deal_date', { ascending: false })
    .order('id', { ascending: false })
    .range(0, query.limit - 1)
  if (error) return { ok: false, code: error.code || 'no_code' }
  // 건수가 빠진 응답을 0건으로 읽지 않음
  if (count === null) return { ok: false, code: 'no_count' }

  return {
    ok: true,
    total: count,
    rows: data.map((row) => ({
      id: row.id,
      dealDate: row.deal_date,
      areaM2: row.exclu_use_ar,
      floor: row.floor,
      amountManwon: row.deal_amount,
      tradeCount: row.trade_count,
      flags: {
        is_current: row.is_current,
        ambiguous_cancel: row.ambiguous_cancel,
        cdeal_type: row.cdeal_type,
        dealing_gbn: row.dealing_gbn,
      },
    })),
  }
}

export type NearestPlaces = {
  // 직선거리(m)
  stationM: number
  stationName: string
  // 노선 이름이 없는 역은 null
  stationLine: string | null
  schoolM: number
  schoolName: string
}

export type ComplexNearestResult =
  { ok: true; nearest: NearestPlaces | null } | { ok: false; code: string }

// 가장 가까운 역과 초등학교
//   - 좌표가 없는 단지는 행이 없어 nearest가 null
export async function getComplexNearest(
  supabase: SupabaseClient<Database>,
  aptSeq: string,
): Promise<ComplexNearestResult> {
  const { data, error } = await supabase
    .from('complex_nearest')
    .select(
      'station_m,school_m,station:place!complex_nearest_station_id_fkey(name,line),school:place!complex_nearest_school_id_fkey(name)',
    )
    .eq('apt_seq', aptSeq)
    .maybeSingle()
  if (error) return { ok: false, code: error.code || 'no_code' }
  if (data === null) return { ok: true, nearest: null }
  return {
    ok: true,
    nearest: {
      stationM: data.station_m,
      stationName: data.station.name,
      stationLine: data.station.line,
      schoolM: data.school_m,
      schoolName: data.school.name,
    },
  }
}

export type GroupJeonseRatioResult =
  { ok: true; row: JeonseRatioRow | null } | { ok: false; code: string }

// 한 평형의 전세가율
//   - 비율과 건수를 뷰의 한 행에서 함께 읽을 것
//     - 뷰가 매매와 전월세의 창이 같을 때만 비율을 냄
//   - 행이 없는 것은 오류가 아님
export async function getGroupJeonseRatio(
  supabase: SupabaseClient<Database>,
  key: { aptSeq: string; groupId: string },
): Promise<GroupJeonseRatioResult> {
  const { data, error } = await supabase
    .from('group_jeonse_ratio_view')
    .select(
      'jeonse_ratio,jeonse_count,trade_valid_count,window_start_ym,window_end_ym',
    )
    .eq('apt_seq', key.aptSeq)
    .eq('group_id', key.groupId)
    .maybeSingle()
  if (error) return { ok: false, code: error.code || 'no_code' }
  return {
    ok: true,
    row:
      data === null
        ? null
        : {
            ratio: data.jeonse_ratio,
            jeonseCount: data.jeonse_count,
            tradeValidCount: data.trade_valid_count,
            windowStartYm: data.window_start_ym,
            windowEndYm: data.window_end_ym,
          },
  }
}

export type ComplexKaptResult =
  { ok: true; row: KaptRow | null } | { ok: false; code: string }

// 단지의 관리정보
//   - 표가 아닌 뷰에서 읽을 것
//     - 코드를 여러 단지가 나눠 쓰면 뷰가 값을 가림
export async function getComplexKapt(
  supabase: SupabaseClient<Database>,
  aptSeq: string,
): Promise<ComplexKaptResult> {
  const { data, error } = await supabase
    .from('complex_kapt_view')
    .select(
      'kapt_code,kapt_shared_count,kapt_name,corridor_type,heating_type,parking_count,households',
    )
    .eq('apt_seq', aptSeq)
    .maybeSingle()
  if (error) return { ok: false, code: error.code || 'no_code' }
  return {
    ok: true,
    row:
      data === null
        ? null
        : {
            kaptCode: data.kapt_code,
            sharedCount: data.kapt_shared_count,
            kaptName: data.kapt_name,
            corridorType: data.corridor_type,
            heatingType: data.heating_type,
            parkingCount: data.parking_count,
            households: data.households,
          },
  }
}
