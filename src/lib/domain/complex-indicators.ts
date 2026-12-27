import type { Verdict } from './affordability'
import { formatManwon } from './budget-input'
import { classifyTrade, type TradeFlags, type TradeWindow } from './clean'
import { formatFloor, isReportPending } from './complex-detail'
import { calculateAcquisitionCost, type CostPolicy } from './cost'
import { thinSampleMessage } from './search-list'
import type { Lean } from './viewpoint'

// 상세화면의 평형 하나에 붙는 지표
//   - 판정의 기준선은 사용자의 예산 하나
//   - 금액은 만원 단위 정수

export type IndicatorTrade = {
  // YYYY-MM-DD
  dealDate: string
  areaM2: number
  floor: number
  amountManwon: number
  tradeCount: number
  flags: TradeFlags
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

// 지난달까지의 12개월
//   - DB 함수 refresh_trade_stats의 창과 같은 계산
//   - 다르게 잡으면 검색 카드의 건수와 상세화면의 건수가 어긋남
export function statsWindow(now: Date): TradeWindow {
  const kst = new Date(now.getTime() + KST_OFFSET_MS)
  const ym = (monthsBack: number) => {
    const month = new Date(
      Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth() - monthsBack, 1),
    )
    return (
      String(month.getUTCFullYear()) +
      String(month.getUTCMonth() + 1).padStart(2, '0')
    )
  }
  return { startYm: ym(12), endYm: ym(1) }
}

function dealYm(dealDate: string): string | null {
  const parts = /^(\d{4})-(\d{2})-\d{2}$/.exec(dealDate)
  return parts ? parts[1] + parts[2] : null
}

function isValid(trade: IndicatorTrade): boolean {
  return classifyTrade(trade.flags) === '유효'
}

function inWindow(trade: IndicatorTrade, window: TradeWindow): boolean {
  const ym = dealYm(trade.dealDate)
  return ym !== null && ym >= window.startYm && ym <= window.endYm
}

function totalManwon(trade: IndicatorTrade, policy: CostPolicy): number {
  return (
    trade.amountManwon +
    calculateAcquisitionCost(
      { priceManwon: trade.amountManwon, exclusiveAreaM2: trade.areaM2 },
      policy,
    ).totalManwon
  )
}

// 예산 문장에 나열하는 층의 최대 개수
export const FLOOR_LIST_MAX = 5

export type BudgetFit = {
  verdict: Verdict
  withinCount: number
  // 예산 안 거래의 층을 가격이 낮은 순으로 FLOOR_LIST_MAX개까지
  //   - 지하층은 넣지 않음
  floors: number[]
  // 나열하지 못한 지상층 거래 수
  moreCount: number
  // 예산 안 거래 가운데 지상층이 아닌 것의 수
  belowGroundCount: number
  // 예산 안의 층이 전부 예산 밖의 가장 낮은 층보다 낮은지
  lowFloorsOnly: boolean
}

export type GroupSummary =
  | {
      kind: 'no_trade'
      // 받은 거래 가운데 마지막 유효 거래의 계약월
      lastValidYm: string | null
      // 창 안에서 해제나 직거래로 빠진 거래 수
      excludedCount: number
      // 창이 끝난 뒤에 계약한 유효 거래 수
      afterWindowCount: number
    }
  | {
      kind: 'traded'
      validCount: number
      minPriceManwon: number
      maxPriceManwon: number
      // 예산을 모르면 null
      fit: BudgetFit | null
    }

// 예산과 창 안의 유효 거래를 하나씩 비교
//   - 거래마다 면적을 알므로 부대비용을 정확히 더함
//     - 통계의 최저가와 최고가로 어림한 검색 카드의 판정보다 정확
//   - 건수는 행 수가 아닌 trade_count의 합
function fitBudget(
  valid: IndicatorTrade[],
  budgetManwon: number,
  policy: CostPolicy,
): BudgetFit {
  const priced = valid
    .map((trade) => ({ trade, total: totalManwon(trade, policy) }))
    .sort((a, b) => a.total - b.total)
  // 층은 집값이 낮은 순으로 나열
  //   - 총액 순으로 두면 세금이 달라지는 면적 경계에서 집값의 순서와 어긋남
  const within = priced
    .filter((item) => item.total <= budgetManwon)
    .sort((a, b) => a.trade.amountManwon - b.trade.amountManwon)
  const outside = priced.filter((item) => item.total > budgetManwon)
  const count = (items: typeof priced) =>
    items.reduce((sum, item) => sum + item.trade.tradeCount, 0)

  // 경사지 단지는 지하층이 반대편에서 지상
  //   - 낮은 층이 싸다는 풀이에 지하층을 넣으면 틀린 말이 됨
  const ground = within.flatMap((item) =>
    item.trade.floor >= 1
      ? Array<number>(item.trade.tradeCount).fill(item.trade.floor)
      : [],
  )
  const withinCount = count(within)
  const outsideFloors = outside
    .filter((item) => item.trade.floor >= 1)
    .map((item) => item.trade.floor)

  let verdict: Verdict
  if (outside.length === 0) verdict = { kind: 'comfortable' }
  else if (within.length === 0) {
    verdict = {
      kind: 'over',
      gapManwon: priced[0].total - budgetManwon,
      gapIsLowerBound: false,
    }
  } else verdict = { kind: 'partial' }

  return {
    verdict,
    withinCount,
    floors: ground.slice(0, FLOOR_LIST_MAX),
    moreCount: Math.max(0, ground.length - FLOOR_LIST_MAX),
    belowGroundCount: withinCount - ground.length,
    lowFloorsOnly:
      ground.length > 0 &&
      ground.length === withinCount &&
      outsideFloors.length === outside.length &&
      Math.max(...ground) < Math.min(...outsideFloors),
  }
}

// trades는 한 평형의 거래
//   - 정정으로 대체된 행은 유효가 아니라 세지 않음
export function summarizeGroup(
  trades: readonly IndicatorTrade[],
  input: {
    window: TradeWindow
    budgetManwon: number | null
    policy: CostPolicy
  },
): GroupSummary {
  const valid = trades.filter(isValid)
  const recent = valid.filter((trade) => inWindow(trade, input.window))
  if (recent.length === 0) {
    const months = valid
      .map((trade) => dealYm(trade.dealDate))
      .filter((ym): ym is string => ym !== null)
      .sort()
    const count = (items: IndicatorTrade[]) =>
      items.reduce((sum, trade) => sum + trade.tradeCount, 0)
    return {
      kind: 'no_trade',
      lastValidYm: months.at(-1) ?? null,
      excludedCount: count(
        trades.filter(
          (trade) =>
            inWindow(trade, input.window) &&
            !isValid(trade) &&
            classifyTrade(trade.flags) !== '정정됨',
        ),
      ),
      afterWindowCount: count(
        valid.filter((trade) => {
          const ym = dealYm(trade.dealDate)
          return ym !== null && ym > input.window.endYm
        }),
      ),
    }
  }

  const prices = recent.map((trade) => trade.amountManwon)
  return {
    kind: 'traded',
    validCount: recent.reduce((sum, trade) => sum + trade.tradeCount, 0),
    minPriceManwon: Math.min(...prices),
    maxPriceManwon: Math.max(...prices),
    fit:
      input.budgetManwon !== null && Number.isSafeInteger(input.budgetManwon)
        ? fitBudget(recent, input.budgetManwon, input.policy)
        : null,
  }
}

function formatYm(ym: string): string {
  return `${ym.slice(0, 4)}.${ym.slice(4)}`
}

// 최근 1년에 유효 거래가 없는 까닭을 알리는 문장
//   - 목록에 거래가 보이는데 거래가 없었다고 말하지 않음
//     - 해제와 직거래는 목록에 보이지만 시세에는 넣지 않은 거래
//     - 이번 달 계약은 목록에 보이지만 지난달까지의 창 밖
export function noTradeSentences(
  summary: Extract<GroupSummary, { kind: 'no_trade' }>,
): string[] {
  const lines = ['지난달까지 1년간 시세 판정에 쓸 거래가 없었습니다.']
  if (summary.excludedCount > 0) {
    lines.push(
      `그 기간의 해제된 거래와 직거래 ${summary.excludedCount}건은 제외했습니다.`,
    )
  }
  if (summary.afterWindowCount > 0) {
    lines.push(
      `이번 달 계약 ${summary.afterWindowCount}건은 아직 신고되는 중이라 넣지 않았습니다.`,
    )
  } else if (summary.lastValidYm !== null) {
    lines.push(`마지막 유효 거래는 ${formatYm(summary.lastValidYm)}입니다.`)
  }
  return lines
}

// 예산 안의 거래 수와 그 층을 알리는 문장
//   - 층은 일부만 예산 안일 때만 나열
//     - 전부 안이거나 전부 밖이면 층이 판단에 쓰이지 않음
export function budgetSentences(
  summary: Extract<GroupSummary, { kind: 'traded' }>,
  budgetManwon: number,
): string[] {
  const { fit } = summary
  if (fit === null) return []
  const lines = [
    `부대비용을 더해 예산 ${formatManwon(budgetManwon)} 안에 드는 거래는 ${summary.validCount}건 중 ${fit.withinCount}건입니다.`,
  ]
  if (fit.verdict.kind !== 'partial') return lines

  if (fit.floors.length > 0) {
    const floors = fit.floors.map(formatFloor).join(', ')
    lines.push(
      fit.moreCount > 0
        ? `집값이 낮은 순으로 ${floors} 외 ${fit.moreCount}건입니다.`
        : fit.floors.length === 1
          ? `${floors}입니다.`
          : `각각 ${floors}입니다.`,
    )
  }
  if (fit.belowGroundCount > 0) {
    lines.push(`지하층 ${fit.belowGroundCount}건은 층 나열에서 뺐습니다.`)
  }
  return lines
}

// 일부만 예산 안이고 그 층이 전부 낮은 쪽일 때만 붙이는 풀이
//   - 층과 가격의 순서가 섞여 있으면 사실이 아닌 말이 됨
export const LOW_FLOOR_NOTES: Record<Lean, string> = {
  residence: '저층을 감수하면 예산 안에서 가능합니다',
  asset: '층에 따라 매수 가격이 달라진 평형입니다',
}

export function lowFloorNotes(
  summary: GroupSummary,
): Record<Lean, string> | null {
  if (summary.kind !== 'traded' || summary.fit === null) return null
  const { fit } = summary
  return fit.verdict.kind === 'partial' && fit.lowFloorsOnly
    ? LOW_FLOOR_NOTES
    : null
}

// 최근 계약부터 늘어놓은 목록에서 가장 최근 유효 거래
export function latestValidTrade<T extends IndicatorTrade>(
  trades: readonly T[],
): T | null {
  return trades.find(isValid) ?? null
}

export type PriceChange = {
  // 가장 최근 유효 거래의 금액에서 그 앞 유효 거래의 금액을 뺀 값
  diffManwon: number
  latestDate: string
  previousDate: string
}

// trades는 최근 계약부터 늘어놓은 한 평형의 거래
//   - 해제와 직거래는 건너뜀
//   - 가장 최근 행에 거래가 여러 건이면 직전 거래는 같은 행의 다른 거래
//     - 같은 날 같은 금액이라 차이는 0
//   - 유효 거래가 둘에 못 미치면 null
export function latestChange(
  trades: readonly IndicatorTrade[],
): PriceChange | null {
  const [latest, next] = trades.filter(isValid)
  if (latest === undefined) return null
  const previous = latest.tradeCount > 1 ? latest : next
  if (previous === undefined) return null
  return {
    diffManwon: latest.amountManwon - previous.amountManwon,
    latestDate: latest.dealDate,
    previousDate: previous.dealDate,
  }
}

export function changeSentence(change: PriceChange): string {
  if (change.diffManwon === 0) return '직전 거래와 같은 금액'
  const gap = formatManwon(Math.abs(change.diffManwon))
  return change.diffManwon < 0
    ? `직전 거래보다 ${gap} 낮음`
    : `직전 거래보다 ${gap} 높음`
}

// 가장 최근 거래 하나로 예산 판정이 바뀌었으면 그 사실을 알리는 문장
//   - 그 거래를 뺀 판정과 넣은 판정을 비교
//   - 금액의 방향과 판정이 바뀐 방향이 같을 때만
//     - 내렸는데 초과에서 일부 가능으로
//     - 올랐는데 여유에서 일부 가능으로
//   - 그 거래가 창 밖이면 판정에 들어가지 않으므로 null
export function crossingSentence(
  trades: readonly IndicatorTrade[],
  input: {
    window: TradeWindow
    budgetManwon: number | null
    policy: CostPolicy
  },
): string | null {
  const change = latestChange(trades)
  if (change === null || change.diffManwon === 0) return null
  const latestIndex = trades.findIndex(isValid)
  if (!inWindow(trades[latestIndex], input.window)) return null

  const after = summarizeGroup(trades, input)
  const before = summarizeGroup(
    trades.filter((_, index) => index !== latestIndex),
    input,
  )
  if (before.kind !== 'traded' || after.kind !== 'traded') return null
  if (before.fit === null || after.fit === null) return null
  if (after.fit.verdict.kind !== 'partial') return null

  if (change.diffManwon < 0 && before.fit.verdict.kind === 'over') {
    return '이 하락으로 초과에서 일부 가능으로 바뀌었습니다'
  }
  if (change.diffManwon > 0 && before.fit.verdict.kind === 'comfortable') {
    return '이 상승으로 여유에서 일부 가능으로 바뀌었습니다'
  }
  return null
}

export type ThinNote =
  // 신고 기한 안의 유효 거래가 있어 건수를 시장 사정으로 단정하지 않음
  { kind: 'pending'; message: string } | { kind: 'thin'; message: string }

export const COUNT_UNSETTLED_MESSAGE =
  '최근 거래는 아직 신고되는 중이라 건수가 확정되지 않았습니다'

// 유효 거래가 한두 건일 때의 안내
//   - 신고 기한 안의 유효 거래가 있으면 표본이 얇다는 경고를 하지 않음
//     - 건수가 적은 까닭이 신고가 덜 들어온 것일 수 있음
//   - 기한을 모르면 경고를 그대로 냄
export function thinNote(
  trades: readonly IndicatorTrade[],
  input: {
    validCount: number
    asOfIso: string | null
    deadlineDays: number | null
  },
): ThinNote | null {
  const message = thinSampleMessage(input.validCount)
  if (message === null) return null
  const { deadlineDays } = input
  const pending =
    deadlineDays !== null &&
    trades.some(
      (trade) =>
        isValid(trade) &&
        isReportPending(trade.dealDate, input.asOfIso, deadlineDays),
    )
  return pending
    ? { kind: 'pending', message: COUNT_UNSETTLED_MESSAGE }
    : { kind: 'thin', message }
}

// 직선거리를 걷는 시간으로
//   - 올림
//   - 거리나 속도가 양수가 아니면 null
export function walkMinutes(
  meters: number,
  metersPerMinute: number,
): number | null {
  if (!Number.isFinite(meters) || meters < 0) return null
  if (!Number.isFinite(metersPerMinute) || metersPerMinute <= 0) return null
  return Math.max(1, Math.ceil(meters / metersPerMinute))
}

export type IndicatorKey =
  'school' | 'station' | 'management' | 'change' | 'jeonse'

// 관점마다 지표를 보이는 순서
//   - 화면은 이 표를 읽기만 함
//   - 관점을 정하지 않은 사람에게는 거주 관점의 순서
export const INDICATOR_ORDER: Record<Lean, IndicatorKey[]> = {
  residence: ['school', 'station', 'management', 'change', 'jeonse'],
  asset: ['change', 'jeonse', 'school', 'station', 'management'],
}

// 같은 거리를 관점마다 다르게 읽는 한 줄
//   - 거리가 얼마든 맞는 말만 둠
//     - 가깝다, 역세권이다 같은 말은 기준 거리가 있어야 쓸 수 있음
export const DISTANCE_NOTES: Record<
  'school' | 'station',
  Record<Lean, string>
> = {
  school: {
    residence: '통학 경로는 임장 때 직접 걸어 확인해 보세요',
    asset: '학군 수요를 볼 때 참고하는 거리입니다',
  },
  station: {
    residence: '출퇴근 경로로 볼 거리입니다',
    asset: '임대 수요와 가격 선반영을 함께 볼 거리입니다',
  },
}
