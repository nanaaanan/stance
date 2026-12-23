import { describe, expect, it } from 'vitest'
import {
  approvalYear,
  buildAreaTabs,
  detailHref,
  formatArea,
  formatDealDate,
  formatFloor,
  groupedAreas,
  isAptSeq,
  isReportPending,
  MAX_TRADE_PAGES,
  parseDetailParams,
  pendingSince,
  pickTab,
  tabFilter,
  tabName,
  tradeMark,
  UNGROUPED_TAB,
} from './complex-detail'

const flags = {
  is_current: true,
  ambiguous_cancel: false,
  cdeal_type: null,
  dealing_gbn: '중개거래',
}

describe('isAptSeq', () => {
  it('구 코드 5자리와 일련번호만 받는다', () => {
    expect(isAptSeq('11680-4394')).toBe(true)
    expect(isAptSeq('11680-')).toBe(false)
    expect(isAptSeq('1168-4394')).toBe(false)
    expect(isAptSeq('11680-4394,apt_nm.eq.x')).toBe(false)
  })
})

describe('buildAreaTabs', () => {
  it('같은 묶음의 면적을 한 탭으로 모으고 작은 면적부터 줄 세운다', () => {
    const tabs = buildAreaTabs(
      [
        { area: 84.99, groupId: '84.97', groupLabel: 85 },
        { area: 59.99, groupId: '59.99', groupLabel: 60 },
        { area: 84.97, groupId: '84.97', groupLabel: 85 },
      ],
      false,
    )
    expect(tabs).toEqual([
      { kind: 'group', id: '59.99', label: 60, areas: [59.99] },
      { kind: 'group', id: '84.97', label: 85, areas: [84.97, 84.99] },
    ])
  })

  const mixed = [
    { area: 120.5, groupId: null, groupLabel: null },
    { area: 59.99, groupId: '59.99', groupLabel: 60 },
    { area: 84.97, groupId: '84.97', groupLabel: 85 },
  ]

  it('묶지 못한 면적이 있으면 평형에 든 면적을 뺀 나머지를 마지막 탭으로 둔다', () => {
    const tab = buildAreaTabs(mixed, false).at(-1)!
    expect(tab).toEqual({
      kind: 'ungrouped',
      id: UNGROUPED_TAB,
      groupedAreas: [59.99, 84.97],
    })
    expect(tabFilter(tab)).toEqual({ notIn: [59.99, 84.97] })
  })

  it('면적 표에 없는 면적의 거래가 있으면 그 탭을 둔다', () => {
    const rows = mixed.filter((row) => row.groupId !== null)
    expect(buildAreaTabs(rows, false).map((tab) => tab.kind)).toEqual([
      'group',
      'group',
    ])
    expect(buildAreaTabs(rows, true).at(-1)).toMatchObject({
      kind: 'ungrouped',
      groupedAreas: [59.99, 84.97],
    })
  })

  it('평형 탭은 그 평형의 면적만 고른다', () => {
    const [first] = buildAreaTabs(mixed, false)
    expect(tabFilter(first)).toEqual({ in: [59.99] })
  })

  it('한 묶음 안에서 표기가 다르면 표기를 비운다', () => {
    const [tab] = buildAreaTabs(
      [
        { area: 84.4, groupId: 'g', groupLabel: 84 },
        { area: 84.6, groupId: 'g', groupLabel: 85 },
      ],
      false,
    )
    expect(tab).toMatchObject({ label: null })
    expect(tabName(tab)).toBe('전용 84.4㎡ ~ 84.6㎡')
  })

  it('면적이 없으면 탭도 없다', () => {
    expect(buildAreaTabs([], false)).toEqual([])
    expect(pickTab([], '59.99', 59.99)).toBeNull()
    expect(groupedAreas([])).toEqual([])
  })
})

describe('pickTab', () => {
  const tabs = buildAreaTabs(
    [
      { area: 59.99, groupId: '59.99', groupLabel: 60 },
      { area: 84.97, groupId: '84.97', groupLabel: 85 },
    ],
    true,
  )

  it('주소가 가리킨 탭을 고른다', () => {
    expect(pickTab(tabs, '84.97', 59.99)?.id).toBe('84.97')
    expect(pickTab(tabs, UNGROUPED_TAB, 59.99)?.id).toBe(UNGROUPED_TAB)
  })

  it('주소에 없거나 모르는 값이면 가장 최근 거래의 면적이 든 탭이다', () => {
    expect(pickTab(tabs, null, 84.97)?.id).toBe('84.97')
    expect(pickTab(tabs, '없는 값', 84.97)?.id).toBe('84.97')
  })

  it('최근 거래의 면적이 어느 평형에도 없으면 그 밖의 면적 탭이다', () => {
    expect(pickTab(tabs, null, 33.3)?.id).toBe(UNGROUPED_TAB)
    expect(pickTab(tabs.slice(0, 2), null, 33.3)?.id).toBe('59.99')
  })

  it('최근 거래의 면적을 모르면 첫 탭이다', () => {
    expect(pickTab(tabs, null, null)?.id).toBe('59.99')
  })
})

describe('parseDetailParams와 detailHref', () => {
  it('읽을 수 없는 값은 기본값으로 둔다', () => {
    expect(parseDetailParams({})).toEqual({ tab: null, pages: 1 })
    expect(parseDetailParams({ group: ['a'], more: '0' })).toEqual({
      tab: null,
      pages: 1,
    })
    expect(parseDetailParams({ more: '-3' }).pages).toBe(1)
    expect(parseDetailParams({ more: '2.5' }).pages).toBe(1)
  })

  it('쪽 수는 상한을 넘지 않는다', () => {
    expect(parseDetailParams({ more: '50' }).pages).toBe(MAX_TRADE_PAGES)
    expect(parseDetailParams({ more: '99' }).pages).toBe(MAX_TRADE_PAGES)
    expect(parseDetailParams({ more: '100' }).pages).toBe(1)
  })

  it('만든 주소를 다시 읽으면 같은 값이다', () => {
    const params = { tab: '84.97', pages: 3 }
    const href = detailHref('11680-4394', params)
    expect(href).toBe('/complex/11680-4394?group=84.97&more=3')
    const query = Object.fromEntries(new URL(href, 'http://x').searchParams)
    expect(parseDetailParams(query)).toEqual(params)
  })

  it('기본값은 주소에 적지 않는다', () => {
    expect(detailHref('11680-4394', { tab: null, pages: 1 })).toBe(
      '/complex/11680-4394',
    )
  })
})

describe('isReportPending', () => {
  // 기준 시각 2026-12-23 02:27 KST
  const asOf = '2026-12-22T17:27:48+00:00'

  it('계약일부터 기한 마지막 날까지는 신고가 더 올 수 있다', () => {
    expect(isReportPending('2026-12-10', asOf, 30)).toBe(true)
    expect(isReportPending('2026-11-23', asOf, 30)).toBe(true)
  })

  it('기한이 하루라도 지났으면 아니다', () => {
    expect(isReportPending('2026-11-22', asOf, 30)).toBe(false)
    expect(isReportPending('2026-03-01', asOf, 30)).toBe(false)
  })

  it('기준 시각의 날짜는 KST로 센다', () => {
    // UTC로는 12-22지만 KST로는 12-23
    expect(isReportPending('2026-11-22', '2026-12-22T15:00:00Z', 30)).toBe(
      false,
    )
    expect(isReportPending('2026-11-22', '2026-12-22T14:59:59Z', 30)).toBe(true)
  })

  it('기준 시각이나 계약일을 읽을 수 없으면 판단하지 않는다', () => {
    expect(isReportPending('2026-12-10', null, 30)).toBe(false)
    expect(isReportPending('2026-12-10', '모름', 30)).toBe(false)
    expect(isReportPending('20261210', asOf, 30)).toBe(false)
  })
})

describe('pendingSince', () => {
  it('isReportPending이 참이 되는 첫 계약일을 돌려준다', () => {
    const asOf = '2026-12-22T17:27:48+00:00'
    const since = pendingSince(asOf, 30)
    expect(since).toBe('2026-11-23')
    expect(isReportPending(since!, asOf, 30)).toBe(true)
    expect(isReportPending('2026-11-22', asOf, 30)).toBe(false)
  })

  it('기준 시각을 읽을 수 없으면 null이다', () => {
    expect(pendingSince(null, 30)).toBeNull()
    expect(pendingSince('모름', 30)).toBeNull()
  })
})

describe('tradeMark', () => {
  it('분류에 따라 표시를 정한다', () => {
    expect(tradeMark(flags)).toBeNull()
    expect(tradeMark({ ...flags, dealing_gbn: '직거래' })).toBe('direct')
    expect(tradeMark({ ...flags, cdeal_type: 'O' })).toBe('cancelled')
    expect(
      tradeMark({ ...flags, cdeal_type: 'O', ambiguous_cancel: true }),
    ).toBe('partly_cancelled')
  })

  it('해제된 직거래는 해제로 표시한다', () => {
    expect(
      tradeMark({ ...flags, cdeal_type: 'O', dealing_gbn: '직거래' }),
    ).toBe('cancelled')
  })
})

describe('표기', () => {
  it('지하층은 음수로 쓰지 않는다', () => {
    expect(formatFloor(-1)).toBe('지하 1층')
    expect(formatFloor(-2)).toBe('지하 2층')
    expect(formatFloor(12)).toBe('12층')
  })

  it('계약일은 점으로 끊는다', () => {
    expect(formatDealDate('2026-11-03')).toBe('2026.11.03')
  })

  it('면적은 끝의 0을 떼고 둘째 자리까지 쓴다', () => {
    expect(formatArea(84.5)).toBe('84.5㎡')
    expect(formatArea(84.9812)).toBe('84.98㎡')
    expect(formatArea(59)).toBe('59㎡')
  })

  it('사용승인일에서 연도를 읽는다', () => {
    expect(approvalYear('2015-09-22')).toBe(2015)
    expect(approvalYear(null)).toBeNull()
    expect(approvalYear('2015')).toBeNull()
  })
})
