import { describe, expect, it } from 'vitest'
import {
  AMOUNT_ERROR_MESSAGES,
  BUDGET_AMOUNT_FIELDS,
  FIRST_HOME_OPTIONS,
  MAX_MANWON,
  formatManwon,
  isBudgetAmountQuestionId,
  parseManwon,
} from './budget-input'

describe('parseManwon', () => {
  it.each([
    ['0', 0],
    ['32000', 32000],
    ['32,000', 32000],
    ['1,234,567', 1234567],
    [' 5000 ', 5000],
    ['007', 7],
    ['9999999', MAX_MANWON],
  ])('%j는 %d만원', (raw, value) => {
    expect(parseManwon(raw)).toEqual({ ok: true, value })
  })

  it.each(['', '   '])('%j는 빈 값', (raw) => {
    expect(parseManwon(raw)).toEqual({ ok: false, reason: 'empty' })
  })

  it.each([
    '3.2',
    '-5',
    '+5',
    '1e3',
    '0x10',
    '3억',
    '32000만원',
    '3 2000',
    '32,00',
    '3,2000',
    ',320',
    '320,',
    '1234,567',
    'a32000',
    '32000a',
  ])('%j는 정수가 아닌 값', (raw) => {
    expect(parseManwon(raw)).toEqual({ ok: false, reason: 'not_integer' })
  })

  it.each(['10000000', '10,000,000', '320000000', '9'.repeat(30)])(
    '%j는 너무 큰 값',
    (raw) => {
      expect(parseManwon(raw)).toEqual({ ok: false, reason: 'too_large' })
    },
  )
})

describe('formatManwon', () => {
  it.each([
    [0, '0원'],
    [1, '1만원'],
    [5000, '5000만원'],
    [9999, '9999만원'],
    [10000, '1억원'],
    [10001, '1억 1만원'],
    [32000, '3억 2000만원'],
    [100000, '10억원'],
    [MAX_MANWON, '999억 9999만원'],
  ])('%d만원은 %s', (manwon, text) => {
    expect(formatManwon(manwon)).toBe(text)
  })
})

describe('문구와 문항 짝', () => {
  it('오류 문구는 이유마다 있고 서로 다르다', () => {
    const messages = Object.values(AMOUNT_ERROR_MESSAGES)
    expect(messages).toHaveLength(3)
    expect(new Set(messages).size).toBe(3)
    expect(messages.every((message) => message.trim() !== '')).toBe(true)
  })

  it('너무 큰 값의 문구는 넣을 수 있는 가장 큰 금액을 말한다', () => {
    expect(AMOUNT_ERROR_MESSAGES.too_large).toContain('999억 9999만원')
  })

  it('금액 문항은 q5, q6, q7이고 필드 이름이 서로 다르다', () => {
    expect(Object.keys(BUDGET_AMOUNT_FIELDS)).toEqual(['q5', 'q6', 'q7'])
    const names = Object.values(BUDGET_AMOUNT_FIELDS).map((f) => f.name)
    expect(names).toEqual(['cash', 'income', 'existingDebt'])
    for (const field of Object.values(BUDGET_AMOUNT_FIELDS)) {
      expect(field.hint.trim()).not.toBe('')
    }
  })

  it.each([
    ['q5', true],
    ['q7', true],
    ['q4', false],
    ['q8', false],
    ['toString', false],
  ])('isBudgetAmountQuestionId(%j) = %s', (id, expected) => {
    expect(isBudgetAmountQuestionId(id)).toBe(expected)
  })

  it('생애 첫 주택 선택지는 네와 아니요', () => {
    expect(FIRST_HOME_OPTIONS).toEqual([
      { id: 'yes', label: '네' },
      { id: 'no', label: '아니요' },
    ])
  })
})
