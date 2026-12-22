import { formatManwon } from './budget-input'
import { calculateAcquisitionCost, type CostPolicy } from './cost'
import type { PriceCeilings } from './search-query'

// 예산 적합도 판정
//   - 예산과 비교하는 값은 집값에 법정 부대비용을 더한 총액
//   - 기준선은 사용자의 예산 하나
//   - 금액은 만원 단위 정수

export type Verdict =
  | { kind: 'comfortable' }
  | { kind: 'partial' }
  // gapManwon은 가장 싼 거래의 총액이 예산을 넘는 금액
  //   - gapIsLowerBound가 true면 실제 차이는 이 값 이상
  | { kind: 'over'; gapManwon: number; gapIsLowerBound: boolean }
  // 거래는 있으나 면적을 몰라 부대비용이 정해지지 않는 경우
  | { kind: 'undecided' }
  | { kind: 'no_trade' }

export type VerdictInput = {
  budgetManwon: number
  validCount: number | null
  minPriceManwon: number | null
  maxPriceManwon: number | null
  minAreaM2: number | null
  maxAreaM2: number | null
}

function totalManwon(
  priceManwon: number,
  areaM2: number,
  policy: CostPolicy,
): number {
  return (
    priceManwon +
    calculateAcquisitionCost({ priceManwon, exclusiveAreaM2: areaM2 }, policy)
      .totalManwon
  )
}

// 부대비용이 달라지는 면적 경계의 양쪽을 대표하는 면적
function areaSides(policy: CostPolicy): { upTo: number; above: number } {
  const boundary = policy.ruralSpecialTax.appliesAboveExclusiveAreaM2
  return { upTo: boundary, above: boundary + 1 }
}

// 부대비용을 더해도 예산 안에 드는 가장 큰 집값
//   - 집값이 1만원 오를 때 총액이 줄지 않아야 이분 탐색이 성립
//   - 중개보수 구간의 요율이 바뀌면 이 전제를 다시 확인할 것
function ceilingFor(
  budgetManwon: number,
  areaM2: number,
  policy: CostPolicy,
): number {
  let low = 0
  let high = budgetManwon
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (totalManwon(middle, areaM2, policy) <= budgetManwon) low = middle
    else high = middle - 1
  }
  return low
}

// 목록 조회에 넘길 가격 상한
//   - DB는 이 정수와의 비교만 함
//   - 예산이 정수가 아니거나 0 이하면 상한은 0
export function priceCeilings(
  budgetManwon: number,
  policy: CostPolicy,
): PriceCeilings {
  const boundaryAreaM2 = policy.ruralSpecialTax.appliesAboveExclusiveAreaM2
  if (!Number.isSafeInteger(budgetManwon) || budgetManwon <= 0) {
    return { boundaryAreaM2, upToBoundary: 0, aboveBoundary: 0 }
  }
  const sides = areaSides(policy)
  return {
    boundaryAreaM2,
    upToBoundary: ceilingFor(budgetManwon, sides.upTo, policy),
    aboveBoundary: ceilingFor(budgetManwon, sides.above, policy),
  }
}

function isPrice(value: number | null): value is number {
  return value !== null && Number.isSafeInteger(value) && value > 0
}

function isArea(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0
}

// 거래가 없으면 판정하지 않음
//   - 판정의 근거가 되는 가격이 없음
// 그룹의 면적이 경계 양쪽에 걸치면 총액을 범위로 봄
//   - 최저가와 최고가가 어느 면적의 거래인지 통계에 없음
//   - 범위의 어느 값으로도 결론이 같을 때만 판정
export function judgeAffordability(
  input: VerdictInput,
  policy: CostPolicy,
): Verdict {
  if (input.validCount === null || input.validCount <= 0) {
    return { kind: 'no_trade' }
  }
  const { minPriceManwon, maxPriceManwon, minAreaM2, maxAreaM2 } = input
  if (
    !isPrice(minPriceManwon) ||
    !isPrice(maxPriceManwon) ||
    !isArea(minAreaM2) ||
    !isArea(maxAreaM2) ||
    !Number.isSafeInteger(input.budgetManwon)
  ) {
    return { kind: 'undecided' }
  }

  const boundary = policy.ruralSpecialTax.appliesAboveExclusiveAreaM2
  const sides = areaSides(policy)
  const lowArea = minAreaM2 > boundary ? sides.above : sides.upTo
  const highArea = maxAreaM2 > boundary ? sides.above : sides.upTo
  const budget = input.budgetManwon

  const cheapestLow = totalManwon(minPriceManwon, lowArea, policy)
  if (budget < cheapestLow) {
    return {
      kind: 'over',
      gapManwon: cheapestLow - budget,
      gapIsLowerBound: lowArea !== highArea,
    }
  }
  if (budget >= totalManwon(maxPriceManwon, highArea, policy)) {
    return { kind: 'comfortable' }
  }
  const cheapestHigh = totalManwon(minPriceManwon, highArea, policy)
  const dearestLow = totalManwon(maxPriceManwon, lowArea, policy)
  if (budget >= cheapestHigh && budget < dearestLow) {
    return { kind: 'partial' }
  }
  return { kind: 'undecided' }
}

export type VerdictText = {
  badge: string | null
  message: string
}

// 판정마다 화면에 보일 배지와 문장
//   - 배지 이름은 셋뿐
//   - 판정하지 않은 경우는 배지 없이 이유만 알림
export function describeVerdict(verdict: Verdict): VerdictText {
  switch (verdict.kind) {
    case 'comfortable':
      return {
        badge: '여유',
        message: '모두 현재 예산 범위 내 안정적으로 들어옵니다',
      }
    case 'partial':
      return {
        badge: '일부 가능',
        message:
          '예산 범위에 일부 가능합니다. 층수와 향, 발코니 확장 유무에 따라 판단이 달라집니다',
      }
    case 'over': {
      const gap = formatManwon(verdict.gapManwon)
      return {
        badge: '초과',
        message: verdict.gapIsLowerBound
          ? `가장 저렴한 층의 실거래 거래 내역도 예산을 ${gap} 이상 초과하는 구간입니다`
          : `가장 저렴한 층의 실거래 거래 내역도 예산을 ${gap} 초과하는 구간입니다`,
      }
    }
    case 'undecided':
      return {
        badge: null,
        message:
          '이 평형은 면적에 따라 세금이 달라져 예산 판정을 하지 않았습니다.',
      }
    case 'no_trade':
      return {
        badge: null,
        message: '최근 1년간 거래가 없어 예산 판정을 하지 않았습니다.',
      }
  }
}

// 예산과 차이가 가장 작은 초과 그룹부터 count개
//   - 초과가 아닌 것은 뺌
//   - 차이가 같으면 받은 순서를 지킴
export function closestOver<T>(
  items: { verdict: Verdict; value: T }[],
  count: number,
): T[] {
  const over: { gap: number; value: T }[] = []
  for (const { verdict, value } of items) {
    if (verdict.kind === 'over') over.push({ gap: verdict.gapManwon, value })
  }
  return over
    .sort((a, b) => a.gap - b.gap)
    .slice(0, Math.max(0, count))
    .map((item) => item.value)
}
