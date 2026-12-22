import { describe, expect, it } from 'vitest'
import {
  bandOfArea,
  filterConditions,
  isValidCeilings,
  MAX_PAGE_SIZE,
  pageRange,
  parseSearchFilters,
  sameFilters,
  sectionConditions,
  sectionOrder,
  statsFreshness,
  type AreaBand,
  type Condition,
  type PriceCeilings,
  type SectionRequest,
} from './search-query'

const ceilings: PriceCeilings = {
  boundaryAreaM2: 85,
  upToBoundary: 80000,
  aboveBoundary: 78000,
}

type Row = {
  sgg_cd: string
  min_area: number | null
  max_area: number | null
  valid_count: number | null
  min_price: number | null
}

// 조건을 SQL처럼 평가
//   - NULL과의 비교는 거짓
function compare(op: string, left: unknown, right: string | number): boolean {
  if (left === null || left === undefined)
    return op === 'is' && right === 'null'
  if (op === 'eq') return String(left) === String(right)
  if (op === 'gt') return Number(left) > Number(right)
  if (op === 'lte') return Number(left) <= Number(right)
  return false
}

function matchTerm(row: Row, term: string): boolean {
  const [column, op, ...rest] = term.split('.')
  const value = rest.join('.')
  return compare(op, row[column as keyof Row], value)
}

function matchOr(row: Row, expression: string): boolean {
  const groups = expression.startsWith('and(')
    ? expression
        .split(/,(?=and\()/)
        .map((group) => group.slice(4, -1).split(','))
    : expression.split(',').map((term) => [term])
  return groups.some((terms) => terms.every((term) => matchTerm(row, term)))
}

function matches(row: Row, conditions: Condition[]): boolean {
  return conditions.every((condition) =>
    condition.op === 'or'
      ? matchOr(row, condition.expression)
      : compare(
          condition.op,
          row[condition.column as keyof Row],
          condition.value,
        ),
  )
}

function sectionsOf(row: Row): string[] {
  const requests: SectionRequest[] = [
    { section: 'within', ceilings },
    { section: 'over', ceilings },
    { section: 'undecided', ceilings },
    { section: 'no_price' },
  ]
  return requests
    .filter((request) => matches(row, sectionConditions(request)!))
    .map((request) => request.section)
}

function row(overrides: Partial<Row>): Row {
  return {
    sgg_cd: '11680',
    min_area: 59,
    max_area: 59,
    valid_count: 3,
    min_price: 50000,
    ...overrides,
  }
}

describe('sectionConditions', () => {
  it.each([
    ['경계 이하 면적, 상한과 같은 가격', row({ min_price: 80000 }), 'within'],
    ['경계 이하 면적, 상한보다 1 큰 가격', row({ min_price: 80001 }), 'over'],
    [
      '경계와 같은 면적은 이하 쪽',
      row({ min_area: 85, max_area: 85, min_price: 80000 }),
      'within',
    ],
    [
      '경계 초과 면적, 낮은 상한과 같은 가격',
      row({ min_area: 114, max_area: 114, min_price: 78000 }),
      'within',
    ],
    [
      '경계 초과 면적, 낮은 상한보다 1 큰 가격',
      row({ min_area: 114, max_area: 114, min_price: 78001 }),
      'over',
    ],
    [
      '경계에 걸친 그룹, 낮은 상한 이하',
      row({ min_area: 84.9, max_area: 85.3, min_price: 78000 }),
      'within',
    ],
    [
      '경계에 걸친 그룹, 두 상한 사이',
      row({ min_area: 84.9, max_area: 85.3, min_price: 78001 }),
      'undecided',
    ],
    [
      '경계에 걸친 그룹, 높은 상한과 같은 가격',
      row({ min_area: 84.9, max_area: 85.3, min_price: 80000 }),
      'undecided',
    ],
    [
      '경계에 걸친 그룹, 높은 상한 초과',
      row({ min_area: 84.9, max_area: 85.3, min_price: 80001 }),
      'over',
    ],
    ['창 안 거래 없음', row({ valid_count: 0, min_price: null }), 'no_price'],
    ['통계 행 없음', row({ valid_count: null, min_price: null }), 'no_price'],
    [
      '표시그룹 없는 단지',
      row({
        min_area: null,
        max_area: null,
        valid_count: null,
        min_price: null,
      }),
      'no_price',
    ],
  ])('%s -> %s 하나에만 속함', (_name, target, expected) => {
    expect(sectionsOf(target)).toEqual([expected])
  })

  it('priced는 창 안 거래가 있는 행만', () => {
    const conditions = sectionConditions({ section: 'priced' })!
    expect(matches(row({ valid_count: 1 }), conditions)).toBe(true)
    expect(matches(row({ valid_count: 0 }), conditions)).toBe(false)
    expect(matches(row({ valid_count: null }), conditions)).toBe(false)
  })

  it('over의 두 갈래는 겹치지 않고 합치면 over 전체', () => {
    const rows = [
      row({ min_price: 80001 }),
      row({ min_area: 84.9, max_area: 85.3, min_price: 80001 }),
      row({ min_area: 114, max_area: 114, min_price: 78001 }),
      row({ min_area: 114, max_area: 114, min_price: 78000 }),
      row({ min_price: 80000 }),
      row({ valid_count: 0, min_price: null }),
    ]
    const whole = sectionConditions({ section: 'over', ceilings })!
    const lower = sectionConditions({
      section: 'over',
      ceilings,
      branch: 'fromUpToBoundary',
    })!
    const upper = sectionConditions({
      section: 'over',
      ceilings,
      branch: 'aboveBoundary',
    })!
    expect(rows.map((r) => matches(r, lower))).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ])
    expect(rows.map((r) => matches(r, upper))).toEqual([
      false,
      false,
      true,
      false,
      false,
      false,
    ])
    for (const r of rows) {
      expect(matches(r, whole)).toBe(matches(r, lower) || matches(r, upper))
    }
  })

  it('상한이 0이면 예산 안에 드는 행이 없음', () => {
    const zero = { boundaryAreaM2: 85, upToBoundary: 0, aboveBoundary: 0 }
    const conditions = sectionConditions({ section: 'within', ceilings: zero })!
    expect(matches(row({ min_price: 1 }), conditions)).toBe(false)
  })

  it.each([
    ['음수', { ...ceilings, aboveBoundary: -1 }],
    ['소수', { ...ceilings, upToBoundary: 80000.5 }],
    ['NaN', { ...ceilings, upToBoundary: Number.NaN }],
    ['넓은 면적의 상한이 더 큼', { ...ceilings, aboveBoundary: 80001 }],
    ['경계 면적 0', { ...ceilings, boundaryAreaM2: 0 }],
    ['경계 면적 무한대', { ...ceilings, boundaryAreaM2: Infinity }],
    ['경계 면적 소수', { ...ceilings, boundaryAreaM2: 85.5 }],
  ])('상한이 잘못되면 null: %s', (_name, bad) => {
    expect(isValidCeilings(bad)).toBe(false)
    expect(sectionConditions({ section: 'within', ceilings: bad })).toBeNull()
    expect(sectionConditions({ section: 'over', ceilings: bad })).toBeNull()
    expect(
      sectionConditions({ section: 'undecided', ceilings: bad }),
    ).toBeNull()
  })

  it('조건 문자열은 상한과 경계 면적을 그대로 실음', () => {
    expect(sectionConditions({ section: 'within', ceilings })).toEqual([
      { op: 'gt', column: 'valid_count', value: 0 },
      {
        op: 'or',
        expression:
          'and(max_area.lte.85,min_price.lte.80000),and(max_area.gt.85,min_price.lte.78000)',
      },
    ])
    expect(sectionConditions({ section: 'over', ceilings })).toEqual([
      { op: 'gt', column: 'valid_count', value: 0 },
      {
        op: 'or',
        expression:
          'and(min_area.lte.85,min_price.gt.80000),and(min_area.gt.85,min_price.gt.78000)',
      },
    ])
  })

  it('두 상한이 같으면 undecided에 드는 행이 없음', () => {
    const same = { ...ceilings, aboveBoundary: ceilings.upToBoundary }
    const conditions = sectionConditions({
      section: 'undecided',
      ceilings: same,
    })!
    for (const price of [79999, 80000, 80001]) {
      const straddling = row({
        min_area: 84.9,
        max_area: 85.3,
        min_price: price,
      })
      expect(matches(straddling, conditions)).toBe(false)
    }
  })

  it('두 상한이 같아도 유효', () => {
    expect(
      isValidCeilings({ ...ceilings, aboveBoundary: ceilings.upToBoundary }),
    ).toBe(true)
  })
})

describe('filterConditions', () => {
  const groups = [
    row({ min_area: 59, max_area: 59 }),
    row({ min_area: 60, max_area: 60 }),
    row({ min_area: 59.9, max_area: 60.4 }),
    row({ min_area: 84.9, max_area: 84.9 }),
    row({ min_area: 85, max_area: 85 }),
    row({ min_area: 84.9, max_area: 85.3 }),
    row({ min_area: 114, max_area: 114 }),
    row({ min_area: 102, max_area: 102 }),
    row({ min_area: 101.8, max_area: 102.3 }),
    row({ min_area: null, max_area: null }),
  ]
  const pick = (areaBand: AreaBand) =>
    groups.map((g) => matches(g, filterConditions({ sggCd: null, areaBand })))

  it('면적 구간은 그룹의 면적 범위와 겹치는 행을 통과', () => {
    expect(pick('upTo60')).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ])
    expect(pick('upTo85')).toEqual([
      false,
      false,
      true,
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ])
    expect(pick('upTo102')).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      false,
      true,
      true,
      false,
    ])
    expect(pick('over102')).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      false,
      true,
      false,
    ])
  })

  it('구는 같은 코드만 통과', () => {
    const conditions = filterConditions({ sggCd: '11680', areaBand: null })
    expect(conditions).toEqual([{ op: 'eq', column: 'sgg_cd', value: '11680' }])
    expect(matches(row({ sgg_cd: '11650' }), conditions)).toBe(false)
  })

  it('고르지 않으면 조건 없음', () => {
    expect(filterConditions({ sggCd: null, areaBand: null })).toEqual([])
  })
})

describe('sectionOrder', () => {
  it.each(['within', 'over', 'undecided', 'no_price', 'priced'] as const)(
    '%s의 정렬은 apt_seq, group_id로 끝남',
    (section) => {
      expect(sectionOrder(section).slice(-2)).toEqual([
        { column: 'apt_seq', ascending: true },
        { column: 'group_id', ascending: true, nullsFirst: false },
      ])
    },
  )

  it('예산 안은 거래건수 많은 순, 같으면 최저가 낮은 순', () => {
    expect(sectionOrder('within').slice(0, 2)).toEqual([
      { column: 'valid_count', ascending: false },
      { column: 'min_price', ascending: true },
    ])
    expect(sectionOrder('priced')).toEqual(sectionOrder('within'))
    expect(sectionOrder('undecided')).toEqual(sectionOrder('within'))
  })

  it('예산 초과는 최저가 낮은 순', () => {
    expect(sectionOrder('over')[0]).toEqual({
      column: 'min_price',
      ascending: true,
    })
    expect(sectionOrder('over')).toHaveLength(3)
  })

  it('가격 없음은 마지막 거래월이 최근인 순, 없는 값은 뒤', () => {
    expect(sectionOrder('no_price')[0]).toEqual({
      column: 'last_valid_ym',
      ascending: false,
      nullsFirst: false,
    })
    expect(sectionOrder('no_price')).toHaveLength(3)
  })
})

describe('pageRange', () => {
  it('양 끝을 포함한 범위', () => {
    expect(pageRange({ limit: 20, offset: 40 })).toEqual({ from: 40, to: 59 })
    expect(pageRange({ limit: 1, offset: 0 })).toEqual({ from: 0, to: 0 })
  })

  it('끝이 안전 정수 안이면 통과', () => {
    const last = Number.MAX_SAFE_INTEGER - 1
    expect(pageRange({ limit: 1, offset: last })).toEqual({
      from: last,
      to: last,
    })
  })

  it('한 번에 읽는 행 수의 상한', () => {
    expect(pageRange({ limit: MAX_PAGE_SIZE, offset: 0 })).toEqual({
      from: 0,
      to: MAX_PAGE_SIZE - 1,
    })
    expect(pageRange({ limit: MAX_PAGE_SIZE + 1, offset: 0 })).toEqual({
      from: 0,
      to: MAX_PAGE_SIZE - 1,
    })
  })

  it.each([
    { limit: 0, offset: 0 },
    { limit: -1, offset: 0 },
    { limit: 1.5, offset: 0 },
    { limit: 10, offset: -1 },
    { limit: 10, offset: 0.5 },
    { limit: Number.NaN, offset: 0 },
    { limit: 10, offset: Infinity },
    { limit: 20, offset: Number.MAX_SAFE_INTEGER },
    { limit: 1, offset: Number.MAX_SAFE_INTEGER },
  ])('잘못된 값은 null: %o', (page) => {
    expect(pageRange(page)).toBeNull()
  })
})

describe('parseSearchFilters', () => {
  const codes = ['11680', '11650']

  it('목록에 있는 값만 받음', () => {
    expect(parseSearchFilters({ sgg: '11680', area: 'upTo85' }, codes)).toEqual(
      {
        sggCd: '11680',
        areaBand: 'upTo85',
      },
    )
  })

  it.each([
    [{ sgg: '99999', area: 'huge' }],
    [{ sgg: ['11680'], area: ['upTo85'] }],
    [{ sgg: '11680,min_price.gt.0', area: 'upTo85)' }],
    [{}],
  ])('목록에 없는 값은 고르지 않은 것: %o', (raw) => {
    expect(parseSearchFilters(raw, codes)).toEqual({
      sggCd: null,
      areaBand: null,
    })
  })
})

describe('statsFreshness', () => {
  it('통계가 없으면 미계산', () => {
    expect(statsFreshness(null, new Date('2026-12-22T00:00:00Z'))).toBe(
      'not_computed',
    )
  })

  it('창의 끝이 KST 지난달이면 현재 값', () => {
    const now = new Date('2026-12-22T03:00:00Z')
    expect(statsFreshness('202611', now)).toBe('current')
    expect(statsFreshness('202610', now)).toBe('stale')
    expect(statsFreshness('202612', now)).toBe('stale')
  })

  it('달이 바뀌는 시각은 KST 기준', () => {
    // KST 2026-12-01 00:00 직전과 직후
    expect(statsFreshness('202610', new Date('2026-11-30T14:59:59Z'))).toBe(
      'current',
    )
    expect(statsFreshness('202611', new Date('2026-11-30T15:00:00Z'))).toBe(
      'current',
    )
    expect(statsFreshness('202610', new Date('2026-11-30T15:00:00Z'))).toBe(
      'stale',
    )
  })

  it('한 자리 달은 0을 채워 비교', () => {
    expect(statsFreshness('202609', new Date('2026-10-10T00:00:00Z'))).toBe(
      'current',
    )
  })

  it('1월에는 지난해 12월이 지난달', () => {
    expect(statsFreshness('202612', new Date('2027-01-05T00:00:00Z'))).toBe(
      'current',
    )
  })
})

describe('sameFilters', () => {
  const base = { sggCd: '11680', areaBand: 'upTo85' } as const

  it('구와 면적 구간이 모두 같으면 같은 필터', () => {
    expect(sameFilters(base, { ...base })).toBe(true)
    expect(
      sameFilters(
        { sggCd: null, areaBand: null },
        { sggCd: null, areaBand: null },
      ),
    ).toBe(true)
  })

  it('하나라도 다르면 다른 필터', () => {
    expect(sameFilters(base, { ...base, sggCd: '11650' })).toBe(false)
    expect(sameFilters(base, { ...base, areaBand: null })).toBe(false)
  })
})

describe('그룹의 면적 구간', () => {
  it.each([
    [59.9, 'upTo60'],
    [60, 'upTo60'],
    [60.01, 'upTo85'],
    [85, 'upTo85'],
    [85.01, 'upTo102'],
    [102, 'upTo102'],
    [102.01, 'over102'],
    [114.5, 'over102'],
  ])('%s㎡ -> %s', (area, band) => {
    expect(bandOfArea(area)).toBe(band)
  })

  it.each([null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    '면적이 %s이면 구간이 없다',
    (area) => {
      expect(bandOfArea(area)).toBeNull()
    },
  )

  it('구간으로 조회하면 그룹 자신이 조건을 통과한다', () => {
    for (const [min, max] of [
      [59, 61],
      [84.9, 85.3],
      [30, 120],
      [90, 90],
      [101.8, 102.3],
      [130, 130],
    ]) {
      const band = bandOfArea(min)
      const conditions = filterConditions({ sggCd: null, areaBand: band })
      for (const condition of conditions) {
        if (condition.op === 'or' || condition.op === 'eq') continue
        const value = condition.column === 'min_area' ? min : max
        expect(
          condition.op === 'gt'
            ? value > Number(condition.value)
            : value <= Number(condition.value),
        ).toBe(true)
      }
    }
  })
})
