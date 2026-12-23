import { classifyTrade, type TradeFlags } from './clean'

// 거래 목록을 한번에 늘리는 건수
export const TRADE_PAGE_SIZE = 20

// 더 보기를 누를 수 있는 횟수의 상한
//   - 주소의 숫자가 그대로 조회 범위가 되므로 끝을 둠
//   - API가 한 요청에 돌려주는 행이 1000개까지라 그 안에 맞춤
//     - 넘겨서 요청하면 목록이 늘지 않는데 더 보기는 계속 보임
export const MAX_TRADE_PAGES = 50

// 단지 번호는 구 코드 5자리와 일련번호
const APT_SEQ = /^\d{5}-\d{1,8}$/

export function isAptSeq(value: string): boolean {
  return APT_SEQ.test(value)
}

export type AreaRow = {
  area: number
  groupId: string | null
  groupLabel: number | null
}

// 거래 목록의 탭 하나
//   - ungrouped는 어느 평형에도 들지 않는 거래를 모은 탭
//   - 들어갈 면적을 나열하지 않고 평형에 든 면적(groupedAreas)을 뺀 나머지로 정함
//     - 면적 표에 아직 없는 새 면적의 거래도 이 탭에 보임
export type AreaTab =
  | { kind: 'group'; id: string; label: number | null; areas: number[] }
  | { kind: 'ungrouped'; id: typeof UNGROUPED_TAB; groupedAreas: number[] }

export const UNGROUPED_TAB = 'etc'

// 탭이 거래를 고르는 조건
export type AreaFilter = { in: number[] } | { notIn: number[] }

export function tabFilter(tab: AreaTab): AreaFilter {
  return tab.kind === 'group' ? { in: tab.areas } : { notIn: tab.groupedAreas }
}

export function groupedAreas(rows: readonly AreaRow[]): number[] {
  return rows
    .filter((row) => row.groupId !== null)
    .map((row) => row.area)
    .toSorted((a, b) => a - b)
}

// hasOutsideTrades는 평형에 든 면적 밖의 거래가 한건이라도 있는지
export function buildAreaTabs(
  rows: readonly AreaRow[],
  hasOutsideTrades: boolean,
): AreaTab[] {
  const groups = new Map<
    string,
    { label: number | null; mixed: boolean; areas: number[] }
  >()
  let hasUngroupedArea = false
  for (const row of rows) {
    if (row.groupId === null) {
      hasUngroupedArea = true
      continue
    }
    const group = groups.get(row.groupId)
    if (group === undefined) {
      groups.set(row.groupId, {
        label: row.groupLabel,
        mixed: false,
        areas: [row.area],
      })
    } else {
      group.areas.push(row.area)
      if (group.label !== row.groupLabel) group.mixed = true
    }
  }

  const tabs: AreaTab[] = [...groups.entries()]
    .map(([id, group]) => ({
      kind: 'group' as const,
      id,
      // 같은 묶음 안에서 표기가 다르면 표기를 쓰지 않음
      label: group.mixed ? null : group.label,
      areas: group.areas.toSorted((a, b) => a - b),
    }))
    .toSorted((a, b) => a.areas[0] - b.areas[0])
  if (hasUngroupedArea || hasOutsideTrades) {
    tabs.push({
      kind: 'ungrouped',
      id: UNGROUPED_TAB,
      groupedAreas: groupedAreas(rows),
    })
  }
  return tabs
}

// 주소가 가리킨 탭
//   - 없거나 모르는 값이면 가장 최근 거래의 면적이 든 탭
//     - 첫 탭으로 두면 거래가 없는 평형이 먼저 열리는 단지가 있음
//   - 그 면적을 모르면 첫 탭
export function pickTab(
  tabs: readonly AreaTab[],
  requested: string | null,
  latestArea: number | null,
): AreaTab | null {
  if (tabs.length === 0) return null
  const asked = tabs.find((tab) => tab.id === requested)
  if (asked !== undefined) return asked
  if (latestArea === null) return tabs[0]
  return (
    tabs.find(
      (tab) => tab.kind === 'group' && tab.areas.includes(latestArea),
    ) ??
    tabs.find((tab) => tab.kind === 'ungrouped') ??
    tabs[0]
  )
}

export type DetailParams = {
  tab: string | null
  // 보이는 거래의 쪽 수
  //   - 1이면 처음 TRADE_PAGE_SIZE건
  pages: number
}

export function parseDetailParams(raw: {
  group?: unknown
  more?: unknown
}): DetailParams {
  const tab =
    typeof raw.group === 'string' && raw.group !== '' ? raw.group : null
  const text = typeof raw.more === 'string' ? raw.more : ''
  const pages = /^[1-9]\d{0,1}$/.test(text)
    ? Math.min(Number(text), MAX_TRADE_PAGES)
    : 1
  return { tab, pages }
}

export function detailHref(aptSeq: string, params: DetailParams): string {
  const query = new URLSearchParams()
  if (params.tab !== null) query.set('group', params.tab)
  if (params.pages > 1) query.set('more', String(params.pages))
  const text = query.toString()
  const path = `/complex/${encodeURIComponent(aptSeq)}`
  return text === '' ? path : `${path}?${text}`
}

const DAY_MS = 24 * 60 * 60 * 1000
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

function dayNumber(date: string): number | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (parts === null) return null
  const time = Date.UTC(
    Number(parts[1]),
    Number(parts[2]) - 1,
    Number(parts[3]),
  )
  return Number.isNaN(time) ? null : Math.floor(time / DAY_MS)
}

// 계약일이 신고 기한 안이라 같은 시기의 거래가 더 들어올 수 있는지
//   - 기한은 계약 체결일부터 센 날수
//     - 값은 config/journey.json의 거래신고 기한
//   - 기한 마지막 날에 낸 신고는 그날 수집 뒤에 들어오므로 그날까지 포함
//   - 기준 시각을 모르면 판단하지 않음
export function isReportPending(
  dealDate: string,
  asOfIso: string | null,
  deadlineDays: number,
): boolean {
  if (asOfIso === null) return false
  const asOfTime = Date.parse(asOfIso)
  const dealDay = dayNumber(dealDate)
  if (Number.isNaN(asOfTime) || dealDay === null) return false
  const asOfDay = Math.floor((asOfTime + KST_OFFSET_MS) / DAY_MS)
  return asOfDay <= dealDay + deadlineDays
}

// 이 날짜부터의 계약은 신고 기한 안
//   - isReportPending과 같은 경계
export function pendingSince(
  asOfIso: string | null,
  deadlineDays: number,
): string | null {
  if (asOfIso === null) return null
  const asOfTime = Date.parse(asOfIso)
  if (Number.isNaN(asOfTime)) return null
  const asOfDay = Math.floor((asOfTime + KST_OFFSET_MS) / DAY_MS)
  return new Date((asOfDay - deadlineDays) * DAY_MS).toISOString().slice(0, 10)
}

export type TradeMark = 'cancelled' | 'partly_cancelled' | 'direct'

// 거래 한 줄에 붙는 표시
//   - 분류는 clean.ts의 것을 그대로 씀
//   - 조건을 여기서 다시 쓰면 통계의 제외 건수와 어긋남
//   - 정정됨은 목록에 싣지 않는 행이라 표시가 없음
export function tradeMark(trade: TradeFlags): TradeMark | null {
  switch (classifyTrade(trade)) {
    case '해제':
      return 'cancelled'
    case '해제 불분명':
      return 'partly_cancelled'
    case '직거래':
      return 'direct'
    case '유효':
    case '정정됨':
      return null
  }
}

// 음수 층을 숫자 그대로 내보내지 않음
export function formatFloor(floor: number): string {
  return floor < 0 ? `지하 ${-floor}층` : `${floor}층`
}

export function formatDealDate(date: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  return parts ? `${parts[1]}.${parts[2]}.${parts[3]}` : date
}

export function formatArea(area: number): string {
  return `${Number(area.toFixed(2))}㎡`
}

export function tabName(tab: AreaTab): string {
  if (tab.kind === 'ungrouped') return '그 밖의 면적'
  if (tab.label !== null) return `전용 ${tab.label}㎡`
  const first = tab.areas[0]
  const last = tab.areas[tab.areas.length - 1]
  return first === last
    ? `전용 ${formatArea(first)}`
    : `전용 ${formatArea(first)} ~ ${formatArea(last)}`
}

// 사용승인일에서 연도만
export function approvalYear(date: string | null): number | null {
  const parts = /^(\d{4})-\d{2}-\d{2}$/.exec(date ?? '')
  return parts ? Number(parts[1]) : null
}
