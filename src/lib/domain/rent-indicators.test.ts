import { describe, expect, it } from 'vitest'
import {
  jeonseRatio,
  jeonseRatioMissing,
  type JeonseRatioRow,
} from './rent-indicators'

// KST 2026-12-15. 현재 값의 창 끝은 202611
const NOW = new Date('2026-12-15T03:00:00Z')

const base: JeonseRatioRow = {
  ratio: 0.6249,
  jeonseCount: 14,
  tradeValidCount: 8,
  windowStartYm: '202512',
  windowEndYm: '202611',
}

const row = (over: Partial<JeonseRatioRow> = {}) => ({ ...base, ...over })

const PERIOD = '2025.12 - 2026.11'
const OLD = { windowStartYm: '202511', windowEndYm: '202610' }
const none = (
  cause: string,
  period: string | null = PERIOD,
  stale = false,
) => ({
  kind: 'none',
  cause,
  period,
  stale,
})

describe('전세가율', () => {
  it('비율을 백분율 정수로 반올림하고 건수와 기간을 싣는다', () => {
    expect(jeonseRatio(row(), NOW)).toEqual({
      kind: 'value',
      percent: 62,
      jeonseCount: 14,
      tradeCount: 8,
      period: PERIOD,
      stale: false,
    })
  })

  it('반올림 경계에서 올린다', () => {
    expect(jeonseRatio(row({ ratio: 0.625 }), NOW)).toMatchObject({
      percent: 63,
    })
  })

  it('100%를 넘어도 값 그대로 낸다', () => {
    expect(jeonseRatio(row({ ratio: 1.04 }), NOW)).toMatchObject({
      kind: 'value',
      percent: 104,
    })
  })

  it('창의 끝이 지난달이 아니면 오래된 값으로 표시한다', () => {
    expect(jeonseRatio(row(OLD), NOW)).toMatchObject({
      kind: 'value',
      stale: true,
      period: '2025.11 - 2026.10',
    })
  })

  it('뷰에 행이 없으면 매매 집계가 없는 것이다', () => {
    expect(jeonseRatio(null, NOW)).toEqual(none('no_trade_stats', null))
  })

  it('전세 건수가 비었으면 전월세 집계가 없는 것이다', () => {
    expect(jeonseRatio(row({ ratio: null, jeonseCount: null }), NOW)).toEqual(
      none('no_rent_stats'),
    )
    expect(jeonseRatio(row({ jeonseCount: null }), NOW)).toEqual(
      none('no_rent_stats'),
    )
  })

  it('집계는 있는데 비율, 전세, 유효 매매 중 하나가 없으면 거래가 없는 것이다', () => {
    for (const over of [
      { ratio: null },
      { ratio: 0 },
      { ratio: -0.5 },
      { ratio: Infinity },
      { jeonseCount: 0 },
      { tradeValidCount: 0 },
      { tradeValidCount: null },
    ]) {
      expect(jeonseRatio(row(over), NOW)).toEqual(none('no_deals'))
    }
  })

  it('값이 없어도 오래된 집계면 그렇게 표시한다', () => {
    expect(jeonseRatio(row({ ...OLD, ratio: null }), NOW)).toEqual(
      none('no_deals', '2025.11 - 2026.10', true),
    )
  })

  it('기간을 읽을 수 없으면 값을 내지 않는다', () => {
    for (const windowStartYm of [
      null,
      'x202512',
      '2025121',
      '202513',
      '202500',
    ]) {
      expect(jeonseRatio(row({ windowStartYm }), NOW)).toEqual(
        none('no_deals', null),
      )
    }
    expect(jeonseRatio(row({ windowEndYm: null }), NOW)).toEqual(
      none('no_deals', null, true),
    )
  })
})

describe('전세가율을 내지 못한 이유', () => {
  const missing = (
    cause: 'no_trade_stats' | 'no_rent_stats' | 'no_deals',
    period: string | null,
  ) => jeonseRatioMissing({ kind: 'none', cause, period, stale: false })

  it('매매 집계가 없으면 기간 없이 알린다', () => {
    expect(missing('no_trade_stats', null)).toBe(
      '이 평형의 매매 집계가 없어 전세가율을 계산하지 못했습니다.',
    )
    expect(missing('no_trade_stats', PERIOD)).toBe(
      '이 평형의 매매 집계가 없어 전세가율을 계산하지 못했습니다.',
    )
  })

  it('전월세 집계가 없으면 그 기간을 알린다', () => {
    expect(missing('no_rent_stats', PERIOD)).toBe(
      '2025.12 - 2026.11의 전월세 집계가 없어 전세가율을 계산하지 못했습니다.',
    )
    expect(missing('no_rent_stats', null)).toBe(
      '이 평형의 전월세 집계가 없어 전세가율을 계산하지 못했습니다.',
    )
  })

  it('집계에 거래가 없으면 그 기간을 알린다', () => {
    expect(missing('no_deals', PERIOD)).toBe(
      '2025.12 - 2026.11의 집계에 월세 없는 전세 계약이나 유효한 매매가 없어 전세가율을 계산하지 못했습니다.',
    )
    expect(missing('no_deals', null)).toBe(
      '이 평형의 집계에 월세 없는 전세 계약이나 유효한 매매가 없어 전세가율을 계산하지 못했습니다.',
    )
  })
})
