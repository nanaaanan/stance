import { describe, expect, it } from 'vitest'
import { contrastSnapshot } from './snapshot-contrast'
import type { VisitSnapshot } from './visit'

function snapshot(patch: Partial<VisitSnapshot> = {}): VisitSnapshot {
  return {
    version: 1,
    captured_at: '2026-12-25T16:30:00.000Z',
    viewpoint: 'residence',
    price: {
      min_manwon: 104000,
      max_manwon: 123500,
      valid_count: 5,
      window_end_ym: '202611',
    },
    verdict: { kind: 'comfortable' },
    budget: { max_price_manwon: 130000, as_of: '2026-12-01' },
    ...patch,
  }
}

const NO_STATS: VisitSnapshot['price'] = {
  min_manwon: null,
  max_manwon: null,
  valid_count: null,
  window_end_ym: null,
}

function row(then: VisitSnapshot, now: VisitSnapshot, label: string) {
  const found = contrastSnapshot(then, now).rows.find(
    (each) => each.label === label,
  )
  if (!found) throw new Error(label)
  return found
}

describe('contrastSnapshot의 기록한 날', () => {
  it('한국 날짜로 읽는다', () => {
    expect(contrastSnapshot(snapshot(), snapshot()).capturedOn).toBe(
      '2026.12.26',
    )
  })

  it('읽을 수 없는 시각이면 null', () => {
    const then = snapshot({ captured_at: '모름' })
    expect(contrastSnapshot(then, snapshot()).capturedOn).toBeNull()
  })
})

describe('contrastSnapshot의 달라진 까닭', () => {
  const lead = (then: VisitSnapshot, now: VisitSnapshot) =>
    contrastSnapshot(then, now).lead

  it('가격과 예산이 같으면 같다고 말한다', () => {
    expect(lead(snapshot(), snapshot())).toEqual([
      '기록할 때와 실거래가 범위, 예산이 같습니다.',
    ])
  })

  it('예산이 양쪽에 없고 가격이 같으면 가격만 말한다', () => {
    expect(
      lead(
        snapshot({ budget: null, verdict: null }),
        snapshot({ budget: null, verdict: null }),
      ),
    ).toEqual(['기록할 때와 실거래가 범위가 같습니다.'])
  })

  it('예산만 달라졌으면 예산만 말한다', () => {
    const now = snapshot({
      budget: { max_price_manwon: 100000, as_of: '2026-12-20' },
    })
    expect(lead(snapshot(), now)).toEqual(['기록할 때와 예산이 달라졌습니다.'])
  })

  it('예산을 저장한 날만 달라졌으면 같은 예산으로 본다', () => {
    const now = snapshot({
      budget: { max_price_manwon: 130000, as_of: '2026-12-20' },
    })
    expect(lead(snapshot(), now)).toEqual([
      '기록할 때와 실거래가 범위, 예산이 같습니다.',
    ])
  })

  it('예산이 같고 최저가가 달라졌으면 시세를 말한다', () => {
    const now = snapshot({
      price: { ...snapshot().price, min_manwon: 100000 },
    })
    expect(lead(snapshot(), now)).toEqual([
      '기록한 뒤 실거래가 범위가 달라졌습니다.',
    ])
  })

  it('최고가만 달라져도 시세가 달라진 것으로 본다', () => {
    const now = snapshot({
      price: { ...snapshot().price, max_manwon: 125000 },
    })
    expect(lead(snapshot(), now)).toEqual([
      '기록한 뒤 실거래가 범위가 달라졌습니다.',
    ])
  })

  it('거래건수와 기준 월만 달라졌으면 시세가 같다고 본다', () => {
    const now = snapshot({
      price: { ...snapshot().price, valid_count: 6, window_end_ym: '202612' },
    })
    expect(lead(snapshot(), now)).toEqual([
      '기록할 때와 실거래가 범위, 예산이 같습니다.',
    ])
  })

  it('둘 다 달라졌으면 예산을 먼저 말한다', () => {
    const now = snapshot({
      budget: { max_price_manwon: 100000, as_of: '2026-12-20' },
      price: { ...snapshot().price, min_manwon: 100000 },
    })
    expect(lead(snapshot(), now)).toEqual([
      '기록할 때와 예산이 달라졌습니다.',
      '실거래가 범위도 달라졌습니다.',
    ])
  })

  it('기록할 때 예산이 없었으면 그 사실을 말한다', () => {
    const then = snapshot({ budget: null, verdict: null })
    expect(lead(then, snapshot())).toEqual([
      '기록할 때는 저장한 예산이 없었습니다.',
    ])
  })

  it('지금 예산이 없으면 그 사실을 말한다', () => {
    const now = snapshot({ budget: null, verdict: null })
    expect(lead(snapshot(), now)).toEqual(['지금은 저장한 예산이 없습니다.'])
  })

  it('지금 가격이 없으면 그 사실을 말한다', () => {
    const now = snapshot({ price: NO_STATS, verdict: null })
    expect(lead(snapshot(), now)).toEqual([
      '지금은 이 평형의 실거래가 범위가 없습니다.',
    ])
  })

  it('기록할 때 가격이 없었으면 그 사실을 말한다', () => {
    const then = snapshot({ price: NO_STATS, verdict: null })
    expect(lead(then, snapshot())).toEqual([
      '기록할 때는 실거래가 범위가 없었습니다.',
    ])
  })

  it('최저가만 없어도 가격이 없는 것으로 본다', () => {
    const then = snapshot({
      price: { ...snapshot().price, min_manwon: null },
    })
    expect(lead(then, snapshot())).toEqual([
      '기록할 때는 실거래가 범위가 없었습니다.',
    ])
  })

  it('최고가만 없어도 가격이 없는 것으로 본다', () => {
    const now = snapshot({
      price: { ...snapshot().price, max_manwon: null },
    })
    expect(lead(snapshot(), now)).toEqual([
      '지금은 이 평형의 실거래가 범위가 없습니다.',
    ])
  })

  it('양쪽에 가격이 없고 예산이 같으면 달라진 값이 없다고 말한다', () => {
    const side = snapshot({ price: NO_STATS, verdict: null })
    expect(lead(side, side)).toEqual(['기록할 때와 달라진 값이 없습니다.'])
  })

  it('가격과 예산이 같은데 판정이 달라졌으면 부대비용 계산을 말한다', () => {
    const now = snapshot({
      verdict: { kind: 'over', gapManwon: 50, gapIsLowerBound: false },
    })
    expect(lead(snapshot(), now)).toEqual([
      '실거래가 범위와 예산은 같지만 부대비용 계산이 달라져 판정이 달라졌습니다.',
    ])
  })

  it('가격이 달라졌으면 판정이 달라져도 시세만 말한다', () => {
    const now = snapshot({
      price: { ...snapshot().price, min_manwon: 100000 },
      verdict: { kind: 'partial' },
    })
    expect(lead(snapshot(), now)).toEqual([
      '기록한 뒤 실거래가 범위가 달라졌습니다.',
    ])
  })

  it('예산이 달라졌으면 판정이 달라져도 부대비용을 말하지 않는다', () => {
    const now = snapshot({
      budget: { max_price_manwon: 100000, as_of: '2026-12-20' },
      verdict: { kind: 'partial' },
    })
    expect(lead(snapshot(), now)).toEqual(['기록할 때와 예산이 달라졌습니다.'])
  })

  it('양쪽에 가격이 없어도 거래건수가 달라졌으면 같다고 말하지 않는다', () => {
    const then = snapshot({ price: NO_STATS, verdict: null })
    const now = snapshot({
      price: { ...NO_STATS, valid_count: 0 },
      verdict: { kind: 'no_trade' },
    })
    expect(lead(then, now)).toEqual([])
  })

  it('양쪽에 가격이 없고 예산이 달라졌으면 예산만 말한다', () => {
    const then = snapshot({ price: NO_STATS, verdict: null })
    const now = snapshot({
      price: NO_STATS,
      verdict: null,
      budget: { max_price_manwon: 100000, as_of: '2026-12-20' },
    })
    expect(lead(then, now)).toEqual(['기록할 때와 예산이 달라졌습니다.'])
  })
})

describe('contrastSnapshot의 표', () => {
  it('줄의 순서는 가격, 거래, 예산, 판정', () => {
    expect(
      contrastSnapshot(snapshot(), snapshot()).rows.map((each) => each.label),
    ).toEqual(['실거래가 범위', '유효 거래', '검토 가능한 금액', '예산 판정'])
  })

  it('같은 값이면 어느 줄도 달라졌다고 하지 않는다', () => {
    expect(
      contrastSnapshot(snapshot(), snapshot()).rows.map((each) => each.changed),
    ).toEqual([false, false, false, false])
  })

  it('가격 범위를 억과 만원으로 적는다', () => {
    const now = snapshot({
      price: { ...snapshot().price, min_manwon: 100000 },
    })
    expect(row(snapshot(), now, '실거래가 범위')).toEqual({
      label: '실거래가 범위',
      then: { text: '10억 4000만원 - 12억 3500만원' },
      now: { text: '10억원 - 12억 3500만원' },
      changed: true,
    })
  })

  it('최고가가 달라져도 가격 줄이 달라졌다고 한다', () => {
    const now = snapshot({
      price: { ...snapshot().price, max_manwon: 125000 },
    })
    expect(row(snapshot(), now, '실거래가 범위').changed).toBe(true)
  })

  it('최저가와 최고가가 같으면 한 값만 적는다', () => {
    const then = snapshot({
      price: { ...snapshot().price, max_manwon: 104000 },
    })
    expect(row(then, snapshot(), '실거래가 범위').then).toEqual({
      text: '10억 4000만원',
    })
  })

  it('유효 거래가 0건이면 거래가 없다고 적는다', () => {
    const then = snapshot({
      price: { ...NO_STATS, valid_count: 0, window_end_ym: '202611' },
    })
    expect(row(then, snapshot(), '실거래가 범위').then).toEqual({
      missing: '최근 1년간 유효 거래가 없습니다.',
    })
    expect(row(then, snapshot(), '유효 거래')).toEqual({
      label: '유효 거래',
      then: { text: '0건 (2026.11까지 1년)' },
      now: { text: '5건 (2026.11까지 1년)' },
      changed: true,
    })
  })

  it('통계가 없으면 가격과 거래 줄에 통계가 없다고 적는다', () => {
    const now = snapshot({ price: NO_STATS, verdict: null })
    expect(row(snapshot(), now, '실거래가 범위').now).toEqual({
      missing: '거래 통계가 없습니다.',
    })
    expect(row(snapshot(), now, '유효 거래').now).toEqual({
      missing: '거래 통계가 없습니다.',
    })
  })

  it('기준 월을 읽을 수 없으면 건수만 적는다', () => {
    const then = snapshot({
      price: { ...snapshot().price, window_end_ym: '2026-11' },
    })
    const now = snapshot({
      price: { ...snapshot().price, window_end_ym: null },
    })
    expect(row(then, now, '유효 거래')).toEqual({
      label: '유효 거래',
      then: { text: '5건' },
      now: { text: '5건' },
      changed: false,
    })
  })

  it('기준 월의 달이 13이면 읽지 않는다', () => {
    const then = snapshot({
      price: { ...snapshot().price, window_end_ym: '202613' },
    })
    expect(row(then, snapshot(), '유효 거래').then).toEqual({ text: '5건' })
  })

  it('기준 월 뒤에 다른 글자가 붙으면 읽지 않는다', () => {
    const then = snapshot({
      price: { ...snapshot().price, window_end_ym: '2026110' },
    })
    const now = snapshot({
      price: { ...snapshot().price, window_end_ym: 'x202611' },
    })
    expect(row(then, now, '유효 거래').then).toEqual({ text: '5건' })
    expect(row(then, now, '유효 거래').now).toEqual({ text: '5건' })
  })

  it('예산이 없는 쪽은 때에 맞는 말로 적는다', () => {
    const none = snapshot({ budget: null, verdict: null })
    expect(row(none, snapshot(), '검토 가능한 금액')).toEqual({
      label: '검토 가능한 금액',
      then: { missing: '저장한 예산이 없었습니다.' },
      now: { text: '13억원' },
      changed: true,
    })
    expect(row(snapshot(), none, '검토 가능한 금액').now).toEqual({
      missing: '저장한 예산이 없습니다.',
    })
    expect(row(none, none, '검토 가능한 금액').changed).toBe(false)
  })

  it('판정의 배지 이름을 적는다', () => {
    const now = snapshot({ verdict: { kind: 'partial' } })
    expect(row(snapshot(), now, '예산 판정')).toEqual({
      label: '예산 판정',
      then: { text: '여유' },
      now: { text: '일부 가능' },
      changed: true,
    })
  })

  it('초과는 넘는 금액을 함께 적는다', () => {
    const then = snapshot({
      verdict: { kind: 'over', gapManwon: 3000, gapIsLowerBound: false },
    })
    const now = snapshot({
      verdict: { kind: 'over', gapManwon: 3000, gapIsLowerBound: true },
    })
    expect(row(then, now, '예산 판정')).toEqual({
      label: '예산 판정',
      then: { text: '초과 (3000만원)' },
      now: { text: '초과 (3000만원 이상)' },
      changed: true,
    })
  })

  it('넘는 금액이 달라지면 판정이 달라졌다고 한다', () => {
    const then = snapshot({
      verdict: { kind: 'over', gapManwon: 3000, gapIsLowerBound: false },
    })
    const now = snapshot({
      verdict: { kind: 'over', gapManwon: 5000, gapIsLowerBound: false },
    })
    expect(row(then, now, '예산 판정').changed).toBe(true)
    expect(row(then, then, '예산 판정').changed).toBe(false)
  })

  it('판정하지 않은 경우는 이유를 적는다', () => {
    const then = snapshot({ verdict: { kind: 'no_trade' } })
    const now = snapshot({ verdict: { kind: 'undecided' } })
    expect(row(then, now, '예산 판정')).toEqual({
      label: '예산 판정',
      then: { missing: '최근 1년간 거래가 없어 예산 판정을 하지 않았습니다.' },
      now: {
        missing:
          '이 평형은 면적에 따라 세금이 달라져 예산 판정을 하지 않았습니다.',
      },
      changed: true,
    })
    expect(row(then, then, '예산 판정').changed).toBe(false)
  })

  it('통계가 없는 곳의 거래 없음 판정은 통계가 없다고 적는다', () => {
    const then = snapshot({ price: NO_STATS, verdict: { kind: 'no_trade' } })
    const now = snapshot({
      price: { ...NO_STATS, valid_count: 0 },
      verdict: { kind: 'no_trade' },
    })
    expect(row(then, now, '예산 판정').then).toEqual({
      missing: '거래 통계가 없어 판정하지 않았습니다.',
    })
    expect(row(then, now, '예산 판정').now).toEqual({
      missing: '최근 1년간 거래가 없어 예산 판정을 하지 않았습니다.',
    })
  })

  it('통계가 없어도 판정이 있으면 그 판정을 적는다', () => {
    const then = snapshot({ price: NO_STATS })
    expect(row(then, then, '예산 판정').then).toEqual({ text: '여유' })
  })

  it('판정이 비어 있으면 예산과 통계 가운데 없는 쪽을 적는다', () => {
    const noBudget = snapshot({ budget: null, verdict: null })
    const noStats = snapshot({ price: NO_STATS, verdict: null })
    expect(row(noBudget, noStats, '예산 판정')).toEqual({
      label: '예산 판정',
      then: { missing: '예산이 없어 판정하지 않았습니다.' },
      now: { missing: '거래 통계가 없어 판정하지 않았습니다.' },
      changed: false,
    })
    expect(row(noBudget, snapshot(), '예산 판정').changed).toBe(true)
    expect(row(snapshot(), noBudget, '예산 판정').changed).toBe(true)
  })
})
