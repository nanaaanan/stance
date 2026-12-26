import { describe, expect, it } from 'vitest'
import { annualRepaymentFactor } from './budget'
import {
  assessStress,
  formatMonthly,
  limitAnswerSentence,
  loanFor,
  STRUCTURE_LABELS,
  type StressInput,
  type StressResult,
} from './stress'

const POLICY = { mortgageRatePercent: 5, termYears: 30, dsrLimitPercent: 40 }
const SCENARIO = { priceDropPercent: 20, rateRisePercentPoint: 2 }

function input(over: Partial<StressInput>): StressInput {
  return {
    priceManwon: 100000,
    costManwon: 4000,
    cashManwon: 54000,
    incomeManwon: 10000,
    existingDebtManwon: 0,
    ...over,
  }
}

function loan(result: StressResult | null) {
  if (result === null || result.kind !== 'loan') {
    throw new Error('대출이 있어야 하는 경우')
  }
  return result
}

// 원리금이 꼭 room이 되는 연소득을 거꾸로 구함
//   - 기대값을 숫자로 적지 않음
function yearly(loanManwon: number, ratePercent: number): number {
  return loanManwon * annualRepaymentFactor(ratePercent, POLICY.termYears)
}

describe('loanFor', () => {
  it('집값과 부대비용에서 현금을 뺀 돈', () => {
    expect(loanFor(input({}))).toBe(50000)
  })

  it('현금이 더 많으면 0', () => {
    expect(loanFor(input({ cashManwon: 104000 }))).toBe(0)
    expect(loanFor(input({ cashManwon: 200000 }))).toBe(0)
  })
})

describe('assessStress', () => {
  it('빌릴 돈이 없으면 대출 없음', () => {
    expect(
      assessStress(input({ cashManwon: 104000 }), POLICY, SCENARIO),
    ).toEqual({ kind: 'no_loan' })
  })

  it('집값이 양수가 아니면 계산하지 않음', () => {
    expect(assessStress(input({ priceManwon: 0 }), POLICY, SCENARIO)).toBeNull()
  })

  it('월 상환액은 원리금균등, 나빠진 쪽은 금리를 올려 계산', () => {
    const result = loan(assessStress(input({}), POLICY, SCENARIO))
    expect(result.loanManwon).toBe(50000)
    expect(result.now.ratePercent).toBe(5)
    expect(result.stressed.ratePercent).toBe(7)
    expect(result.now.monthlyManwon).toBe(Math.round(yearly(50000, 5) / 12))
    expect(result.stressed.monthlyManwon).toBe(
      Math.round(yearly(50000, 7) / 12),
    )
    expect(result.stressed.monthlyManwon).toBeGreaterThan(
      result.now.monthlyManwon,
    )
  })

  it('담보 대비 대출은 같은 대출을 내린 집값으로 나눔', () => {
    const result = loan(assessStress(input({}), POLICY, SCENARIO))
    expect(result.now.priceManwon).toBe(100000)
    expect(result.stressed.priceManwon).toBe(80000)
    expect(result.now.loanToValuePercent).toBe(50)
    expect(result.stressed.loanToValuePercent).toBe(63)
  })

  it('월 상환액이 소득에서 차지하는 비율', () => {
    const result = loan(assessStress(input({}), POLICY, SCENARIO))
    // 5%, 30년의 한 해 상환액은 대출의 약 6.44%
    expect(result.incomeSharePercent).toBe(32)
    expect(
      loan(assessStress(input({ incomeManwon: 0 }), POLICY, SCENARIO))
        .incomeSharePercent,
    ).toBeNull()
  })

  it('상환 상한에서 기존 원리금을 뺀 금액으로 구조를 나눔', () => {
    // 상한 4000 - 기존 600 = 3400
    const result = loan(
      assessStress(input({ existingDebtManwon: 600 }), POLICY, SCENARIO),
    )
    expect(result.roomManwon).toBe(3400)
    // 5%의 원리금 약 3221, 7%의 원리금 약 3992, 7%의 이자 3500
    expect(yearly(50000, 5)).toBeLessThan(3400)
    expect(yearly(50000, 7)).toBeGreaterThan(3400)
    expect(result.now.structure).toBe('covers_all')
    expect(result.stressed.structure).toBe('covers_none')
  })

  it('원리금은 넘고 이자는 감당하면 이자만 감당', () => {
    // 7%의 이자 3500 <= 3600 < 7%의 원리금
    const result = loan(
      assessStress(input({ existingDebtManwon: 400 }), POLICY, SCENARIO),
    )
    expect(result.roomManwon).toBe(3600)
    expect(result.now.structure).toBe('covers_all')
    expect(result.stressed.structure).toBe('covers_interest')
  })

  it('대출이 작아도 비율은 반올림 전의 상환액으로 구함', () => {
    // 대출 100, 한 해 상환액 약 6.44, 소득 10이면 64%
    const result = loan(
      assessStress(
        input({ cashManwon: 103900, incomeManwon: 10 }),
        POLICY,
        SCENARIO,
      ),
    )
    expect(result.loanManwon).toBe(100)
    expect(result.incomeSharePercent).toBe(64)
  })

  it('원리금 경계의 양쪽', () => {
    // 5%의 원리금은 3220과 3221 사이
    const at = (roomManwon: number) =>
      loan(
        assessStress(
          input({ existingDebtManwon: 4000 - roomManwon }),
          POLICY,
          SCENARIO,
        ),
      ).now.structure
    expect(Math.floor(yearly(50000, 5))).toBe(3220)
    expect(at(3221)).toBe('covers_all')
    expect(at(3220)).toBe('covers_interest')
  })

  it('이자가 감당할 금액과 같으면 이자만 감당, 1만원 모자라면 부족', () => {
    // 7%의 첫 해 이자는 정확히 3500
    const at = (roomManwon: number) =>
      loan(
        assessStress(
          input({ existingDebtManwon: 4000 - roomManwon }),
          POLICY,
          SCENARIO,
        ),
      ).stressed.structure
    expect(at(3500)).toBe('covers_interest')
    expect(at(3499)).toBe('covers_none')
  })

  it('원리금이 감당할 금액과 같으면 감당', () => {
    const roomManwon = Math.ceil(yearly(50000, 5))
    const incomeManwon = Math.ceil((roomManwon * 100) / 40)
    const result = loan(assessStress(input({ incomeManwon }), POLICY, SCENARIO))
    expect(result.now.structure).toBe('covers_all')
  })

  it('기존 원리금이 상한을 넘으면 감당할 금액은 0', () => {
    const result = loan(
      assessStress(input({ existingDebtManwon: 9000 }), POLICY, SCENARIO),
    )
    expect(result.roomManwon).toBe(0)
    expect(result.now.structure).toBe('covers_none')
  })
})

describe('limitAnswerSentence', () => {
  const format = (manwon: number) => `${manwon}만원`

  it('구조가 바뀌면 앞뒤 이름을 넣음', () => {
    const result = loan(
      assessStress(input({ existingDebtManwon: 400 }), POLICY, SCENARIO),
    )
    expect(limitAnswerSentence(result, format)).toBe(
      "처음에 '한도까지 쓰더라도'라고 답하셨습니다. 그 조건에서 상환 구조가 원리금 감당에서 이자만 감당으로 바뀝니다.",
    )
  })

  it('그대로면 매달 더 갚는 돈을 먼저 말함', () => {
    const result = loan(assessStress(input({}), POLICY, SCENARIO))
    expect(result.stressed.structure).toBe('covers_all')
    const more = result.stressed.monthlyManwon - result.now.monthlyManwon
    expect(more).toBe(65)
    expect(limitAnswerSentence(result, format)).toBe(
      "처음에 '한도까지 쓰더라도'라고 답하셨습니다. 그 조건에서 매달 65만원을 더 갚게 됩니다. 상환 구조는 원리금 감당 그대로입니다.",
    )
  })

  it('이자도 부족한 채 그대로면 그 이름으로 알림', () => {
    const result = loan(
      assessStress(input({ incomeManwon: 0 }), POLICY, SCENARIO),
    )
    expect(result.now.structure).toBe('covers_none')
    expect(limitAnswerSentence(result, format)).toBe(
      "처음에 '한도까지 쓰더라도'라고 답하셨습니다. 그 조건에서 매달 65만원을 더 갚게 됩니다. 상환 구조는 이자도 부족 그대로입니다.",
    )
  })

  it('더 갚는 돈이 1만원이 안 되면 0원이라고 쓰지 않음', () => {
    const tiny = loan(
      assessStress(input({ cashManwon: 103999 }), POLICY, SCENARIO),
    )
    expect(limitAnswerSentence(tiny, format)).toBe(
      "처음에 '한도까지 쓰더라도'라고 답하셨습니다. 그 조건에서 매달 1만원 미만을 더 갚게 됩니다. 상환 구조는 원리금 감당 그대로입니다.",
    )
  })
})

describe('formatMonthly', () => {
  it('반올림해 0이 된 금액을 0원이라고 쓰지 않음', () => {
    const format = (manwon: number) => `${manwon}만원`
    expect(formatMonthly(0, format)).toBe('1만원 미만')
    expect(formatMonthly(1, format)).toBe('1만원')
    const tiny = loan(
      assessStress(input({ cashManwon: 103999 }), POLICY, SCENARIO),
    )
    expect(tiny.loanManwon).toBe(1)
    expect(tiny.now.monthlyManwon).toBe(0)
  })
})

describe('STRUCTURE_LABELS', () => {
  it('화면에 내지 않기로 한 단어가 없음', () => {
    for (const label of Object.values(STRUCTURE_LABELS)) {
      expect(label).not.toMatch(/폰지|투기/)
    }
  })
})
