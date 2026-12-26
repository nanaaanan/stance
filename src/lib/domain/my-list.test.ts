import { describe, expect, it } from 'vitest'
import {
  complexKey,
  countMyItems,
  mergeMyItems,
  savedRequestSchema,
  sortMyItems,
  type MyItem,
} from './my-list'

const A = '11680-1'
const B = '11680-2'

function item(
  aptSeq: string,
  groupId: string | null,
  savedAt: string | null,
  visit: MyItem['visit'] = null,
  example = false,
): MyItem {
  return { aptSeq, groupId, savedAt, visit, example }
}

describe('savedRequestSchema', () => {
  it.each([
    ['표시그룹이 있는 저장', { aptSeq: A, groupId: 'g1' }, true],
    ['표시그룹 없이 단지만', { aptSeq: A, groupId: null }, true],
    ['단지 번호 모양이 아님', { aptSeq: 'abc', groupId: null }, false],
    ['빈 표시그룹', { aptSeq: A, groupId: '' }, false],
    ['65자 표시그룹', { aptSeq: A, groupId: 'g'.repeat(65) }, false],
    ['64자 표시그룹', { aptSeq: A, groupId: 'g'.repeat(64) }, true],
    ['표시그룹 칸이 빠짐', { aptSeq: A }, false],
    ['모르는 칸이 섞임', { aptSeq: A, groupId: null, userId: 'x' }, false],
  ])('%s', (_name, body, ok) => {
    expect(savedRequestSchema.safeParse(body).success).toBe(ok)
  })
})

describe('complexKey', () => {
  it('표시그룹이 없는 것끼리는 같은 곳이다', () => {
    expect(complexKey({ aptSeq: A, groupId: null })).toBe(
      complexKey({ aptSeq: A, groupId: null }),
    )
  })

  it('단지나 표시그룹이 다르면 다른 곳이다', () => {
    const keys = [
      complexKey({ aptSeq: A, groupId: null }),
      complexKey({ aptSeq: A, groupId: 'g1' }),
      complexKey({ aptSeq: A, groupId: 'g2' }),
      complexKey({ aptSeq: B, groupId: 'g1' }),
    ]
    expect(new Set(keys).size).toBe(4)
  })
})

describe('mergeMyItems', () => {
  it('저장과 기록이 같은 곳이면 한 줄이 된다', () => {
    const items = mergeMyItems(
      [
        {
          aptSeq: A,
          groupId: 'g1',
          savedAt: '2026-12-01T00:00:00Z',
          isExample: false,
        },
      ],
      [
        {
          aptSeq: A,
          groupId: 'g1',
          visitId: 'v1',
          nextAction: 'keep',
          isExample: false,
        },
      ],
    )
    expect(items).toEqual([
      item(A, 'g1', '2026-12-01T00:00:00Z', { id: 'v1', nextAction: 'keep' }),
    ])
  })

  it('표시그룹이 없는 저장과 기록도 한 줄이 된다', () => {
    const items = mergeMyItems(
      [
        {
          aptSeq: A,
          groupId: null,
          savedAt: '2026-12-01T00:00:00Z',
          isExample: false,
        },
      ],
      [
        {
          aptSeq: A,
          groupId: null,
          visitId: 'v1',
          nextAction: null,
          isExample: false,
        },
      ],
    )
    expect(items).toHaveLength(1)
    expect(items[0].visit).toEqual({ id: 'v1', nextAction: null })
  })

  it('저장을 푼 곳의 기록은 저장 시각 없이 남는다', () => {
    const items = mergeMyItems(
      [],
      [
        {
          aptSeq: A,
          groupId: 'g1',
          visitId: 'v1',
          nextAction: 'drop',
          isExample: false,
        },
      ],
    )
    expect(items).toEqual([
      item(A, 'g1', null, { id: 'v1', nextAction: 'drop' }),
    ])
  })

  it('같은 단지의 다른 표시그룹은 줄이 따로다', () => {
    const items = mergeMyItems(
      [
        {
          aptSeq: A,
          groupId: 'g1',
          savedAt: '2026-12-01T00:00:00Z',
          isExample: false,
        },
      ],
      [
        {
          aptSeq: A,
          groupId: 'g2',
          visitId: 'v1',
          nextAction: null,
          isExample: false,
        },
      ],
    )
    expect(items).toEqual([
      item(A, 'g1', '2026-12-01T00:00:00Z'),
      item(A, 'g2', null, { id: 'v1', nextAction: null }),
    ])
  })
})

describe('mergeMyItems의 예시 표시', () => {
  const saved = { aptSeq: A, groupId: 'g1', savedAt: '2026-12-01T00:00:00Z' }
  const visit = { aptSeq: A, groupId: 'g1', visitId: 'v1', nextAction: null }

  it.each([
    [true, false],
    [false, true],
    [true, true],
  ])('저장이 %s, 기록이 %s이면 예시 줄이다', (savedExample, visitExample) => {
    const items = mergeMyItems(
      [{ ...saved, isExample: savedExample }],
      [{ ...visit, isExample: visitExample }],
    )
    expect(items[0].example).toBe(true)
  })

  it('둘 다 직접 만든 것이면 예시 줄이 아니다', () => {
    const items = mergeMyItems(
      [{ ...saved, isExample: false }],
      [{ ...visit, isExample: false }],
    )
    expect(items[0].example).toBe(false)
  })

  it('기록만 남은 예시도 예시 줄이다', () => {
    expect(mergeMyItems([], [{ ...visit, isExample: true }])[0].example).toBe(
      true,
    )
  })
})

describe('sortMyItems', () => {
  const visit = { id: 'v', nextAction: null }
  const savedOld = item(A, 'old', '2026-12-01T00:00:00Z')
  const savedNew = item(A, 'new', '2026-12-05T00:00:00Z')
  const visitedOld = item(B, 'old', '2026-11-01T00:00:00Z', visit)
  const onlyVisitB = item(B, 'x', null, visit)
  const onlyVisitA = item(A, 'x', null, visit)
  const all = [savedOld, onlyVisitB, visitedOld, savedNew, onlyVisitA]

  it('거주 관점은 기록이 있는 곳이 앞이다', () => {
    expect(sortMyItems(all, 'residence')).toEqual([
      visitedOld,
      onlyVisitA,
      onlyVisitB,
      savedNew,
      savedOld,
    ])
  })

  it.each([['asset' as const], [null]])(
    '%s 관점은 저장한 곳이 앞이고 최근 저장이 먼저다',
    (direction) => {
      expect(sortMyItems(all, direction)).toEqual([
        savedNew,
        savedOld,
        visitedOld,
        onlyVisitA,
        onlyVisitB,
      ])
    },
  )

  it('받은 배열을 바꾸지 않는다', () => {
    const input = [savedOld, savedNew]
    sortMyItems(input, 'asset')
    expect(input).toEqual([savedOld, savedNew])
  })

  it('같은 줄 둘은 받은 순서를 지킨다', () => {
    const twin = { ...onlyVisitA }
    const sorted = sortMyItems([onlyVisitA, twin], 'asset')
    expect(sorted[0]).toBe(onlyVisitA)
    expect(sorted[1]).toBe(twin)
  })
})

describe('countMyItems', () => {
  it('저장과 기록을 따로 세고 재방문도 센다', () => {
    expect(
      countMyItems([
        item(A, 'g1', '2026-12-01T00:00:00Z'),
        item(A, 'g2', '2026-12-01T00:00:00Z', {
          id: 'v1',
          nextAction: 'revisit',
        }),
        item(B, 'g1', null, { id: 'v2', nextAction: 'keep' }),
        item(B, 'g2', null, { id: 'v3', nextAction: null }),
        item(B, null, '2026-12-02T00:00:00Z'),
      ]),
    ).toEqual({ savedCount: 3, visitCount: 3, revisitCount: 1 })
  })

  it('빈 목록은 전부 0이다', () => {
    expect(countMyItems([])).toEqual({
      savedCount: 0,
      visitCount: 0,
      revisitCount: 0,
    })
  })
})
