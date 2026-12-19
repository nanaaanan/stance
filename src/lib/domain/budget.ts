import type { Config } from '../config'
import { MAX_MANWON } from './budget-input'

// 검토 가능한 금액과 그 금액을 막는 제약
//   - 금액은 전부 만원 단위 정수
//   - 설정과 기준일을 인자로 받음
//   - 파일과 시계를 읽지 않음

export type BudgetInput = {
  cashManwon: number
  // 연소득
  incomeManwon: number
  // 기존 대출의 연간 원리금
  existingDebtManwon: number
  firstHome: boolean
  // 계산 기준일 (YYYY-MM-DD)
  asOf: string
}

// 계산이 쓰는 설정 값만 모은 꼴
export type LoanPolicy = {
  generalLtvPercent: number
  firstHomeLtvPercent: number
  amountCapTiers: { priceUpToManwon: number | null; capManwon: number }[]
  dsrLimitPercent: number
  stressRatePercent: number
  stressPeriodStart: string
  stressPeriodEnd: string
  mortgageRatePercent: number
  termYears: number
}

export type BindingConstraint = 'ltv' | 'first_home_ltv' | 'dsr' | 'amount_cap'

export type BudgetResult = {
  // 검토 가능한 금액
  maxPriceManwon: number
  // 그 금액의 집을 살 때 빌리는 돈 (검토 가능한 금액 - 현금)
  //   - 구간 끝에서 멈춘 경우 그 구간의 금액 한도보다 작을 수 있음
  loanManwon: number
  bindingConstraint: BindingConstraint
  // 기준일이 스트레스 금리 적용 기간 안인지
  //   - 밖이어도 계산은 설정에 적힌 값으로 진행
  //   - 화면이 이 값을 보고 갱신 전 값임을 알림
  stressRateInPeriod: boolean
}

export function loanPolicyFrom(config: Config): LoanPolicy {
  const { ltv, amountCap, dsr, stressRate } = config.regulation.loan
  return {
    generalLtvPercent: ltv.generalPercent,
    firstHomeLtvPercent: ltv.firstHomePercent,
    amountCapTiers: amountCap.tiers,
    dsrLimitPercent: dsr.limitPercent,
    stressRatePercent: stressRate.percent,
    stressPeriodStart: stressRate.periodStart,
    stressPeriodEnd: stressRate.periodEnd,
    mortgageRatePercent: config.market.mortgageRate.ratePercent,
    termYears: config.assumptions.termYears,
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

// 입력칸과 같은 상한을 씀
//   - 그 안에서는 곱셈과 덧셈이 모두 정확한 정수 범위에 머묾
function assertManwon(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > MAX_MANWON) {
    throw new RangeError(
      `${name}은 0 이상 ${MAX_MANWON} 이하의 정수(만원)여야 함: ${value}`,
    )
  }
}

// 대출 1만원을 원리금균등으로 갚을 때 1년에 내는 돈
export function annualRepaymentFactor(
  ratePercent: number,
  termYears: number,
): number {
  const monthlyRate = ratePercent / 100 / 12
  const months = termYears * 12
  return (12 * monthlyRate) / (1 - (1 + monthlyRate) ** -months)
}

// DSR 상한 안에서 새로 빌릴 수 있는 돈
//   - DSR은 실제 금리에 스트레스 금리를 더한 금리로 계산
//   - 만원 미만은 버림
//   - 올리면 상한을 넘는 대출이 나옴
function loanByDsr(input: BudgetInput, policy: LoanPolicy): number {
  const repaymentRoom =
    (input.incomeManwon * policy.dsrLimitPercent) / 100 -
    input.existingDebtManwon
  const factor = annualRepaymentFactor(
    policy.mortgageRatePercent + policy.stressRatePercent,
    policy.termYears,
  )
  return Math.max(0, Math.floor(repaymentRoom / factor))
}

// 대출이 집값 x LTV 이하인 가장 비싼 집값
//   - (집값 - 현금) <= 집값 x LTV를 집값에 대해 푼 것
//   - LTV는 정수 퍼센트라 나눗셈의 두 수가 모두 정수
//   - 그래서 내림에 오차가 없음
function maxPriceByLtv(cashManwon: number, ltvPercent: number): number {
  if (ltvPercent >= 100) return Infinity
  return Math.floor((cashManwon * 100) / (100 - ltvPercent))
}

function tierOf(priceManwon: number, policy: LoanPolicy) {
  return policy.amountCapTiers.find(
    (tier) =>
      tier.priceUpToManwon === null || priceManwon <= tier.priceUpToManwon,
  )
}

export function calculateBudget(
  input: BudgetInput,
  policy: LoanPolicy,
): BudgetResult {
  assertManwon('cashManwon', input.cashManwon)
  assertManwon('incomeManwon', input.incomeManwon)
  assertManwon('existingDebtManwon', input.existingDebtManwon)
  if (!ISO_DATE.test(input.asOf)) {
    throw new RangeError(`asOf는 YYYY-MM-DD여야 함: ${input.asOf}`)
  }

  const cash = input.cashManwon
  const dsrLoan = loanByDsr(input, policy)
  const ltvPrice = maxPriceByLtv(
    cash,
    input.firstHome ? policy.firstHomeLtvPercent : policy.generalLtvPercent,
  )

  // 금액 한도와 LTV가 집값에 따라 달라지므로 구간마다 따로 풂
  //   - 구간 안에서는 세 제약이 모두 한 줄짜리 식이라 반복 대입이 없음
  //   - 위 구간에서 살 수 있으면 그 값이 아래 구간의 값보다 항상 큼
  let maxPrice = 0
  let lowerExclusive = -1
  for (const tier of policy.amountCapTiers) {
    const upper = tier.priceUpToManwon ?? Infinity
    const tierMax = Math.min(
      upper,
      cash + Math.min(tier.capManwon, dsrLoan),
      ltvPrice,
    )
    if (tierMax > lowerExclusive) maxPrice = tierMax
    lowerExclusive = upper
  }

  // 걸린 제약 = 1만원 더 비싼 집을 막는 제약
  //   - 여럿이 함께 막으면 금액 한도, LTV, DSR 순으로 고름
  //   - DSR이 맨 뒤인 이유: 다른 제약도 막고 있으면 소득이 늘어도 금액이 늘지 않음
  const nextPrice = maxPrice + 1
  const nextLoan = nextPrice - cash
  const nextTier = tierOf(nextPrice, policy)
  let bindingConstraint: BindingConstraint = 'dsr'
  if (nextTier !== undefined && nextLoan > nextTier.capManwon) {
    bindingConstraint = 'amount_cap'
  } else if (nextPrice > ltvPrice) {
    bindingConstraint = input.firstHome ? 'first_home_ltv' : 'ltv'
  }

  return {
    maxPriceManwon: maxPrice,
    loanManwon: maxPrice - cash,
    bindingConstraint,
    stressRateInPeriod:
      policy.stressPeriodStart <= input.asOf &&
      input.asOf <= policy.stressPeriodEnd,
  }
}
