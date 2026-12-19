import { describe, expect, it } from 'vitest'
import { MAX_MANWON } from './budget-input'
import { budgetRequestSchema, todayInSeoul } from './budget-request'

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
