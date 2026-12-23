import { describe, expect, it } from 'vitest'
import { config } from '../config'
import { calculateAcquisitionCost } from './cost'
import {
  budgetSentences,
  changeSentence,
  COUNT_UNSETTLED_MESSAGE,
  crossingSentence,
  FLOOR_LIST_MAX,
  INDICATOR_ORDER,
  latestChange,
  lowFloorNotes,
  noTradeSentences,
  statsWindow,
  summarizeGroup,
  thinNote,
  walkMinutes,
  type GroupSummary,
  type IndicatorTrade,
} from './complex-indicators'

const POLICY = config.regulation.cost
const WINDOW = { startYm: '202512', endYm: '202611' }

const VALID = {
  is_current: true,
  ambiguous_cancel: false,
  cdeal_type: null,
  dealing_gbn: '중개거래',
}

function trade(over: Partial<IndicatorTrade>): IndicatorTrade {
  return {
    dealDate: '2026-10-14',
    areaM2: 84.97,
    floor: 10,
    amountManwon: 100000,
    tradeCount: 1,
    flags: VALID,
    ...over,
  }
}

// 기대값을 숫자로 적지 않고 부대비용 함수로 구함
function total(priceManwon: number, areaM2 = 84.97): number {
  return (
    priceManwon +
    calculateAcquisitionCost({ priceManwon, exclusiveAreaM2: areaM2 }, POLICY)
      .totalManwon
  )
}

function summarize(trades: IndicatorTrade[], budgetManwon: number | null) {
  return summarizeGroup(trades, {
    window: WINDOW,
    budgetManwon,
    policy: POLICY,
  })
}

function traded(summary: GroupSummary) {
  if (summary.kind !== 'traded') throw new Error('거래가 있어야 하는 경우')
  return summary
}

describe('statsWindow', () => {
  it('지난달까지의 12개월', () => {
    expect(statsWindow(new Date('2026-12-23T03:00:00Z'))).toEqual(WINDOW)
  })

  it('KST로 달이 바뀐 시각은 새 달로 셈', () => {
    expect(statsWindow(new Date('2026-12-31T15:00:00Z'))).toEqual({
      startYm: '202601',
      endYm: '202612',
    })
    expect(statsWindow(new Date('2026-12-31T14:59:59Z'))).toEqual(WINDOW)
  })

  it('1월에는 지난해 12월까지', () => {
    expect(statsWindow(new Date('2027-01-15T00:00:00Z'))).toEqual({
      startYm: '202601',
      endYm: '202612',
    })
  })
})

describe('summarizeGroup', () => {
  it('창 안의 유효 거래만 세고 건수는 trade_count의 합', () => {
    const summary = traded(
      summarize(
        [
          trade({ amountManwon: 90000, tradeCount: 3 }),
          trade({ amountManwon: 120000 }),
          trade({ dealDate: '2026-12-02', amountManwon: 50000 }),
          trade({ dealDate: '2025-11-30', amountManwon: 40000 }),
          trade({
            amountManwon: 30000,
            flags: { ...VALID, cdeal_type: 'O' },
          }),
          trade({
            amountManwon: 20000,
            flags: { ...VALID, dealing_gbn: '직거래' },
          }),
          trade({
            amountManwon: 10000,
            flags: { ...VALID, is_current: false },
          }),
        ],
        null,
      ),
    )
    expect(summary.validCount).toBe(4)
    expect(summary.minPriceManwon).toBe(90000)
    expect(summary.maxPriceManwon).toBe(120000)
    expect(summary.fit).toBeNull()
  })

  it('창의 첫 달과 마지막 달은 포함', () => {
    const summary = traded(
      summarize(
        [trade({ dealDate: '2025-12-01' }), trade({ dealDate: '2026-11-30' })],
        null,
      ),
    )
    expect(summary.validCount).toBe(2)
  })

  it('창 안에 유효 거래가 없으면 마지막 유효 거래월을 알림', () => {
    expect(
      summarize(
        [
          trade({ dealDate: '2025-03-11' }),
          trade({ dealDate: '2025-08-02' }),
          trade({
            dealDate: '2026-10-01',
            flags: { ...VALID, cdeal_type: 'O' },
          }),
        ],
        100000,
      ),
    ).toEqual({
      kind: 'no_trade',
      lastValidYm: '202508',
      excludedCount: 1,
      afterWindowCount: 0,
    })
    expect(summarize([], 100000)).toEqual({
      kind: 'no_trade',
      lastValidYm: null,
      excludedCount: 0,
      afterWindowCount: 0,
    })
  })

  it('유효 거래가 없는 까닭을 목록에 보이는 거래와 어긋나지 않게 알림', () => {
    const excluded = summarize(
      [
        trade({ tradeCount: 2, flags: { ...VALID, dealing_gbn: '직거래' } }),
        trade({ flags: { ...VALID, cdeal_type: 'O' } }),
        trade({ flags: { ...VALID, is_current: false } }),
        trade({ dealDate: '2025-08-02' }),
      ],
      null,
    )
    if (excluded.kind !== 'no_trade') throw new Error('거래가 없어야 하는 경우')
    expect(excluded.excludedCount).toBe(3)
    expect(noTradeSentences(excluded)).toEqual([
      '지난달까지 1년간 시세 판정에 쓸 거래가 없었습니다.',
      '그 기간의 해제된 거래와 직거래 3건은 제외했습니다.',
      '마지막 유효 거래는 2025.08입니다.',
    ])

    const thisMonth = summarize([trade({ dealDate: '2026-12-05' })], null)
    if (thisMonth.kind !== 'no_trade')
      throw new Error('거래가 없어야 하는 경우')
    expect(noTradeSentences(thisMonth)).toEqual([
      '지난달까지 1년간 시세 판정에 쓸 거래가 없었습니다.',
      '이번 달 계약 1건은 아직 신고되는 중이라 넣지 않았습니다.',
    ])

    const never = summarize([], null)
    if (never.kind !== 'no_trade') throw new Error('거래가 없어야 하는 경우')
    expect(noTradeSentences(never)).toHaveLength(1)
  })

  it('층은 총액이 아닌 집값이 낮은 순', () => {
    // 85제곱미터를 넘는 쪽이 집값은 싸지만 세금이 더 붙어 총액은 비쌈
    const wide = trade({ amountManwon: 100000, areaM2: 85.01, floor: 3 })
    const narrow = trade({ amountManwon: 100100, areaM2: 84.99, floor: 8 })
    expect(total(100000, 85.01)).toBeGreaterThan(total(100100, 84.99))
    const fit = traded(
      summarize(
        [narrow, wide, trade({ amountManwon: 150000, floor: 20 })],
        total(100000, 85.01),
      ),
    ).fit
    expect(fit?.floors).toEqual([3, 8])
  })

  it('부대비용을 더한 총액이 예산과 같으면 예산 안', () => {
    const budget = total(100000)
    expect(traded(summarize([trade({})], budget)).fit?.verdict).toEqual({
      kind: 'comfortable',
    })
    expect(traded(summarize([trade({})], budget - 1)).fit?.verdict).toEqual({
      kind: 'over',
      gapManwon: 1,
      gapIsLowerBound: false,
    })
  })

  it('집값이 예산 이하여도 부대비용을 더해 넘으면 예산 밖', () => {
    const fit = traded(summarize([trade({})], 100000)).fit
    expect(fit?.verdict.kind).toBe('over')
    expect(fit?.withinCount).toBe(0)
  })

  it('면적이 넓어 세금이 더 붙는 거래는 같은 가격이어도 따로 판정', () => {
    const budget = total(100000, 84.97)
    expect(total(100000, 114.5)).toBeGreaterThan(budget)
    const fit = traded(
      summarize([trade({}), trade({ areaM2: 114.5 })], budget),
    ).fit
    expect(fit?.verdict.kind).toBe('partial')
    expect(fit?.withinCount).toBe(1)
  })

  it('일부만 예산 안이면 그 층을 가격이 낮은 순으로', () => {
    const fit = traded(
      summarize(
        [
          trade({ amountManwon: 120000, floor: 15 }),
          trade({ amountManwon: 99000, floor: 3 }),
          trade({ amountManwon: 97000, floor: 1, tradeCount: 2 }),
          trade({ amountManwon: 98000, floor: 2 }),
        ],
        total(99000),
      ),
    ).fit
    expect(fit?.verdict.kind).toBe('partial')
    expect(fit?.withinCount).toBe(4)
    expect(fit?.floors).toEqual([1, 1, 2, 3])
    expect(fit?.moreCount).toBe(0)
    expect(fit?.lowFloorsOnly).toBe(true)
  })

  it('층 나열은 상한까지만 하고 나머지는 건수로', () => {
    const within = Array.from({ length: FLOOR_LIST_MAX + 2 }, (_, index) =>
      trade({ amountManwon: 90000 + index, floor: index + 1 }),
    )
    const fit = traded(
      summarize(
        [...within, trade({ amountManwon: 130000, floor: 20 })],
        total(95000),
      ),
    ).fit
    expect(fit?.floors).toEqual([1, 2, 3, 4, 5])
    expect(fit?.moreCount).toBe(2)
  })

  it('지하층은 층 나열에서 빼고 따로 셈', () => {
    const fit = traded(
      summarize(
        [
          trade({ amountManwon: 90000, floor: -1 }),
          trade({ amountManwon: 95000, floor: 2 }),
          trade({ amountManwon: 130000, floor: 9 }),
        ],
        total(95000),
      ),
    ).fit
    expect(fit?.withinCount).toBe(2)
    expect(fit?.floors).toEqual([2])
    expect(fit?.belowGroundCount).toBe(1)
    expect(fit?.lowFloorsOnly).toBe(false)
  })

  it('예산 안의 층이 예산 밖의 층과 섞이면 낮은 층이라고 하지 않음', () => {
    const mixed = traded(
      summarize(
        [
          trade({ amountManwon: 95000, floor: 12 }),
          trade({ amountManwon: 130000, floor: 5 }),
        ],
        total(95000),
      ),
    )
    expect(mixed.fit?.lowFloorsOnly).toBe(false)
    expect(lowFloorNotes(mixed)).toBeNull()

    const same = traded(
      summarize(
        [
          trade({ amountManwon: 95000, floor: 5 }),
          trade({ amountManwon: 130000, floor: 5 }),
        ],
        total(95000),
      ),
    )
    expect(same.fit?.lowFloorsOnly).toBe(false)
  })

  it('예산 밖에 지하층이 있으면 낮은 층이라고 하지 않음', () => {
    const fit = traded(
      summarize(
        [
          trade({ amountManwon: 95000, floor: 2 }),
          trade({ amountManwon: 130000, floor: -1 }),
        ],
        total(95000),
      ),
    ).fit
    expect(fit?.lowFloorsOnly).toBe(false)
  })

  it('정수가 아닌 예산으로는 판정하지 않음', () => {
    expect(traded(summarize([trade({})], Number.NaN)).fit).toBeNull()
  })
})

describe('budgetSentences', () => {
  it('일부만 예산 안이면 건수와 층', () => {
    const summary = traded(
      summarize(
        [
          trade({ amountManwon: 120000, floor: 15 }),
          trade({ amountManwon: 99000, floor: 3 }),
          trade({ amountManwon: 97000, floor: 1 }),
        ],
        total(99000),
      ),
    )
    const budget = total(99000)
    const lines = budgetSentences(summary, budget)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('3건 중 2건입니다.')
    expect(lines[1]).toBe('각각 1층, 3층입니다.')
    expect(lowFloorNotes(summary)).not.toBeNull()
  })

  it('한건뿐이면 각각을 붙이지 않음', () => {
    const summary = traded(
      summarize(
        [
          trade({ amountManwon: 120000, floor: 15 }),
          trade({ amountManwon: 97000, floor: 1 }),
        ],
        total(97000),
      ),
    )
    expect(budgetSentences(summary, total(97000))[1]).toBe('1층입니다.')
  })

  it('나열하지 못한 층과 지하층은 건수로', () => {
    const within = Array.from({ length: FLOOR_LIST_MAX + 1 }, (_, index) =>
      trade({ amountManwon: 90000 + index, floor: index + 1 }),
    )
    const summary = traded(
      summarize(
        [
          ...within,
          trade({ amountManwon: 89000, floor: -2 }),
          trade({ amountManwon: 130000, floor: 20 }),
        ],
        total(95000),
      ),
    )
    const lines = budgetSentences(summary, total(95000))
    expect(lines[1]).toBe(
      '집값이 낮은 순으로 1층, 2층, 3층, 4층, 5층 외 1건입니다.',
    )
    expect(lines[2]).toBe('지하층 1건은 층 나열에서 뺐습니다.')
  })

  it('전부 안이거나 전부 밖이면 층을 나열하지 않음', () => {
    const all = traded(summarize([trade({})], total(100000)))
    expect(budgetSentences(all, total(100000))).toHaveLength(1)
    expect(lowFloorNotes(all)).toBeNull()
    const none = traded(summarize([trade({})], 50000))
    expect(budgetSentences(none, 50000)).toHaveLength(1)
  })

  it('예산이 없으면 문장이 없음', () => {
    expect(budgetSentences(traded(summarize([trade({})], null)), 0)).toEqual([])
  })
})

describe('latestChange', () => {
  it('가장 최근 유효 거래와 그 앞 유효 거래를 비교', () => {
    const change = latestChange([
      trade({
        dealDate: '2026-11-20',
        amountManwon: 1,
        flags: { ...VALID, cdeal_type: 'O' },
      }),
      trade({ dealDate: '2026-11-02', amountManwon: 97000 }),
      trade({
        dealDate: '2026-10-20',
        amountManwon: 2,
        flags: { ...VALID, dealing_gbn: '직거래' },
      }),
      trade({ dealDate: '2026-09-01', amountManwon: 100000 }),
    ])
    expect(change).toEqual({
      diffManwon: -3000,
      latestDate: '2026-11-02',
      previousDate: '2026-09-01',
    })
    expect(changeSentence(change!)).toBe('직전 거래보다 3000만원 낮음')
  })

  it('가장 최근 행에 거래가 여러 건이면 같은 행의 거래와 비교', () => {
    expect(
      latestChange([
        trade({ dealDate: '2026-11-02', amountManwon: 97000, tradeCount: 2 }),
        trade({ dealDate: '2026-09-01', amountManwon: 100000 }),
      ]),
    ).toEqual({
      diffManwon: 0,
      latestDate: '2026-11-02',
      previousDate: '2026-11-02',
    })
    expect(latestChange([trade({ tradeCount: 2 })])?.diffManwon).toBe(0)
  })

  it('유효 거래가 둘에 못 미치면 비교하지 않음', () => {
    expect(latestChange([trade({})])).toBeNull()
    expect(latestChange([])).toBeNull()
  })

  it('오른 경우와 같은 경우의 문장', () => {
    const at = { latestDate: '2026-11-02', previousDate: '2026-09-01' }
    expect(changeSentence({ diffManwon: 12000, ...at })).toBe(
      '직전 거래보다 1억 2000만원 높음',
    )
    expect(changeSentence({ diffManwon: 0, ...at })).toBe(
      '직전 거래와 같은 금액',
    )
  })
})

describe('crossingSentence', () => {
  const input = (budgetManwon: number | null) => ({
    window: WINDOW,
    budgetManwon,
    policy: POLICY,
  })

  it('내린 거래로 초과에서 일부 가능이 되면 알림', () => {
    const trades = [
      trade({ dealDate: '2026-11-02', amountManwon: 97000 }),
      trade({ dealDate: '2026-09-01', amountManwon: 100000 }),
    ]
    expect(crossingSentence(trades, input(total(97000)))).toBe(
      '이 하락으로 초과에서 일부 가능으로 바뀌었습니다',
    )
  })

  it('오른 거래로 여유에서 일부 가능이 되면 알림', () => {
    const trades = [
      trade({ dealDate: '2026-11-02', amountManwon: 103000 }),
      trade({ dealDate: '2026-09-01', amountManwon: 100000 }),
    ]
    expect(crossingSentence(trades, input(total(100000)))).toBe(
      '이 상승으로 여유에서 일부 가능으로 바뀌었습니다',
    )
  })

  it('같은 조건의 거래가 여러 건인 행은 한건을 빼도 판정이 그대로라 알리지 않음', () => {
    const trades = [
      trade({ dealDate: '2026-11-02', amountManwon: 97000, tradeCount: 2 }),
      trade({ dealDate: '2026-09-01', amountManwon: 100000 }),
    ]
    expect(crossingSentence(trades, input(total(97000)))).toBeNull()
  })

  it('판정이 그대로면 알리지 않음', () => {
    const trades = [
      trade({ dealDate: '2026-11-02', amountManwon: 97000 }),
      trade({ dealDate: '2026-09-01', amountManwon: 100000 }),
    ]
    expect(crossingSentence(trades, input(total(100000)))).toBeNull()
    expect(crossingSentence(trades, input(total(90000)))).toBeNull()
    expect(crossingSentence(trades, input(null))).toBeNull()
  })

  it('가장 최근 거래가 창 밖이면 판정에 들지 않아 알리지 않음', () => {
    const trades = [
      trade({ dealDate: '2026-12-05', amountManwon: 97000 }),
      trade({ dealDate: '2026-09-01', amountManwon: 100000 }),
    ]
    expect(crossingSentence(trades, input(total(97000)))).toBeNull()
  })

  it('그 거래를 빼면 창이 비는 경우는 알리지 않음', () => {
    const trades = [
      trade({ dealDate: '2026-11-02', amountManwon: 97000 }),
      trade({ dealDate: '2025-06-01', amountManwon: 100000 }),
    ]
    expect(crossingSentence(trades, input(total(97000)))).toBeNull()
  })

  it('금액이 같거나 비교할 거래가 없으면 알리지 않음', () => {
    expect(
      crossingSentence([trade({}), trade({})], input(total(100000))),
    ).toBeNull()
    expect(crossingSentence([trade({})], input(total(100000)))).toBeNull()
  })
})

describe('thinNote', () => {
  const AS_OF = '2026-12-23T00:35:00Z'

  it('한두 건이면 표본이 얇다고 알림', () => {
    const note = thinNote([trade({})], {
      validCount: 1,
      asOfIso: AS_OF,
      deadlineDays: 30,
    })
    expect(note?.kind).toBe('thin')
    expect(
      thinNote([trade({})], { validCount: 2, asOfIso: AS_OF, deadlineDays: 30 })
        ?.kind,
    ).toBe('thin')
  })

  it('세 건부터는 알리지 않음', () => {
    expect(
      thinNote([trade({})], {
        validCount: 3,
        asOfIso: AS_OF,
        deadlineDays: 30,
      }),
    ).toBeNull()
  })

  it('신고 기한 안의 유효 거래가 있으면 건수가 확정되지 않았다고 알림', () => {
    expect(
      thinNote([trade({ dealDate: '2026-11-23' }), trade({})], {
        validCount: 2,
        asOfIso: AS_OF,
        deadlineDays: 30,
      }),
    ).toEqual({ kind: 'pending', message: COUNT_UNSETTLED_MESSAGE })
  })

  it('기한을 하루 넘긴 거래와 해제된 거래는 치지 않음', () => {
    expect(
      thinNote(
        [
          trade({ dealDate: '2026-11-22' }),
          trade({
            dealDate: '2026-12-10',
            flags: { ...VALID, cdeal_type: 'O' },
          }),
        ],
        { validCount: 1, asOfIso: AS_OF, deadlineDays: 30 },
      )?.kind,
    ).toBe('thin')
  })

  it('기한이나 기준 시각을 모르면 경고를 그대로 냄', () => {
    const trades = [trade({ dealDate: '2026-12-10' })]
    expect(
      thinNote(trades, { validCount: 1, asOfIso: AS_OF, deadlineDays: null })
        ?.kind,
    ).toBe('thin')
    expect(
      thinNote(trades, { validCount: 1, asOfIso: null, deadlineDays: 30 })
        ?.kind,
    ).toBe('thin')
  })
})

describe('walkMinutes', () => {
  it('올림', () => {
    expect(walkMinutes(400, 80)).toBe(5)
    expect(walkMinutes(401, 80)).toBe(6)
    expect(walkMinutes(180, 80)).toBe(3)
  })

  it('아주 가까워도 1분', () => {
    expect(walkMinutes(0, 80)).toBe(1)
    expect(walkMinutes(12, 80)).toBe(1)
  })

  it('거리나 속도가 맞지 않으면 계산하지 않음', () => {
    expect(walkMinutes(-1, 80)).toBeNull()
    expect(walkMinutes(Number.NaN, 80)).toBeNull()
    expect(walkMinutes(400, 0)).toBeNull()
  })
})

describe('INDICATOR_ORDER', () => {
  it('관점마다 같은 지표를 다른 순서로', () => {
    expect([...INDICATOR_ORDER.residence].sort()).toEqual(
      [...INDICATOR_ORDER.asset].sort(),
    )
    expect(INDICATOR_ORDER.residence).not.toEqual(INDICATOR_ORDER.asset)
  })
})
