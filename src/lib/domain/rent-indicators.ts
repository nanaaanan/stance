import { statsFreshness } from './search-query'

// 전세가율 뷰의 한 행
//   - 매매 파생값이 없는 평형은 행 자체가 없음
//   - jeonseCount는 전월세 행이 없거나 두 표의 창이 다르면 null
export type JeonseRatioRow = {
  ratio: number | null
  jeonseCount: number | null
  tradeValidCount: number | null
  windowStartYm: string | null
  windowEndYm: string | null
}

// 값을 내지 못한 이유
//   - no_trade_stats: 그 평형의 매매 집계 행이 없음
//     - 거래가 없는 것인지 아직 계산하지 않은 것인지 가릴 수 없음
//   - no_rent_stats: 같은 기간의 전월세 집계가 없음
//   - no_deals: 집계는 있으나 전세나 유효 매매가 없음
export type JeonseRatioCause = 'no_trade_stats' | 'no_rent_stats' | 'no_deals'

export type JeonseRatio =
  | {
      kind: 'value'
      percent: number
      jeonseCount: number
      tradeCount: number
      period: string
      stale: boolean
    }
  | {
      kind: 'none'
      cause: JeonseRatioCause
      period: string | null
      stale: boolean
    }

function formatYm(ym: string | null): string | null {
  const parts = /^(\d{4})(0[1-9]|1[0-2])$/.exec(ym ?? '')
  return parts ? `${parts[1]}.${parts[2]}` : null
}

function formatPeriod(startYm: string | null, endYm: string | null) {
  const start = formatYm(startYm)
  const end = formatYm(endYm)
  return start !== null && end !== null ? `${start} - ${end}` : null
}

function isPositive(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0
}

// 전세가율을 화면에 보일 사실로
//   - 판정이나 임계값을 붙이지 않음
//   - 100%를 넘어도 값 그대로
//   - 비율과 건수는 뷰의 한 행에서만 읽을 것
//     - 전월세 표를 따로 읽은 건수는 그 사이 갱신되면 비율과 어긋남
export function jeonseRatio(
  row: JeonseRatioRow | null,
  now: Date,
): JeonseRatio {
  if (row === null) {
    return { kind: 'none', cause: 'no_trade_stats', period: null, stale: false }
  }
  const period = formatPeriod(row.windowStartYm, row.windowEndYm)
  const stale = statsFreshness(row.windowEndYm, now) !== 'current'
  if (
    period !== null &&
    isPositive(row.ratio) &&
    isPositive(row.jeonseCount) &&
    isPositive(row.tradeValidCount)
  ) {
    return {
      kind: 'value',
      percent: Math.round(row.ratio * 100),
      jeonseCount: row.jeonseCount,
      tradeCount: row.tradeValidCount,
      period,
      stale,
    }
  }
  return {
    kind: 'none',
    cause: row.jeonseCount === null ? 'no_rent_stats' : 'no_deals',
    period,
    stale,
  }
}

// 전세가율을 내지 못한 이유를 알리는 문장
//   - 확인한 범위까지만 말함
//     - 집계에 없다는 것과 거래가 없었다는 것은 다른 사실
export function jeonseRatioMissing(
  none: Extract<JeonseRatio, { kind: 'none' }>,
): string {
  const tail = '전세가율을 계산하지 못했습니다.'
  if (none.cause === 'no_trade_stats') {
    return `이 평형의 매매 집계가 없어 ${tail}`
  }
  const scope = none.period === null ? '이 평형' : none.period
  return none.cause === 'no_rent_stats'
    ? `${scope}의 전월세 집계가 없어 ${tail}`
    : `${scope}의 집계에 월세 없는 전세 계약이나 유효한 매매가 없어 ${tail}`
}
