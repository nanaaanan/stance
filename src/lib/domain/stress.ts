import { annualRepaymentFactor } from './budget'
import { dsrRepaymentCeilingManwon } from './budget-request'

// 집을 산 뒤의 상환 부담과 나빠진 조건에서의 변화
//   - 금액은 만원 단위
//   - 판정의 기준은 대출 조건에서 나오는 값뿐
//     - 원리금, 이자, DSR 규제의 상환 상한

// 상환 구조
//   - covers_all: 원리금을 감당
//   - covers_interest: 이자만 감당
//   - covers_none: 이자도 감당하지 못함
export type RepaymentStructure =
  'covers_all' | 'covers_interest' | 'covers_none'

// 화면에 보이는 이름
//   - 학술 용어를 그대로 내보내지 말 것
export const STRUCTURE_LABELS: Record<RepaymentStructure, string> = {
  covers_all: '원리금 감당',
  covers_interest: '이자만 감당',
  covers_none: '이자도 부족',
}

export type StressScenario = {
  priceDropPercent: number
  rateRisePercentPoint: number
}

export type StressInput = {
  // 계산의 기준이 되는 집값
  priceManwon: number
  // 그 집값의 법정 부대비용
  costManwon: number
  cashManwon: number
  // 연소득
  incomeManwon: number
  // 기존 대출의 연간 원리금
  existingDebtManwon: number
}

export type StressPolicy = {
  mortgageRatePercent: number
  termYears: number
  dsrLimitPercent: number
}

export type RepaymentState = {
  ratePercent: number
  priceManwon: number
  // 한 해에 갚는 원리금
  //   - 반올림하지 않은 값
  yearlyManwon: number
  monthlyManwon: number
  // 대출을 집값으로 나눈 비율(%)
  loanToValuePercent: number
  structure: RepaymentStructure
}

export type StressResult =
  // 현금이 집값과 부대비용을 넘어 빌릴 돈이 없음
  | { kind: 'no_loan' }
  | {
      kind: 'loan'
      loanManwon: number
      // DSR 규제에서 새 대출에 쓸 수 있는 연간 상환액
      roomManwon: number
      // 한 해 상환액이 연소득에서 차지하는 비율(%)
      //   - 반올림한 월 상환액으로 구하지 말 것
      //     - 대출이 작으면 반올림 오차가 비율을 크게 바꿈
      //   - 소득이 0이면 null
      incomeSharePercent: number | null
      now: RepaymentState
      stressed: RepaymentState
    }

// 빌릴 돈
//   - 현금으로 부대비용부터 내고 모자란 집값을 빌리는 것으로 봄
export function loanFor(input: {
  priceManwon: number
  costManwon: number
  cashManwon: number
}): number {
  return Math.max(0, input.priceManwon + input.costManwon - input.cashManwon)
}

function stateAt(
  loanManwon: number,
  priceManwon: number,
  ratePercent: number,
  roomManwon: number,
  termYears: number,
): RepaymentState {
  const yearly = loanManwon * annualRepaymentFactor(ratePercent, termYears)
  // 첫 해의 이자
  //   - 원금을 갚지 않고 이자만 낼 때 한 해에 드는 돈
  const interest = (loanManwon * ratePercent) / 100
  return {
    ratePercent,
    priceManwon,
    yearlyManwon: yearly,
    monthlyManwon: Math.round(yearly / 12),
    loanToValuePercent: Math.round((loanManwon / priceManwon) * 100),
    structure:
      yearly <= roomManwon
        ? 'covers_all'
        : interest <= roomManwon
          ? 'covers_interest'
          : 'covers_none',
  }
}

// 대출 금액은 두 경우에 같음
//   - 집값이 내려도 이미 빌린 돈은 줄지 않음
// 집값이 양수가 아니면 null
export function assessStress(
  input: StressInput,
  policy: StressPolicy,
  scenario: StressScenario,
): StressResult | null {
  if (!(input.priceManwon > 0)) return null
  const loanManwon = loanFor(input)
  if (loanManwon === 0) return { kind: 'no_loan' }

  const roomManwon = Math.max(
    0,
    dsrRepaymentCeilingManwon(input.incomeManwon, policy.dsrLimitPercent) -
      input.existingDebtManwon,
  )
  const now = stateAt(
    loanManwon,
    input.priceManwon,
    policy.mortgageRatePercent,
    roomManwon,
    policy.termYears,
  )
  const stressed = stateAt(
    loanManwon,
    (input.priceManwon * (100 - scenario.priceDropPercent)) / 100,
    policy.mortgageRatePercent + scenario.rateRisePercentPoint,
    roomManwon,
    policy.termYears,
  )
  return {
    kind: 'loan',
    loanManwon,
    roomManwon,
    incomeSharePercent:
      input.incomeManwon > 0
        ? Math.round((now.yearlyManwon * 100) / input.incomeManwon)
        : null,
    now,
    stressed,
  }
}

// 온보딩에서 한도까지 쓰겠다고 답한 사람에게 그 답을 되돌려 주는 문장
//   - 구조가 그대로면 매달 더 갚는 돈을 먼저 말함
//     - 예산 안의 대출은 규제의 스트레스 금리가 이미 걸러 구조가 잘 바뀌지 않음
//     - 그대로라는 말만 하면 한도까지 써도 괜찮다는 뜻으로 읽힘
//   - 더 갚는 돈은 화면에 보이는 두 월 상환액의 차이
//     - 반올림 전의 값으로 구하면 표의 두 숫자와 어긋남
export function limitAnswerSentence(
  result: Extract<StressResult, { kind: 'loan' }>,
  format: (manwon: number) => string,
): string {
  const quote = "처음에 '한도까지 쓰더라도'라고 답하셨습니다."
  const from = STRUCTURE_LABELS[result.now.structure]
  if (result.now.structure === result.stressed.structure) {
    // 금액 글자는 원이나 미만으로 끝나 조사가 을
    const more = formatMonthly(
      result.stressed.monthlyManwon - result.now.monthlyManwon,
      format,
    )
    return `${quote} 그 조건에서 매달 ${more}을 더 갚게 됩니다. 상환 구조는 ${from} 그대로입니다.`
  }
  // 나빠진 쪽의 이름은 둘 다 받침으로 끝나 조사가 으로
  const to = STRUCTURE_LABELS[result.stressed.structure]
  return `${quote} 그 조건에서 상환 구조가 ${from}에서 ${to}으로 바뀝니다.`
}

// 월 상환액을 화면에 보이는 글자로
//   - 반올림해 0이 된 금액을 0원이라고 쓰지 않음
export function formatMonthly(
  monthlyManwon: number,
  format: (manwon: number) => string,
): string {
  return monthlyManwon < 1 ? '1만원 미만' : format(monthlyManwon)
}
