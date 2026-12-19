import { describe, expect, it } from 'vitest'
import { MAX_MANWON } from './budget-input'
import {
  budgetRequestSchema,
  todayInSeoul,
  budgetRequestFrom,
  budgetResponseSchema,
  dsrRepaymentCeilingManwon,
  isSameBudgetRequest,
} from './budget-request'

const VALID = {
  cashManwon: 30000,
  incomeManwon: 10000,
  existingDebtManwon: 0,
  firstHome: false,
}

describe('budgetRequestSchema', () => {
  it('올바른 본문은 그대로 통과한다', () => {
    expect(budgetRequestSchema.parse(VALID)).toEqual(VALID)
  })

  it('0과 상한은 통과한다', () => {
    expect(
      budgetRequestSchema.safeParse({
        ...VALID,
        cashManwon: 0,
        incomeManwon: MAX_MANWON,
      }).success,
    ).toBe(true)
  })

  it.each([
    ['cashManwon', -1],
    ['cashManwon', MAX_MANWON + 1],
    ['incomeManwon', 1.5],
    ['incomeManwon', '10000'],
    ['existingDebtManwon', null],
    ['existingDebtManwon', Number.NaN],
    ['firstHome', 'yes'],
    ['firstHome', 1],
  ])('%s가 %j이면 거절', (key, value) => {
    expect(
      budgetRequestSchema.safeParse({ ...VALID, [key]: value }).success,
    ).toBe(false)
  })

  it.each(['cashManwon', 'incomeManwon', 'existingDebtManwon', 'firstHome'])(
    '%s가 빠지면 거절',
    (key) => {
      const body: Record<string, unknown> = { ...VALID }
      delete body[key]
      expect(budgetRequestSchema.safeParse(body).success).toBe(false)
    },
  )

  it('모르는 키가 있으면 거절', () => {
    expect(
      budgetRequestSchema.safeParse({ ...VALID, userId: 'someone-else' })
        .success,
    ).toBe(false)
  })

  it.each([null, [], 'text', 3])('본문이 %j이면 거절', (body) => {
    expect(budgetRequestSchema.safeParse(body).success).toBe(false)
  })
})

describe('todayInSeoul', () => {
  it.each([
    // UTC 시각, 한국 날짜
    ['2026-12-19T00:00:00Z', '2026-12-19'],
    ['2026-12-19T14:59:59Z', '2026-12-19'],
    ['2026-12-19T15:00:00Z', '2026-12-20'],
    ['2026-12-31T15:00:00Z', '2027-01-01'],
    ['2027-02-28T15:00:00Z', '2027-03-01'],
  ])('%s -> %s', (utc, expected) => {
    expect(todayInSeoul(new Date(utc))).toBe(expected)
  })
})

describe('budgetRequestFrom', () => {
  const filled = {
    cash: '32,000',
    income: '8500',
    existingDebt: '0',
    firstHome: 'yes',
  } as const

  it('입력칸의 글자를 만원 단위 정수와 참거짓으로 바꾼다', () => {
    expect(budgetRequestFrom(filled)).toEqual({
      cashManwon: 32000,
      incomeManwon: 8500,
      existingDebtManwon: 0,
      firstHome: true,
    })
  })

  it('아니요는 false', () => {
    expect(budgetRequestFrom({ ...filled, firstHome: 'no' })?.firstHome).toBe(
      false,
    )
  })

  it.each([
    ['현금이 빔', { cash: '' }],
    ['소득이 소수', { income: '8.5' }],
    ['상환액이 너무 큼', { existingDebt: '320000000' }],
    ['첫 주택 여부를 고르지 않음', { firstHome: null }],
  ])('%s -> null', (_name, patch) => {
    expect(budgetRequestFrom({ ...filled, ...patch })).toBeNull()
  })

  it('만든 본문은 요청 스키마를 통과한다', () => {
    expect(
      budgetRequestSchema.safeParse(budgetRequestFrom(filled)).success,
    ).toBe(true)
  })
})

describe('isSameBudgetRequest', () => {
  const base = {
    cashManwon: 32000,
    incomeManwon: 8500,
    existingDebtManwon: 0,
    firstHome: true,
  }

  it('네 값이 모두 같으면 같다', () => {
    expect(isSameBudgetRequest(base, { ...base })).toBe(true)
  })

  it.each([
    ['현금', { cashManwon: 32001 }],
    ['소득', { incomeManwon: 8501 }],
    ['상환액', { existingDebtManwon: 1 }],
    ['첫 주택 여부', { firstHome: false }],
  ])('%s만 달라도 다르다', (_name, patch) => {
    expect(isSameBudgetRequest(base, { ...base, ...patch })).toBe(false)
  })
})

describe('budgetResponseSchema', () => {
  const ok = {
    maxPriceManwon: 75514,
    loanManwon: 45514,
    bindingConstraint: 'dsr',
    stressRateInPeriod: true,
    asOf: '2026-12-19',
  }

  it('계산 응답을 받는다', () => {
    expect(budgetResponseSchema.safeParse(ok).success).toBe(true)
  })

  it.each(['ltv', 'first_home_ltv', 'dsr', 'amount_cap'])(
    '걸린 제약 %s를 받는다',
    (bindingConstraint) => {
      expect(
        budgetResponseSchema.safeParse({ ...ok, bindingConstraint }).success,
      ).toBe(true)
    },
  )

  it('대출 0원도 받는다', () => {
    expect(
      budgetResponseSchema.safeParse({
        ...ok,
        maxPriceManwon: 0,
        loanManwon: 0,
      }).success,
    ).toBe(true)
  })

  it.each([
    ['오류 응답', { error: 'save_failed' }],
    ['음수 금액', { ...ok, loanManwon: -1 }],
    ['음수 집값', { ...ok, maxPriceManwon: -1 }],
    ['소수 금액', { ...ok, maxPriceManwon: 75514.5 }],
    ['모르는 제약', { ...ok, bindingConstraint: 'income' }],
    ['날짜가 아닌 기준일', { ...ok, asOf: '2026-13-01' }],
    ['참거짓이 아닌 기간 표시', { ...ok, stressRateInPeriod: 'true' }],
  ])('%s은 거절한다', (_name, body) => {
    expect(budgetResponseSchema.safeParse(body).success).toBe(false)
  })
})

describe('dsrRepaymentCeilingManwon', () => {
  it.each([
    [10000, 40, 4000],
    [8500, 40, 3400],
    [0, 40, 0],
    [1, 40, 0],
    [1234, 40, 493],
    [3, 40, 1],
  ])('소득 %i, DSR %i%% -> %i', (income, percent, expected) => {
    expect(dsrRepaymentCeilingManwon(income, percent)).toBe(expected)
  })
})
