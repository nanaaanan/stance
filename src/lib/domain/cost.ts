import type { Regulation } from '../config'

// 법정 부대비용
//   - 집값에 더해 예산과 비교하는 값
//   - 금액은 만원 단위 정수
//   - 항목마다 만원 미만을 올림
//   - 내리면 실제로 드는 돈보다 작게 나옴

export type CostPolicy = Regulation['cost']

export type AcquisitionCostInput = {
  priceManwon: number
  exclusiveAreaM2: number
}

export type AcquisitionCost = {
  acquisitionTaxManwon: number
  localEducationTaxManwon: number
  ruralSpecialTaxManwon: number
  // 중개보수는 상한
  //   - 실제 금액은 협의로 정해지고 부가세는 별도
  brokerageFeeCapManwon: number
  totalManwon: number
}

// 분수로 적은 비율 [분자, 분모]
type Ratio = readonly [number, number]

// 퍼센트 값을 분수로 바꿈
//   - 소수 둘째 자리까지만 뜻이 있음
function percentRatio(percent: number): Ratio {
  return [Math.round(percent * 100), 10000]
}

// 금액에 비율들을 곱하고 올림
//   - 부동소수로 곱하면 71200 x 1.75%가 1246.0000000000002가 되어 1247로 올라감
//   - 큰 정수로 계산해 딱 떨어지는 값이 올라가지 않게 함
function ceilTimes(amount: number, ratios: Ratio[]): number {
  let numerator = BigInt(amount)
  let denominator = BigInt(1)
  for (const [top, bottom] of ratios) {
    numerator *= BigInt(top)
    denominator *= BigInt(bottom)
  }
  const quotient = numerator / denominator
  const hasRemainder = numerator % denominator !== BigInt(0)
  return Number(hasRemainder ? quotient + BigInt(1) : quotient)
}

// 취득세율
//   - 중간 구간은 집값에 따라 이어지는 세율
//   - 법이 정한 자리에서 반올림한 세율을 써야 신고 세액과 맞음
function acquisitionTaxRatio(
  priceManwon: number,
  tax: CostPolicy['acquisitionTax'],
): Ratio {
  if (priceManwon <= tax.lowUpToManwon) return percentRatio(tax.lowRatePercent)
  if (priceManwon > tax.midUpToManwon) return percentRatio(tax.highRatePercent)

  const { priceMultiplier, priceDivisorManwon, minus, roundDecimals } =
    tax.midFormula
  const scale = 10 ** roundDecimals
  // 세율 = (집값 x 곱수 / 나눗수 - 뺄 값) / 100을 소수 roundDecimals 자리까지 반올림
  const numerator =
    (BigInt(priceManwon) * BigInt(priceMultiplier) -
      BigInt(minus) * BigInt(priceDivisorManwon)) *
    BigInt(scale)
  const denominator = BigInt(100) * BigInt(priceDivisorManwon)
  const rounded =
    (BigInt(2) * numerator + denominator) / (BigInt(2) * denominator)
  return [Number(rounded), scale]
}

function brokerageFeeCap(
  priceManwon: number,
  brokerage: CostPolicy['brokerageCap'],
): number {
  const tier = brokerage.tiers.find(
    (t) => t.priceUnderManwon === null || priceManwon < t.priceUnderManwon,
  )
  if (tier === undefined) {
    throw new RangeError(`중개보수 구간을 찾지 못함: ${priceManwon}`)
  }
  const fee = ceilTimes(priceManwon, [percentRatio(tier.ratePercent)])
  return tier.capManwon === null ? fee : Math.min(fee, tier.capManwon)
}

export function calculateAcquisitionCost(
  input: AcquisitionCostInput,
  policy: CostPolicy,
): AcquisitionCost {
  const { priceManwon, exclusiveAreaM2 } = input
  if (!Number.isSafeInteger(priceManwon) || priceManwon <= 0) {
    throw new RangeError(`priceManwon은 양의 정수(만원)여야 함: ${priceManwon}`)
  }
  if (!Number.isFinite(exclusiveAreaM2) || exclusiveAreaM2 <= 0) {
    throw new RangeError(
      `exclusiveAreaM2는 0보다 큰 수여야 함: ${exclusiveAreaM2}`,
    )
  }

  const taxRatio = acquisitionTaxRatio(priceManwon, policy.acquisitionTax)
  const acquisitionTaxManwon = ceilTimes(priceManwon, [taxRatio])

  // 지방교육세 = 과세표준 x (취득세율의 일부) x 세율
  const education = policy.localEducationTax
  const localEducationTaxManwon = ceilTimes(priceManwon, [
    taxRatio,
    percentRatio(education.acquisitionRateSharePercent),
    percentRatio(education.ratePercent),
  ])

  const rural = policy.ruralSpecialTax
  const ruralSpecialTaxManwon =
    exclusiveAreaM2 > rural.appliesAboveExclusiveAreaM2
      ? ceilTimes(priceManwon, [percentRatio(rural.ratePercent)])
      : 0

  const brokerageFeeCapManwon = brokerageFeeCap(
    priceManwon,
    policy.brokerageCap,
  )

  return {
    acquisitionTaxManwon,
    localEducationTaxManwon,
    ruralSpecialTaxManwon,
    brokerageFeeCapManwon,
    totalManwon:
      acquisitionTaxManwon +
      localEducationTaxManwon +
      ruralSpecialTaxManwon +
      brokerageFeeCapManwon,
  }
}
