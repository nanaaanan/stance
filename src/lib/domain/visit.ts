import { z } from 'zod'
import { judgeAffordability, type Verdict } from './affordability'
import { MAX_MANWON, parseManwon } from './budget-input'
import { isAptSeq } from './complex-detail'
import type { CostPolicy } from './cost'
import { NEXT_ACTIONS, type ComplexKey } from './my-list'
import { ONBOARDING_STEPS } from './onboarding'
import {
  VIEWPOINT_OPTIONS,
  type Lean,
  type ViewpointAnswers,
} from './viewpoint'

// 임장 체크리스트의 선택지
//   - id는 visit_record의 CHECK 값 목록과 글자까지 같아야 함
//   - 한쪽을 고치면 마이그레이션도 함께 고칠 것
export const VISIT_OPTIONS = {
  weather: [
    { id: 'clear', label: '맑음' },
    { id: 'cloudy', label: '흐림' },
    { id: 'rain', label: '비' },
  ],
  lightLevel: [
    { id: 'bright', label: '밝다' },
    { id: 'normal', label: '보통' },
    { id: 'dark', label: '어둡다' },
  ],
  facing: [
    { id: 'n', label: '북' },
    { id: 'ne', label: '북동' },
    { id: 'e', label: '동' },
    { id: 'se', label: '남동' },
    { id: 's', label: '남' },
    { id: 'sw', label: '남서' },
    { id: 'w', label: '서' },
    { id: 'nw', label: '북서' },
  ],
  noiseLevel: [
    { id: 'quiet', label: '조용' },
    { id: 'normal', label: '보통' },
    { id: 'loud', label: '시끄럽다' },
  ],
  slope: [
    { id: 'flat', label: '평지' },
    { id: 'gentle', label: '완만' },
    { id: 'steep', label: '가파름' },
  ],
  stressAnswer: [
    { id: 'holds', label: '버틴다' },
    { id: 'tight', label: '빠듯하다' },
    { id: 'hard', label: '어렵다' },
  ],
  nextAction: [
    { id: 'revisit', label: '재방문' },
    { id: 'keep', label: '후보 유지' },
    { id: 'drop', label: '탈락' },
  ],
  viewpointSame: [
    { id: 'yes', label: '예' },
    { id: 'no', label: '아니오' },
  ],
} as const satisfies Record<string, readonly { id: string; label: string }[]>

export type VisitChoiceField = keyof typeof VISIT_OPTIONS

// 숫자와 글 칸의 범위
//   - visit_record의 칸 타입과 CHECK가 받는 범위와 같아야 함
//     - 더 좁히면 DB에 있는 기록을 읽지 못함
//   - 층은 smallint, 두 건수는 integer
export const VISIT_LIMITS = {
  floor: { min: -32768, max: 32767 },
  jeonseListingCount: { min: 0, max: 2147483647 },
  jeonseAgentCount: { min: 1, max: 2147483647 },
  noiseSource: 100,
  memo: 2000,
} as const

function ids<const T extends readonly { id: string }[]>(
  options: T,
): [T[number]['id'], ...T[number]['id'][]] {
  return options.map((option) => option.id) as [
    T[number]['id'],
    ...T[number]['id'][],
  ]
}

function intBetween(range: { min: number; max: number }) {
  return z.int().min(range.min).max(range.max)
}

// 두 관점이 함께 쓰는 답
const commonAnswers = {
  visitedAt: z.iso.datetime({ offset: true }).nullable(),
  weather: z.enum(ids(VISIT_OPTIONS.weather)).nullable(),
  floor: intBetween(VISIT_LIMITS.floor).nullable(),
  memo: z.string().min(1).max(VISIT_LIMITS.memo).nullable(),
  nextAction: z.enum(NEXT_ACTIONS).nullable(),
  viewpointSame: z.boolean().nullable(),
}

// 서버가 받는 체크리스트 답
//   - 관점마다 칸이 다르고 반대 관점의 칸이 섞이면 거절
//     - visit_record의 CHECK가 반대 관점의 값을 거절(23514)
//   - 답하지 않은 칸은 null
//   - 빈 글자는 받지 않음
export const visitAnswersSchema = z.discriminatedUnion('viewpoint', [
  z.strictObject({
    viewpoint: z.literal('residence'),
    ...commonAnswers,
    lightLevel: z.enum(ids(VISIT_OPTIONS.lightLevel)).nullable(),
    facing: z.enum(ids(VISIT_OPTIONS.facing)).nullable(),
    noiseLevel: z.enum(ids(VISIT_OPTIONS.noiseLevel)).nullable(),
    noiseSource: z.string().min(1).max(VISIT_LIMITS.noiseSource).nullable(),
    slope: z.enum(ids(VISIT_OPTIONS.slope)).nullable(),
  }),
  z.strictObject({
    viewpoint: z.literal('asset'),
    ...commonAnswers,
    jeonseListingCount: intBetween(VISIT_LIMITS.jeonseListingCount).nullable(),
    jeonseAgentCount: intBetween(VISIT_LIMITS.jeonseAgentCount).nullable(),
    negoManwon: z.int().min(0).max(MAX_MANWON).nullable(),
    stressAnswer: z.enum(ids(VISIT_OPTIONS.stressAnswer)).nullable(),
  }),
])

export type VisitAnswers = z.infer<typeof visitAnswersSchema>

// 기록 만들기 요청의 본문
//   - 표시그룹이 실제로 있는지와 관점이 서버의 값과 같은지는 받는 쪽이 따로 확인
export const visitCreateSchema = z.strictObject({
  aptSeq: z.string().refine(isAptSeq),
  groupId: z.string().min(1).max(64).nullable(),
  answers: visitAnswersSchema,
})

// 답 고쳐쓰기 요청의 본문
//   - updatedAt은 기록을 읽을 때 서버가 준 글자 그대로
//     - 선택값으로 바꾸지 말 것
//     - 없는 요청을 받으면 다른 곳의 저장을 말없이 덮는 길이 남음
export const visitUpdateSchema = z.strictObject({
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
  answers: visitAnswersSchema,
})

export function isVisitId(value: string): boolean {
  return z.uuid().safeParse(value).success
}

type AnswerColumns = {
  visited_at: string | null
  weather: string | null
  floor: number | null
  memo: string | null
  next_action: string | null
  viewpoint_same: boolean | null
  light_level?: string | null
  facing?: string | null
  noise_level?: string | null
  noise_source?: string | null
  slope?: string | null
  jeonse_listing_count?: number | null
  jeonse_agent_count?: number | null
  nego_manwon?: number | null
  stress_answer?: string | null
}

// 답을 DB 칸 이름으로 옮김
//   - viewpoint는 넣지 않음
//     - 고쳐쓰기에서 기록의 관점이 바뀌지 않게 함
//   - 반대 관점의 칸은 넣지 않음
export function answerColumns(answers: VisitAnswers): AnswerColumns {
  const common = {
    visited_at: answers.visitedAt,
    weather: answers.weather,
    floor: answers.floor,
    memo: answers.memo,
    next_action: answers.nextAction,
    viewpoint_same: answers.viewpointSame,
  }
  return answers.viewpoint === 'residence'
    ? {
        ...common,
        light_level: answers.lightLevel,
        facing: answers.facing,
        noise_level: answers.noiseLevel,
        noise_source: answers.noiseSource,
        slope: answers.slope,
      }
    : {
        ...common,
        jeonse_listing_count: answers.jeonseListingCount,
        jeonse_agent_count: answers.jeonseAgentCount,
        nego_manwon: answers.negoManwon,
        stress_answer: answers.stressAnswer,
      }
}

type AnswerRow = Required<AnswerColumns> & { viewpoint: string }

// DB에서 읽은 행을 답으로 옮김
//   - 모르는 값이 섞인 행은 null
//     - 답하지 않은 것으로 읽으면 다음 저장이 그 값을 지움
export function answersFromRow(row: AnswerRow): VisitAnswers | null {
  const common = {
    visitedAt: row.visited_at,
    weather: row.weather,
    floor: row.floor,
    memo: row.memo,
    nextAction: row.next_action,
    viewpointSame: row.viewpoint_same,
  }
  const parsed = visitAnswersSchema.safeParse(
    row.viewpoint === 'residence'
      ? {
          viewpoint: row.viewpoint,
          ...common,
          lightLevel: row.light_level,
          facing: row.facing,
          noiseLevel: row.noise_level,
          noiseSource: row.noise_source,
          slope: row.slope,
        }
      : {
          viewpoint: row.viewpoint,
          ...common,
          jeonseListingCount: row.jeonse_listing_count,
          jeonseAgentCount: row.jeonse_agent_count,
          negoManwon: row.nego_manwon,
          stressAnswer: row.stress_answer,
        },
  )
  return parsed.success ? parsed.data : null
}

// 고쳐쓰기가 한 행도 바꾸지 못한 까닭
//   - stored는 그 뒤에 다시 읽은 기록의 답이고 기록이 없으면 null
//   - 기록의 관점이 보낸 답의 관점과 다르면 없는 기록으로 답함
//   - 저장된 답이 보낸 답과 같으면 덮을 것이 없어 겹침으로 보지 않음
//     - 저장은 됐는데 응답을 받지 못한 탭이 다시 누른 경우
//   - 방문 시각은 글자로 견주지 말 것
//     - 보낸 값은 +09:00이고 읽은 값은 +00:00
//     - 밀리초 아래는 견주지 않음
//     - 화면은 분 단위로만 보냄
export function missedUpdateReason(
  stored: VisitAnswers | null,
  sent: VisitAnswers,
): 'not_found' | 'same' | 'conflict' {
  if (stored === null || stored.viewpoint !== sent.viewpoint) {
    return 'not_found'
  }
  const instant = (iso: string | null) =>
    iso === null ? null : Date.parse(iso)
  const before: Record<string, unknown> = {
    ...answerColumns(stored),
    visited_at: instant(stored.visitedAt),
  }
  const after: Record<string, unknown> = {
    ...answerColumns(sent),
    visited_at: instant(sent.visitedAt),
  }
  return Object.keys(after).every((name) => before[name] === after[name])
    ? 'same'
    : 'conflict'
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const LOCAL_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

// 방문 시각은 한국 시각으로 받고 한국 시각으로 보임
//   - 브라우저의 시간대를 쓰지 않음
//     - 서버가 그린 입력값과 브라우저가 그린 입력값이 달라짐
//   - 입력칸(datetime-local)의 값은 시간대가 없는 분 단위 글자
export function isoFromKstInput(value: string): string | null {
  if (!LOCAL_MINUTE.test(value)) return null
  const iso = `${value}:00+09:00`
  return z.iso.datetime({ offset: true }).safeParse(iso).success ? iso : null
}

export function kstInputFromIso(iso: string): string | null {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return null
  return new Date(time + KST_OFFSET_MS).toISOString().slice(0, 16)
}

// 폼이 들고 있는 값
//   - 입력칸의 글자 그대로
//   - 빈 글자는 답하지 않은 것
//   - 두 관점의 칸을 모두 가짐
//     - 화면에서 관점을 바꿔도 적던 값이 남음
export type VisitFormValues = {
  visitedAt: string
  weather: string
  floor: string
  lightLevel: string
  facing: string
  noiseLevel: string
  noiseSource: string
  slope: string
  jeonseListingCount: string
  jeonseAgentCount: string
  negoManwon: string
  stressAnswer: string
  memo: string
  nextAction: string
  viewpointSame: string
}

export const EMPTY_VISIT_FORM: VisitFormValues = {
  visitedAt: '',
  weather: '',
  floor: '',
  lightLevel: '',
  facing: '',
  noiseLevel: '',
  noiseSource: '',
  slope: '',
  jeonseListingCount: '',
  jeonseAgentCount: '',
  negoManwon: '',
  stressAnswer: '',
  memo: '',
  nextAction: '',
  viewpointSame: '',
}

function text(value: string | number | null): string {
  return value === null ? '' : String(value)
}

export function formFromAnswers(answers: VisitAnswers): VisitFormValues {
  const common: VisitFormValues = {
    ...EMPTY_VISIT_FORM,
    visitedAt:
      answers.visitedAt === null
        ? ''
        : (kstInputFromIso(answers.visitedAt) ?? ''),
    weather: text(answers.weather),
    floor: text(answers.floor),
    memo: text(answers.memo),
    nextAction: text(answers.nextAction),
    viewpointSame:
      answers.viewpointSame === null
        ? ''
        : answers.viewpointSame
          ? 'yes'
          : 'no',
  }
  return answers.viewpoint === 'residence'
    ? {
        ...common,
        lightLevel: text(answers.lightLevel),
        facing: text(answers.facing),
        noiseLevel: text(answers.noiseLevel),
        noiseSource: text(answers.noiseSource),
        slope: text(answers.slope),
      }
    : {
        ...common,
        jeonseListingCount: text(answers.jeonseListingCount),
        jeonseAgentCount: text(answers.jeonseAgentCount),
        negoManwon: text(answers.negoManwon),
        stressAnswer: text(answers.stressAnswer),
      }
}

export type VisitFormErrors = Partial<Record<keyof VisitFormValues, string>>

export type VisitFormResult =
  { ok: true; answers: VisitAnswers } | { ok: false; errors: VisitFormErrors }

const INTEGER = /^-?\d+$/

// 정수 입력칸의 글자를 수로 바꿈
//   - 빈 글자는 null
//   - Number()는 '3.0', '1e2', ' 5'를 수로 읽으므로 먼저 꼴을 확인
function parseInteger(
  raw: string,
  range: { min: number; max: number },
): { ok: true; value: number | null } | { ok: false } {
  const value = raw.trim()
  if (value === '') return { ok: true, value: null }
  if (!INTEGER.test(value)) return { ok: false }
  const number = Number(value)
  return number >= range.min && number <= range.max
    ? { ok: true, value: number }
    : { ok: false }
}

// 글자 수는 DB의 char_length, zod의 길이 검사와 같은 기준으로 셈
//   - length는 이모지 한 글자를 둘로 세어 서버가 받는 글을 폼이 거절함
function charLength(value: string): number {
  return [...value].length
}

// 글 입력칸의 값
//   - 앞뒤 공백을 떼고 남은 것이 없으면 답하지 않은 것
function parseText(raw: string): string | null {
  const value = raw.trim()
  return value === '' ? null : value
}

// 폼의 글자를 서버로 보낼 답으로 바꿈
//   - 보이는 관점의 칸만 담음
//   - 잘못 적은 칸이 하나라도 있으면 보내지 않고 칸마다 이유를 돌려줌
export function answersFromForm(
  viewpoint: Lean,
  values: VisitFormValues,
): VisitFormResult {
  const errors: VisitFormErrors = {}

  let visitedAt: string | null = null
  if (values.visitedAt !== '') {
    visitedAt = isoFromKstInput(values.visitedAt)
    if (visitedAt === null) {
      errors.visitedAt = '날짜와 시각을 다시 골라 주세요.'
    }
  }

  const floor = parseInteger(values.floor, VISIT_LIMITS.floor)
  if (!floor.ok) {
    errors.floor = '층은 숫자만 적어 주세요. 지하는 -1처럼 적습니다.'
  }

  const memo = parseText(values.memo)
  if (memo !== null && charLength(memo) > VISIT_LIMITS.memo) {
    errors.memo = `메모는 ${VISIT_LIMITS.memo}자까지 적을 수 있습니다.`
  }

  const common = {
    visitedAt,
    weather: values.weather || null,
    floor: floor.ok ? floor.value : null,
    memo,
    nextAction: values.nextAction || null,
    viewpointSame:
      values.viewpointSame === '' ? null : values.viewpointSame === 'yes',
  }

  let candidate: unknown
  if (viewpoint === 'residence') {
    const noiseSource = parseText(values.noiseSource)
    if (
      noiseSource !== null &&
      charLength(noiseSource) > VISIT_LIMITS.noiseSource
    ) {
      errors.noiseSource = `소음원은 ${VISIT_LIMITS.noiseSource}자까지 적을 수 있습니다.`
    }
    candidate = {
      viewpoint,
      ...common,
      lightLevel: values.lightLevel || null,
      facing: values.facing || null,
      noiseLevel: values.noiseLevel || null,
      noiseSource,
      slope: values.slope || null,
    }
  } else {
    const listing = parseInteger(
      values.jeonseListingCount,
      VISIT_LIMITS.jeonseListingCount,
    )
    if (!listing.ok) {
      errors.jeonseListingCount = '0 이상의 숫자만 적어 주세요.'
    }
    const agents = parseInteger(
      values.jeonseAgentCount,
      VISIT_LIMITS.jeonseAgentCount,
    )
    if (!agents.ok) {
      errors.jeonseAgentCount = '1 이상의 숫자만 적어 주세요.'
    }
    const nego = parseManwon(values.negoManwon)
    if (!nego.ok && nego.reason !== 'empty') {
      errors.negoManwon =
        nego.reason === 'too_large'
          ? '금액이 너무 큽니다. 원 단위로 적지 않았는지 확인해 주세요.'
          : '소수점이나 글자 없이 만원 단위 숫자만 적어 주세요. 5000만원은 5000입니다.'
    }
    candidate = {
      viewpoint,
      ...common,
      jeonseListingCount: listing.ok ? listing.value : null,
      jeonseAgentCount: agents.ok ? agents.value : null,
      negoManwon: nego.ok ? nego.value : null,
      stressAnswer: values.stressAnswer || null,
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors }
  const parsed = visitAnswersSchema.safeParse(candidate)
  if (parsed.success) return { ok: true, answers: parsed.data }
  // 선택지에 없는 값처럼 위에서 거르지 않은 칸
  for (const issue of parsed.error.issues) {
    const field = issue.path[0]
    if (typeof field === 'string' && field in EMPTY_VISIT_FORM) {
      errors[field as keyof VisitFormValues] = '다시 골라 주세요.'
    }
  }
  return { ok: false, errors }
}

const verdictSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('comfortable') }),
  z.strictObject({ kind: z.literal('partial') }),
  z.strictObject({
    kind: z.literal('over'),
    gapManwon: z.int(),
    gapIsLowerBound: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('undecided') }),
  z.strictObject({ kind: z.literal('no_trade') }),
]) satisfies z.ZodType<Verdict>

// 기록을 처음 만들 때 남기는 값 (visit_record.snapshot_data)
//   - 키 이름을 바꾸면 이미 저장된 기록을 읽지 못함
//     - 모양을 바꿀 때는 version을 올리고 옛 모양도 읽을 것
//   - valid_count는 0과 null을 구분
//     - 0은 창 안에 유효 거래가 없는 것
//     - null은 통계 행이 없는 것
export const snapshotSchema = z.strictObject({
  version: z.literal(1),
  captured_at: z.iso.datetime({ offset: true }),
  viewpoint: z.enum(['residence', 'asset']),
  price: z.strictObject({
    min_manwon: z.int().nullable(),
    max_manwon: z.int().nullable(),
    valid_count: z.int().nullable(),
    window_end_ym: z.string().nullable(),
  }),
  verdict: verdictSchema.nullable(),
  budget: z
    .strictObject({ max_price_manwon: z.int(), as_of: z.string() })
    .nullable(),
})

export type VisitSnapshot = z.infer<typeof snapshotSchema>

export type SnapshotGroup = {
  validCount: number | null
  minPriceManwon: number | null
  maxPriceManwon: number | null
  minAreaM2: number | null
  maxAreaM2: number | null
  statsWindowEndYm: string | null
}

// group이 null이면 표시그룹 없이 저장한 곳이거나 통계 줄을 찾지 못한 곳
//   - 가격과 판정을 비워 둠
//   - 빈 값으로 judgeAffordability를 부르면 거래 없음이라는 판정이 나옴
// 판정은 검색 목록과 같은 함수로 계산
export function buildSnapshot(input: {
  now: Date
  viewpoint: Lean
  group: SnapshotGroup | null
  budget: { maxPriceManwon: number; asOf: string } | null
  policy: CostPolicy
}): VisitSnapshot {
  const { group, budget } = input
  return {
    version: 1,
    captured_at: input.now.toISOString(),
    viewpoint: input.viewpoint,
    price: {
      min_manwon: group?.minPriceManwon ?? null,
      max_manwon: group?.maxPriceManwon ?? null,
      valid_count: group?.validCount ?? null,
      window_end_ym: group?.statsWindowEndYm ?? null,
    },
    verdict:
      group === null || budget === null
        ? null
        : judgeAffordability(
            {
              budgetManwon: budget.maxPriceManwon,
              validCount: group.validCount,
              minPriceManwon: group.minPriceManwon,
              maxPriceManwon: group.maxPriceManwon,
              minAreaM2: group.minAreaM2,
              maxAreaM2: group.maxAreaM2,
            },
            input.policy,
          ),
    budget:
      budget === null
        ? null
        : { max_price_manwon: budget.maxPriceManwon, as_of: budget.asOf },
  }
}

// 아직 기록이 없는 곳의 체크리스트 주소에서 id 자리에 오는 값
export const NEW_VISIT_ID = 'new'

export function visitHref(visitId: string): string {
  return `/my/visit/${visitId}`
}

// 방금 만든 기록의 주소
//   - 주소를 옮기면 폼이 새로 그려져 저장했다는 안내가 사라짐
//   - 옮겨 간 화면이 이 표시를 보고 안내를 다시 띄움
export const CREATED_PARAM = 'created'

export function createdVisitHref(visitId: string): string {
  return `${visitHref(visitId)}?${CREATED_PARAM}=1`
}

export function newVisitHref(key: ComplexKey): string {
  const params = new URLSearchParams({ apt: key.aptSeq })
  if (key.groupId !== null) params.set('group', key.groupId)
  return `/my/visit/${NEW_VISIT_ID}?${params}`
}

// 주소의 값이 쓸 수 없는 꼴이면 null
//   - 같은 키가 두번 오면 배열로 들어옴
export function parseNewVisitParams(raw: {
  apt?: string | string[]
  group?: string | string[]
}): ComplexKey | null {
  if (typeof raw.apt !== 'string' || !isAptSeq(raw.apt)) return null
  if (raw.group === undefined) return { aptSeq: raw.apt, groupId: null }
  if (typeof raw.group !== 'string') return null
  if (raw.group.length < 1 || raw.group.length > 64) return null
  return { aptSeq: raw.apt, groupId: raw.group }
}

export type OnboardingQuote = { question: string; answer: string }

// 온보딩에서 고른 답을 질문과 함께 그대로 인용
//   - 답과 기록이 맞는지는 계산하지 않음
//   - 답이 없으면 null
export function quoteOnboarding(
  questionId: 'q2' | 'q3' | 'q4',
  answers: ViewpointAnswers | null,
): OnboardingQuote | null {
  if (answers === null) return null
  const question = ONBOARDING_STEPS.find((step) => step.id === questionId)
  const options: readonly { id: string; label: string }[] =
    VIEWPOINT_OPTIONS[questionId]
  const answer = options.find((option) => option.id === answers[questionId])
  if (question === undefined || answer === undefined) return null
  return { question: question.question, answer: answer.label }
}
