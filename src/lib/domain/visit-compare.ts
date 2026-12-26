import { formatManwon } from './budget-input'
import { rangeCell, verdictCell } from './snapshot-contrast'
import {
  isVisitId,
  kstInputFromIso,
  VISIT_OPTIONS,
  type VisitAnswers,
  type VisitChoiceField,
  type VisitSnapshot,
} from './visit'

export const COMPARE_MIN = 2
export const COMPARE_MAX = 3
export const COMPARE_PARAM = 'v'

// 비교 화면의 주소가 고른 기록을 가짐
//   - 새로 고침과 뒤로 가기에도 선택이 남음
export function compareHref(visitIds: readonly string[]): string {
  const params = new URLSearchParams()
  for (const id of visitIds) params.append(COMPARE_PARAM, id)
  return `/my/compare?${params}`
}

export type CompareParams =
  | { kind: 'ok'; visitIds: string[] }
  // 고른 기록의 수가 범위 밖
  | { kind: 'count' }
  | { kind: 'bad' }

// 같은 키가 한번 오면 글자, 여러번 오면 배열로 들어옴
//   - 같은 기록을 두번 고른 것은 한번으로 읽음
export function parseCompareParams(
  raw: string | string[] | undefined,
): CompareParams {
  const values = raw === undefined ? [] : typeof raw === 'string' ? [raw] : raw
  if (!values.every(isVisitId)) return { kind: 'bad' }
  const visitIds = [...new Set(values.map((value) => value.toLowerCase()))]
  if (visitIds.length < COMPARE_MIN || visitIds.length > COMPARE_MAX) {
    return { kind: 'count' }
  }
  return { kind: 'ok', visitIds }
}

export type CompareCell =
  | { text: string; badge?: string; note?: string }
  | { missing: string }
  // unanswered는 답하지 않은 항목, not_applicable은 기록의 관점에 없는 항목
  | { empty: 'unanswered' | 'not_applicable' }

export type CompareRow = {
  label: string
  hint?: string
  cells: CompareCell[]
}

export type CompareColumn = {
  answers: VisitAnswers
  // 기록할 때의 값
  //   - 읽을 수 없는 모양이면 null
  snapshot: VisitSnapshot | null
  // 같은 함수로 다시 만든 지금의 값
  now: VisitSnapshot
  // 단지의 총 세대수
  //   - 명부를 다른 단지와 나눠 쓰거나 명부가 없으면 null
  households: number | null
}

type Residence = Extract<VisitAnswers, { viewpoint: 'residence' }>
type Asset = Extract<VisitAnswers, { viewpoint: 'asset' }>

const UNANSWERED: CompareCell = { empty: 'unanswered' }
const NOT_APPLICABLE: CompareCell = { empty: 'not_applicable' }

function labelOf(field: VisitChoiceField, id: string): string {
  const options: readonly { id: string; label: string }[] = VISIT_OPTIONS[field]
  // 선택지에 없는 값은 스키마가 먼저 거절해 여기까지 오지 않음
  return options.find((option) => option.id === id)?.label ?? id
}

function choice(field: VisitChoiceField, id: string | null): CompareCell {
  return id === null ? UNANSWERED : { text: labelOf(field, id) }
}

// 비율은 소수 한 자리
//   - 0보다 큰데 0으로 반올림되는 값을 0%로 적으면 없는 것으로 읽힘
function percent(part: number, whole: number): string {
  // 천분율을 먼저 정수로 반올림
  //   - 나눈 값에 toFixed를 쓰면 1.15%가 1.1%로 내려감
  const permille = Math.round((part * 1000) / whole)
  if (part > 0 && permille === 0) return '0.1% 미만'
  return `${permille / 10}%`
}

function visitedCell(answers: VisitAnswers): CompareCell {
  if (answers.visitedAt === null) return UNANSWERED
  const local = kstInputFromIso(answers.visitedAt)
  if (local === null) return UNANSWERED
  return { text: local.replaceAll('-', '.').replace('T', ' ') }
}

function lightCell(answers: Residence): CompareCell {
  const facing =
    answers.facing === null
      ? undefined
      : `${labelOf('facing', answers.facing)}향`
  if (answers.lightLevel === null) {
    return facing === undefined ? UNANSWERED : { text: facing }
  }
  return { text: labelOf('lightLevel', answers.lightLevel), note: facing }
}

function noiseCell(answers: Residence): CompareCell {
  const source = answers.noiseSource ?? undefined
  if (answers.noiseLevel === null) {
    return source === undefined ? UNANSWERED : { text: source }
  }
  return { text: labelOf('noiseLevel', answers.noiseLevel), note: source }
}

// 세대수를 모르면 비율을 내지 않고 들은 건수만 보임
function jeonseCell(answers: Asset, households: number | null): CompareCell {
  const badge =
    answers.jeonseAgentCount === null
      ? undefined
      : `중개사 ${answers.jeonseAgentCount}곳 확인`
  const count = answers.jeonseListingCount
  if (count === null) {
    return badge === undefined ? UNANSWERED : { text: badge }
  }
  if (households === null || households <= 0) {
    return {
      text: `${count}건`,
      badge,
      note: '세대수를 확인하지 못해 비율을 내지 않았습니다.',
    }
  }
  return {
    text: `${count}건 / ${households}세대 = ${percent(count, households)}`,
    badge,
  }
}

// 네고 폭의 분모는 기록할 때의 최고 실거래가
//   - 지금의 가격으로 나누면 기록을 고치지 않아도 비율이 달마다 바뀜
function negoCell(answers: Asset, snapshot: VisitSnapshot | null): CompareCell {
  const nego = answers.negoManwon
  if (nego === null) return UNANSWERED
  // 최저가가 빈 저장값은 가격 범위가 없던 것으로 읽음
  const top =
    snapshot === null || snapshot.price.min_manwon === null
      ? null
      : snapshot.price.max_manwon
  if (top === null || top <= 0) {
    return {
      text: formatManwon(nego),
      note:
        snapshot === null
          ? '저장 당시 값을 읽을 수 없어 비율을 내지 않았습니다.'
          : '기록할 때의 실거래가가 없어 비율을 내지 않았습니다.',
    }
  }
  return {
    text: `${formatManwon(nego)} / ${formatManwon(top)} = ${percent(nego, top)}`,
  }
}

function sameCell(answers: VisitAnswers): CompareCell {
  if (answers.viewpointSame === null) return UNANSWERED
  return {
    text: labelOf('viewpointSame', answers.viewpointSame ? 'yes' : 'no'),
  }
}

// 비교 화면의 표
//   - 한 관점의 항목은 그 관점의 기록이 하나라도 있을 때만 줄을 만듦
//   - 다음 행동은 마지막 줄
//   - 메모는 비교하지 않음
export function compareRows(
  columns: readonly CompareColumn[],
  // 예산을 읽지 못한 것을 예산이 없는 것으로 보이지 않게 함
  options: { budgetFailed: boolean },
): CompareRow[] {
  const each = (cell: (column: CompareColumn) => CompareCell): CompareCell[] =>
    columns.map(cell)
  const residence = (cell: (answers: Residence) => CompareCell) =>
    each(({ answers }) =>
      answers.viewpoint === 'residence' ? cell(answers) : NOT_APPLICABLE,
    )
  const asset = (
    cell: (answers: Asset, column: CompareColumn) => CompareCell,
  ) =>
    each((column) =>
      column.answers.viewpoint === 'asset'
        ? cell(column.answers, column)
        : NOT_APPLICABLE,
    )

  const rows: CompareRow[] = [
    { label: '방문 시각', cells: each(({ answers }) => visitedCell(answers)) },
    {
      label: '날씨',
      cells: each(({ answers }) => choice('weather', answers.weather)),
    },
    {
      label: '본 층',
      cells: each(({ answers }) =>
        answers.floor === null ? UNANSWERED : { text: `${answers.floor}층` },
      ),
    },
    {
      label: '지금의 실거래가 범위',
      cells: each(({ now }) => rangeCell(now.price)),
    },
    {
      label: '지금의 예산 판정',
      cells: each(({ now }) =>
        options.budgetFailed
          ? { missing: '지금의 예산을 불러오지 못했습니다.' }
          : verdictCell(now),
      ),
    },
  ]
  if (columns.some(({ answers }) => answers.viewpoint === 'residence')) {
    rows.push(
      { label: '채광', cells: residence(lightCell) },
      { label: '소음', cells: residence(noiseCell) },
      {
        label: '경사',
        cells: residence((answers) => choice('slope', answers.slope)),
      },
    )
  }
  if (columns.some(({ answers }) => answers.viewpoint === 'asset')) {
    rows.push(
      {
        label: '전세 매물 수',
        hint: '중개사에게 들은 건수를 단지의 세대수로 나눈 값입니다.',
        cells: asset((answers, column) =>
          jeonseCell(answers, column.households),
        ),
      },
      {
        label: '네고 폭',
        hint: '중개사에게 들은 금액을 기록할 때의 최고 실거래가로 나눈 값입니다.',
        cells: asset((answers, column) => negoCell(answers, column.snapshot)),
      },
      {
        label: '금리가 오르면 버티는가',
        cells: asset((answers) => choice('stressAnswer', answers.stressAnswer)),
      },
    )
  }
  rows.push(
    {
      label: '이 집을 보고도 관점이 같은가',
      cells: each(({ answers }) => sameCell(answers)),
    },
    {
      label: '다음 행동',
      cells: each(({ answers }) => choice('nextAction', answers.nextAction)),
    },
  )
  return rows
}
