import { describe, expect, it } from 'vitest'
import type { VisitAnswers, VisitSnapshot } from './visit'
import {
  compareHref,
  compareRows,
  parseCompareParams,
  type CompareColumn,
} from './visit-compare'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const D = '44444444-4444-4444-8444-444444444444'

function snapshot(patch: Partial<VisitSnapshot> = {}): VisitSnapshot {
  return {
    version: 1,
    captured_at: '2026-12-25T16:30:00.000Z',
    viewpoint: 'asset',
    price: {
      min_manwon: 250000,
      max_manwon: 289000,
      valid_count: 5,
      window_end_ym: '202611',
    },
    verdict: { kind: 'comfortable' },
    budget: { max_price_manwon: 300000, as_of: '2026-12-01' },
    ...patch,
  }
}

const NO_STATS: VisitSnapshot['price'] = {
  min_manwon: null,
  max_manwon: null,
  valid_count: null,
  window_end_ym: null,
}

const COMMON = {
  visitedAt: null,
  weather: null,
  floor: null,
  memo: null,
  nextAction: null,
  viewpointSame: null,
}

function residence(
  patch: Partial<Extract<VisitAnswers, { viewpoint: 'residence' }>> = {},
): VisitAnswers {
  return {
    viewpoint: 'residence',
    ...COMMON,
    lightLevel: null,
    facing: null,
    noiseLevel: null,
    noiseSource: null,
    slope: null,
    ...patch,
  }
}

function asset(
  patch: Partial<Extract<VisitAnswers, { viewpoint: 'asset' }>> = {},
): VisitAnswers {
  return {
    viewpoint: 'asset',
    ...COMMON,
    jeonseListingCount: null,
    jeonseAgentCount: null,
    negoManwon: null,
    stressAnswer: null,
    ...patch,
  }
}

function column(
  answers: VisitAnswers,
  patch: Partial<Omit<CompareColumn, 'answers'>> = {},
): CompareColumn {
  return {
    answers,
    snapshot: snapshot(),
    now: snapshot(),
    households: 743,
    ...patch,
  }
}

function cells(
  columns: CompareColumn[],
  label: string,
  options = { budgetFailed: false },
) {
  const found = compareRows(columns, options).find((row) => row.label === label)
  if (!found) throw new Error(label)
  return found.cells
}

const UNANSWERED = { empty: 'unanswered' }
const NOT_APPLICABLE = { empty: 'not_applicable' }

describe('compareHref와 parseCompareParams', () => {
  it('만든 주소를 다시 읽으면 같은 기록이 같은 순서로 나온다', () => {
    const url = new URL(compareHref([B, A, C]), 'http://localhost')
    expect(url.pathname).toBe('/my/compare')
    expect(parseCompareParams(url.searchParams.getAll('v'))).toEqual({
      kind: 'ok',
      visitIds: [B, A, C],
    })
  })

  it('두곳과 세곳을 받는다', () => {
    expect(parseCompareParams([A, B]).kind).toBe('ok')
    expect(parseCompareParams([A, B, C]).kind).toBe('ok')
  })

  it('없거나 한곳이거나 네곳이면 수가 맞지 않는 것으로 읽는다', () => {
    expect(parseCompareParams(undefined)).toEqual({ kind: 'count' })
    expect(parseCompareParams(A)).toEqual({ kind: 'count' })
    expect(parseCompareParams([A, B, C, D])).toEqual({ kind: 'count' })
  })

  it('같은 기록을 두번 고르면 한번으로 읽는다', () => {
    expect(parseCompareParams([A, A])).toEqual({ kind: 'count' })
    expect(parseCompareParams([A, B, A])).toEqual({
      kind: 'ok',
      visitIds: [A, B],
    })
  })

  it('대문자로 적은 같은 기록도 한번으로 읽는다', () => {
    const upper = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'
    expect(parseCompareParams([upper, upper.toLowerCase()])).toEqual({
      kind: 'count',
    })
  })

  it('기록 id의 꼴이 아닌 값이 하나라도 있으면 거절한다', () => {
    expect(parseCompareParams([A, 'new'])).toEqual({ kind: 'bad' })
    expect(parseCompareParams('1 or 1=1')).toEqual({ kind: 'bad' })
  })
})

describe('compareRows의 줄', () => {
  const labels = (columns: CompareColumn[]) =>
    compareRows(columns, { budgetFailed: false }).map((row) => row.label)

  it('거주 기록만 있으면 자산 항목의 줄이 없다', () => {
    expect(labels([column(residence()), column(residence())])).toEqual([
      '방문 시각',
      '날씨',
      '본 층',
      '지금의 실거래가 범위',
      '지금의 예산 판정',
      '채광',
      '소음',
      '경사',
      '이 집을 보고도 관점이 같은가',
      '다음 행동',
    ])
  })

  it('자산 기록만 있으면 거주 항목의 줄이 없다', () => {
    expect(labels([column(asset()), column(asset())])).toEqual([
      '방문 시각',
      '날씨',
      '본 층',
      '지금의 실거래가 범위',
      '지금의 예산 판정',
      '전세 매물 수',
      '네고 폭',
      '금리가 오르면 버티는가',
      '이 집을 보고도 관점이 같은가',
      '다음 행동',
    ])
  })

  it('두 관점이 섞여도 다음 행동이 마지막 줄이다', () => {
    const all = labels([column(residence()), column(asset())])
    expect(all).toHaveLength(13)
    expect(all.at(-1)).toBe('다음 행동')
  })

  it('줄마다 칸의 수가 기록의 수와 같다', () => {
    const rows = compareRows(
      [column(residence()), column(asset()), column(asset())],
      { budgetFailed: false },
    )
    expect(rows.every((row) => row.cells.length === 3)).toBe(true)
  })

  it('비율을 내는 두 줄에만 분모를 알리는 말이 붙는다', () => {
    const rows = compareRows([column(asset())], { budgetFailed: false })
    expect(
      rows.filter((row) => row.hint !== undefined).map((row) => row.label),
    ).toEqual(['전세 매물 수', '네고 폭'])
  })
})

describe('compareRows의 공통 항목', () => {
  it('답하지 않은 항목은 기록 안 함으로 둔다', () => {
    const columns = [column(residence())]
    for (const label of [
      '방문 시각',
      '날씨',
      '본 층',
      '채광',
      '소음',
      '경사',
      '이 집을 보고도 관점이 같은가',
      '다음 행동',
    ]) {
      expect(cells(columns, label)).toEqual([UNANSWERED])
    }
  })

  it('방문 시각을 한국 시각으로 적는다', () => {
    const columns = [
      column(residence({ visitedAt: '2026-12-25T16:30:00+00:00' })),
    ]
    expect(cells(columns, '방문 시각')).toEqual([{ text: '2026.12.26 01:30' }])
  })

  it('고른 답은 선택지의 말로 적는다', () => {
    const columns = [
      column(
        residence({
          weather: 'rain',
          floor: 12,
          slope: 'steep',
          nextAction: 'revisit',
          viewpointSame: false,
        }),
      ),
      column(asset({ viewpointSame: true, nextAction: 'drop' })),
    ]
    expect(cells(columns, '날씨')).toEqual([{ text: '비' }, UNANSWERED])
    expect(cells(columns, '본 층')).toEqual([{ text: '12층' }, UNANSWERED])
    expect(cells(columns, '경사')).toEqual([{ text: '가파름' }, NOT_APPLICABLE])
    expect(cells(columns, '이 집을 보고도 관점이 같은가')).toEqual([
      { text: '아니오' },
      { text: '예' },
    ])
    expect(cells(columns, '다음 행동')).toEqual([
      { text: '재방문' },
      { text: '탈락' },
    ])
  })

  it('0층도 답한 것으로 읽는다', () => {
    expect(cells([column(residence({ floor: 0 }))], '본 층')).toEqual([
      { text: '0층' },
    ])
  })
})

describe('compareRows의 지금 값', () => {
  it('지금의 가격 범위와 판정을 적는다', () => {
    const columns = [
      column(asset(), {
        now: snapshot({
          verdict: { kind: 'over', gapManwon: 3000, gapIsLowerBound: true },
        }),
      }),
    ]
    expect(cells(columns, '지금의 실거래가 범위')).toEqual([
      { text: '25억원 - 28억 9000만원' },
    ])
    expect(cells(columns, '지금의 예산 판정')).toEqual([
      { text: '초과 (3000만원 이상)' },
    ])
  })

  it('지금 통계가 없으면 없는 까닭을 적는다', () => {
    const columns = [
      column(asset(), { now: snapshot({ price: NO_STATS, verdict: null }) }),
    ]
    expect(cells(columns, '지금의 실거래가 범위')).toEqual([
      { missing: '거래 통계가 없습니다.' },
    ])
    expect(cells(columns, '지금의 예산 판정')).toEqual([
      { missing: '거래 통계가 없어 판정하지 않았습니다.' },
    ])
  })

  it('예산을 읽지 못했으면 예산이 없다고 말하지 않는다', () => {
    const columns = [
      column(asset(), { now: snapshot({ budget: null, verdict: null }) }),
    ]
    expect(cells(columns, '지금의 예산 판정', { budgetFailed: true })).toEqual([
      { missing: '지금의 예산을 불러오지 못했습니다.' },
    ])
    expect(cells(columns, '지금의 예산 판정')).toEqual([
      { missing: '예산이 없어 판정하지 않았습니다.' },
    ])
    expect(
      cells(columns, '지금의 실거래가 범위', { budgetFailed: true }),
    ).toEqual([{ text: '25억원 - 28억 9000만원' }])
  })
})

describe('compareRows의 거주 항목', () => {
  it('채광 옆에 실제 향을 붙인다', () => {
    const columns = [
      column(residence({ lightLevel: 'bright', facing: 'se' })),
      column(residence({ lightLevel: 'dark' })),
      column(residence({ facing: 'n' })),
    ]
    expect(cells(columns, '채광')).toEqual([
      { text: '밝다', note: '남동향' },
      { text: '어둡다', note: undefined },
      { text: '북향' },
    ])
  })

  it('소음 옆에 소음원을 붙인다', () => {
    const columns = [
      column(residence({ noiseLevel: 'loud', noiseSource: '큰길' })),
      column(residence({ noiseLevel: 'quiet' })),
      column(residence({ noiseSource: '놀이터' })),
    ]
    expect(cells(columns, '소음')).toEqual([
      { text: '시끄럽다', note: '큰길' },
      { text: '조용', note: undefined },
      { text: '놀이터' },
    ])
  })

  it('자산 기록의 칸은 해당 없음으로 둔다', () => {
    const columns = [column(asset()), column(residence())]
    for (const label of ['채광', '소음', '경사']) {
      expect(cells(columns, label)).toEqual([NOT_APPLICABLE, UNANSWERED])
    }
  })
})

describe('compareRows의 전세 매물 수', () => {
  it('건수를 세대수로 나눈 비율과 확인한 중개사 수를 적는다', () => {
    const columns = [
      column(asset({ jeonseListingCount: 12, jeonseAgentCount: 3 })),
    ]
    expect(cells(columns, '전세 매물 수')).toEqual([
      { text: '12건 / 743세대 = 1.6%', badge: '중개사 3곳 확인' },
    ])
  })

  it('세대수를 모르면 건수만 적는다', () => {
    const columns = [
      column(asset({ jeonseListingCount: 12 }), { households: null }),
      column(asset({ jeonseListingCount: 12 }), { households: 0 }),
    ]
    const expected = {
      text: '12건',
      badge: undefined,
      note: '세대수를 확인하지 못해 비율을 내지 않았습니다.',
    }
    expect(cells(columns, '전세 매물 수')).toEqual([expected, expected])
  })

  it('0건도 답한 것으로 읽고 0%로 적는다', () => {
    const columns = [column(asset({ jeonseListingCount: 0 }))]
    expect(cells(columns, '전세 매물 수')).toEqual([
      { text: '0건 / 743세대 = 0%', badge: undefined },
    ])
  })

  it('소수 한 자리로 반올림하고 끝의 0은 적지 않는다', () => {
    const text = (count: number, households: number) => {
      const [cell] = cells(
        [column(asset({ jeonseListingCount: count }), { households })],
        '전세 매물 수',
      )
      return 'text' in cell ? cell.text : null
    }
    expect(text(10, 500)).toBe('10건 / 500세대 = 2%')
    expect(text(1, 800)).toBe('1건 / 800세대 = 0.1%')
    expect(text(1, 2000)).toBe('1건 / 2000세대 = 0.1%')
    expect(text(500, 500)).toBe('500건 / 500세대 = 100%')
    expect(text(23, 2000)).toBe('23건 / 2000세대 = 1.2%')
    expect(text(1, 3)).toBe('1건 / 3세대 = 33.3%')
  })

  it('0보다 큰데 0으로 반올림되는 비율은 0.1% 미만으로 적는다', () => {
    const columns = [
      column(asset({ jeonseListingCount: 1 }), { households: 2001 }),
    ]
    expect(cells(columns, '전세 매물 수')).toEqual([
      { text: '1건 / 2001세대 = 0.1% 미만', badge: undefined },
    ])
  })

  it('중개사 수만 답했으면 그 수만 적는다', () => {
    const columns = [column(asset({ jeonseAgentCount: 2 })), column(asset())]
    expect(cells(columns, '전세 매물 수')).toEqual([
      { text: '중개사 2곳 확인' },
      UNANSWERED,
    ])
  })
})

describe('compareRows의 네고 폭', () => {
  it('기록할 때의 최고가로 나눈 비율을 적는다', () => {
    const columns = [
      column(asset({ negoManwon: 5000 }), {
        // 지금의 가격은 분모로 쓰지 않음
        now: snapshot({
          price: {
            min_manwon: 100000,
            max_manwon: 100000,
            valid_count: 1,
            window_end_ym: '202612',
          },
        }),
      }),
    ]
    expect(cells(columns, '네고 폭')).toEqual([
      { text: '5000만원 / 28억 9000만원 = 1.7%' },
    ])
  })

  it('기록할 때의 가격이 없으면 금액만 적는다', () => {
    const expected = {
      text: '5000만원',
      note: '기록할 때의 실거래가가 없어 비율을 내지 않았습니다.',
    }
    const columns = [
      column(asset({ negoManwon: 5000 }), {
        snapshot: snapshot({ price: NO_STATS, verdict: null }),
      }),
      column(asset({ negoManwon: 5000 }), {
        snapshot: snapshot({ price: NO_STATS }),
      }),
      column(asset({ negoManwon: 5000 }), {
        snapshot: snapshot({
          price: { ...NO_STATS, max_manwon: 0, min_manwon: 0 },
        }),
      }),
      column(asset({ negoManwon: 5000 }), {
        snapshot: snapshot({ price: { ...NO_STATS, max_manwon: 100000 } }),
      }),
    ]
    expect(cells(columns, '네고 폭')).toEqual([
      expected,
      expected,
      expected,
      expected,
    ])
  })

  it('저장 당시 값을 읽을 수 없으면 그 까닭을 적는다', () => {
    const columns = [column(asset({ negoManwon: 5000 }), { snapshot: null })]
    expect(cells(columns, '네고 폭')).toEqual([
      {
        text: '5000만원',
        note: '저장 당시 값을 읽을 수 없어 비율을 내지 않았습니다.',
      },
    ])
  })

  it('0원도 답한 것으로 읽는다', () => {
    const columns = [column(asset({ negoManwon: 0 })), column(asset())]
    expect(cells(columns, '네고 폭')).toEqual([
      { text: '0원 / 28억 9000만원 = 0%' },
      UNANSWERED,
    ])
  })

  it('거주 기록의 칸은 해당 없음으로 둔다', () => {
    const columns = [column(residence()), column(asset())]
    for (const label of ['전세 매물 수', '네고 폭', '금리가 오르면 버티는가']) {
      expect(cells(columns, label)).toEqual([NOT_APPLICABLE, UNANSWERED])
    }
  })

  it('금리가 오르면 버티는가의 답을 그대로 적는다', () => {
    const columns = [column(asset({ stressAnswer: 'tight' }))]
    expect(cells(columns, '금리가 오르면 버티는가')).toEqual([
      { text: '빠듯하다' },
    ])
  })
})
