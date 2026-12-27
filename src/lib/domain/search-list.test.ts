import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  alternativeCount,
  countReachableDistricts,
  coversDistricts,
  districtFloorsSchema,
  fillDistrictFloors,
  formatAsOfDate,
  listHref,
  listSequence,
  pageCount,
  parseListParams,
  planPage,
  thinSampleMessage,
  type SectionTotal,
} from './search-list'

describe('목록 상태 읽기', () => {
  it('값이 없으면 첫 쪽이고 초과는 닫혀 있다', () => {
    expect(parseListParams({})).toEqual({ showOver: false, page: 1 })
  })

  it('over가 1일 때만 초과를 연다', () => {
    expect(parseListParams({ over: '1' }).showOver).toBe(true)
    expect(parseListParams({ over: 'true' }).showOver).toBe(false)
    expect(parseListParams({ over: 1 }).showOver).toBe(false)
  })

  it.each([
    ['1', 1],
    ['7', 7],
    ['999999', 999999],
  ])('page %s -> %i', (raw, expected) => {
    expect(parseListParams({ page: raw }).page).toBe(expected)
  })

  it.each(['0', '-1', '1.5', '01', '1e3', ' 2', '2 ', '1000000', 'a', ''])(
    'page %j는 첫 쪽으로 본다',
    (raw) => {
      expect(parseListParams({ page: raw }).page).toBe(1)
    },
  )

  it('문자열이 아닌 page는 첫 쪽으로 본다', () => {
    expect(parseListParams({ page: ['2', '3'] }).page).toBe(1)
    expect(parseListParams({ page: 2 }).page).toBe(1)
  })
})

describe('묶음의 순서', () => {
  it('예산이 없으면 가격이 있는 곳과 없는 곳', () => {
    expect(listSequence({ hasBudget: false, showOver: false })).toEqual([
      'priced',
      'no_price',
    ])
    expect(listSequence({ hasBudget: false, showOver: true })).toEqual([
      'priced',
      'no_price',
    ])
  })

  it('예산이 있으면 초과는 숨기고 거래 없는 곳은 맨 뒤', () => {
    expect(listSequence({ hasBudget: true, showOver: false })).toEqual([
      'within',
      'undecided',
      'no_price',
    ])
  })

  it('초과를 열면 거래 없는 곳 앞에 온다', () => {
    expect(listSequence({ hasBudget: true, showOver: true })).toEqual([
      'within',
      'undecided',
      'over',
      'no_price',
    ])
  })
})

describe('쪽 나누기', () => {
  const totals: SectionTotal[] = [
    { section: 'within', total: 25 },
    { section: 'undecided', total: 0 },
    { section: 'over', total: 3 },
    { section: 'no_price', total: 30 },
  ]

  it('첫 쪽은 첫 묶음의 앞부분', () => {
    expect(planPage(totals, 1, 20)).toEqual([
      { section: 'within', offset: 0, limit: 20 },
    ])
  })

  it('묶음의 끝에 걸친 쪽은 다음 묶음으로 이어지고 빈 묶음은 건너뛴다', () => {
    expect(planPage(totals, 2, 20)).toEqual([
      { section: 'within', offset: 20, limit: 5 },
      { section: 'over', offset: 0, limit: 3 },
      { section: 'no_price', offset: 0, limit: 12 },
    ])
  })

  it('마지막 쪽은 남은 만큼만', () => {
    expect(planPage(totals, 3, 20)).toEqual([
      { section: 'no_price', offset: 12, limit: 18 },
    ])
  })

  it('끝을 넘은 쪽은 비어 있다', () => {
    expect(planPage(totals, 4, 20)).toEqual([])
  })

  it('쪽이 묶음의 끝에서 꽉 차면 다음 묶음을 넣지 않는다', () => {
    expect(
      planPage(
        [
          { section: 'within', total: 20 },
          { section: 'no_price', total: 5 },
        ],
        1,
        20,
      ),
    ).toEqual([{ section: 'within', offset: 0, limit: 20 }])
  })

  it('모든 쪽을 이으면 각 묶음을 빠짐없이 한번씩 지난다', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 60 }), {
          minLength: 1,
          maxLength: 4,
        }),
        fc.integer({ min: 1, max: 25 }),
        (counts, pageSize) => {
          const sections = ['within', 'undecided', 'over', 'no_price'] as const
          const list = counts.map((total, i) => ({
            section: sections[i],
            total,
          }))
          const seen = new Map<string, number>()
          const pages = pageCount(list, pageSize)
          for (let page = 1; page <= pages; page += 1) {
            const slices = planPage(list, page, pageSize)
            const size = slices.reduce((acc, s) => acc + s.limit, 0)
            expect(size).toBeLessThanOrEqual(pageSize)
            if (page < pages) expect(size).toBe(pageSize)
            for (const slice of slices) {
              expect(slice.limit).toBeGreaterThan(0)
              expect(slice.offset).toBe(seen.get(slice.section) ?? 0)
              seen.set(slice.section, slice.offset + slice.limit)
            }
          }
          for (const { section, total } of list) {
            expect(seen.get(section) ?? 0).toBe(total)
          }
          expect(planPage(list, pages + 1, pageSize)).toEqual([])
        },
      ),
    )
  })

  it('쪽수는 올림이고 비어 있어도 1이다', () => {
    expect(pageCount(totals, 20)).toBe(3)
    expect(pageCount([{ section: 'within', total: 40 }], 20)).toBe(2)
    expect(pageCount([{ section: 'within', total: 41 }], 20)).toBe(3)
    expect(pageCount([], 20)).toBe(1)
    expect(pageCount([{ section: 'within', total: 0 }], 20)).toBe(1)
  })
})

describe('얇은 표본', () => {
  it('1건과 2건에만 문구가 있다', () => {
    expect(thinSampleMessage(1)).toContain('단 1건뿐입니다')
    expect(thinSampleMessage(2)).toContain('단 2건 등록되어 있습니다')
  })

  it.each([null, 0, 3, 12])('%s건이면 문구가 없다', (count) => {
    expect(thinSampleMessage(count)).toBeNull()
  })
})

describe('대안 개수', () => {
  it('자신이 예산 안 묶음에 있으면 하나를 뺀다', () => {
    expect(alternativeCount(8, true)).toBe(7)
    expect(alternativeCount(8, false)).toBe(8)
  })

  it('다른 곳이 없으면 알리지 않는다', () => {
    expect(alternativeCount(1, true)).toBeNull()
    expect(alternativeCount(0, false)).toBeNull()
    expect(alternativeCount(0, true)).toBeNull()
  })

  it('한 곳이라도 있으면 알린다', () => {
    expect(alternativeCount(2, true)).toBe(1)
    expect(alternativeCount(1, false)).toBe(1)
  })
})

describe('목록 주소', () => {
  const none = { sggCd: null, areaBand: null }

  it('기본 상태는 쿼리가 없다', () => {
    expect(listHref(none, { showOver: false, page: 1 })).toBe('/search')
  })

  it('고른 값만 싣는다', () => {
    expect(
      listHref(
        { sggCd: '11680', areaBand: 'upTo85' },
        { showOver: true, page: 3 },
      ),
    ).toBe('/search?sgg=11680&area=upTo85&over=1&page=3')
    expect(listHref(none, { showOver: false, page: 2 })).toBe('/search?page=2')
    expect(listHref(none, { showOver: true, page: 1 })).toBe('/search?over=1')
    expect(
      listHref(
        { sggCd: '11680', areaBand: null },
        { showOver: false, page: 1 },
      ),
    ).toBe('/search?sgg=11680')
    expect(
      listHref(
        { sggCd: null, areaBand: 'over102' },
        { showOver: false, page: 1 },
      ),
    ).toBe('/search?area=over102')
  })
})

describe('데이터 기준일', () => {
  it('KST 날짜로 적는다', () => {
    expect(formatAsOfDate('2026-12-20T23:37:55Z')).toBe('2026.12.21')
    expect(formatAsOfDate('2026-12-20T14:59:59Z')).toBe('2026.12.20')
    expect(formatAsOfDate('2026-01-05T00:00:00+09:00')).toBe('2026.01.05')
  })

  it('읽을 수 없으면 null이다', () => {
    expect(formatAsOfDate(null)).toBeNull()
    expect(formatAsOfDate('어제')).toBeNull()
  })
})

describe('예산 안에 드는 곳이 있는 구의 수', () => {
  const ceilings = {
    boundaryAreaM2: 85,
    upToBoundary: 30000,
    aboveBoundary: 29000,
  }
  const floor = (
    upToBoundary: number | null,
    aboveBoundary: number | null,
  ) => ({
    sggCd: '11680',
    upToBoundary,
    aboveBoundary,
  })

  it.each([
    ['좁은 쪽 최저가가 상한과 같다', floor(30000, null), 1],
    ['좁은 쪽 최저가가 상한을 1만원 넘는다', floor(30001, null), 0],
    ['넓은 쪽 최저가가 상한과 같다', floor(null, 29000), 1],
    ['넓은 쪽 최저가가 상한을 1만원 넘는다', floor(null, 29001), 0],
    ['넓은 쪽은 좁은 쪽 상한으로 재지 않는다', floor(40000, 29500), 0],
    ['한쪽만 들어도 센다', floor(40000, 20000), 1],
    ['양쪽 다 거래가 없다', floor(null, null), 0],
  ])('%s', (_name, value, expected) => {
    expect(countReachableDistricts([value], ceilings)).toBe(expected)
  })

  it('구마다 따로 센다', () => {
    expect(
      countReachableDistricts(
        [floor(10000, null), floor(50000, 50000), floor(null, 20000)],
        ceilings,
      ),
    ).toBe(2)
    expect(countReachableDistricts([], ceilings)).toBe(0)
  })

  it('상한이 0이면 드는 구가 없다', () => {
    expect(
      countReachableDistricts([floor(1, 1)], {
        boundaryAreaM2: 85,
        upToBoundary: 0,
        aboveBoundary: 0,
      }),
    ).toBe(0)
  })
})

describe('구별 최저가 응답 검사', () => {
  it('형식에 맞는 응답을 받는다', () => {
    const body = {
      floors: [{ sggCd: '11680', upToBoundary: 30000, aboveBoundary: null }],
    }
    expect(districtFloorsSchema.safeParse(body).success).toBe(true)
  })

  it.each([
    [{ error: 'unavailable' }],
    [
      {
        floors: [
          { sggCd: '11680', upToBoundary: '30000', aboveBoundary: null },
        ],
      },
    ],
    [{ floors: [{ sggCd: '11680', upToBoundary: 0, aboveBoundary: null }] }],
    [{ floors: [{ sggCd: '11680', upToBoundary: 1.5, aboveBoundary: null }] }],
    [{ floors: [{ sggCd: '11680', upToBoundary: 30000 }] }],
    [null],
  ])('형식이 다른 응답은 거절한다: %o', (body) => {
    expect(districtFloorsSchema.safeParse(body).success).toBe(false)
  })
})

describe('구가 빠짐없이 들어 있는지', () => {
  const floor = (sggCd: string) => ({
    sggCd,
    upToBoundary: 30000,
    aboveBoundary: null,
  })
  const codes = ['11680', '11650']

  it('구마다 한번씩 있으면 통과한다', () => {
    expect(coversDistricts([floor('11650'), floor('11680')], codes)).toBe(true)
  })

  it.each([
    ['빈 응답', []],
    ['구 하나가 빠짐', [floor('11680')]],
    ['같은 구가 두번', [floor('11680'), floor('11680')]],
    ['모르는 구', [floor('11680'), floor('99999')]],
    ['구가 더 많음', [floor('11680'), floor('11650'), floor('11110')]],
  ])('%s이면 거절한다', (_name, floors) => {
    expect(coversDistricts(floors, codes)).toBe(false)
  })
})

describe('구별 행 채우기', () => {
  const codes = ['11650', '11680', '11110']
  const row = (
    sggCd: string,
    upToBoundary: number | null,
    aboveBoundary: number | null,
  ) => ({ sggCd, upToBoundary, aboveBoundary })

  it('구 목록의 순서대로 놓는다', () => {
    expect(
      fillDistrictFloors(codes, [
        row('11110', 50000, null),
        row('11680', 120000, 200000),
        row('11650', null, 180000),
      ]),
    ).toEqual([
      row('11650', null, 180000),
      row('11680', 120000, 200000),
      row('11110', 50000, null),
    ])
  })

  it('행이 없는 구는 양쪽 다 거래 없음으로 채운다', () => {
    expect(fillDistrictFloors(codes, [row('11680', 120000, 200000)])).toEqual([
      row('11650', null, null),
      row('11680', 120000, 200000),
      row('11110', null, null),
    ])
    expect(fillDistrictFloors(codes, [])).toEqual(
      codes.map((code) => row(code, null, null)),
    )
  })

  it('목록에 없는 구의 행은 버린다', () => {
    expect(
      fillDistrictFloors(
        ['11680'],
        [row('99999', 1, 1), row('11680', 120000, null)],
      ),
    ).toEqual([row('11680', 120000, null)])
  })

  it('같은 구가 두번 오면 읽기 실패로 본다', () => {
    expect(
      fillDistrictFloors(codes, [
        row('11680', 120000, null),
        row('11680', 90000, null),
      ]),
    ).toBeNull()
    expect(
      fillDistrictFloors(['11680'], [row('99999', 1, 1), row('99999', 2, 2)]),
    ).toBeNull()
  })
})
