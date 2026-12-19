import { z } from 'zod'

export type Lean = 'residence' | 'asset'

type ViewpointOption = {
  id: string
  label: string
  // 이 답이 기우는 관점. null은 어느 쪽으로도 세지 않는 답
  lean: Lean | null
}

// q4의 '아직 생각해 본 적 없다'는 null
//   - 팔 때를 생각해 보지 않았다는 답이 거주 관점이라는 뜻은 아님
//   - 거주로 두면 직접 고르기로 가는 조합이 54개 중 26개에서 30개로 늘어남
//   - 늘어나는 4개는 전부 q1이 '아니요'인 사람
export const VIEWPOINT_OPTIONS = {
  q1: [
    { id: 'yes', label: '네', lean: 'residence' },
    { id: 'no', label: '아니요', lean: 'asset' },
    { id: 'unsure', label: '아직 모르겠어요', lean: null },
  ],
  q2: [
    {
      id: 'within',
      label: '감당 가능한 범위 안에서만 쓰고 싶습니다',
      lean: 'residence',
    },
    {
      id: 'limit',
      label: '한도까지 쓰더라도 원하는 집을 사고 싶습니다',
      lean: 'asset',
    },
    { id: 'unsure', label: '아직 생각해 보지 않았습니다', lean: null },
  ],
  q3: [
    { id: 'fine', label: '괜찮다', lean: 'residence' },
    { id: 'not_fine', label: '괜찮지 않다', lean: 'asset' },
    { id: 'unsure', label: '잘 모르겠다', lean: null },
  ],
  q4: [
    { id: 'pictured', label: '떠오른다', lean: 'asset' },
    { id: 'not_yet', label: '아직 생각해 본 적 없다', lean: null },
  ],
} as const satisfies Record<string, readonly ViewpointOption[]>

export const LEAN_LABELS: Record<Lean, string> = {
  residence: '거주',
  asset: '자산',
}

export type ViewpointQuestionId = keyof typeof VIEWPOINT_OPTIONS

export function isViewpointQuestionId(id: string): id is ViewpointQuestionId {
  return Object.hasOwn(VIEWPOINT_OPTIONS, id)
}

// 네 답이 모두 있는 완성본의 모양
//   - 작성 중인 폼 값에는 쓰지 않음
//   - 한 문항만 답해도 나머지 셋이 오류가 됨
export const viewpointAnswersSchema = z.object({
  q1: z.enum(['yes', 'no', 'unsure']),
  q2: z.enum(['within', 'limit', 'unsure']),
  q3: z.enum(['fine', 'not_fine', 'unsure']),
  q4: z.enum(['pictured', 'not_yet']),
})

export type ViewpointAnswers = z.infer<typeof viewpointAnswersSchema>

export type ViewpointDiagnosis = {
  direction: Lean | 'undecided'
  // q2, q3, q4 중 방향과 반대로 기운 답의 수
  //   - 방향이 undecided면 세지 않고 0
  //   - 점수나 백분율로 바꿔 쓰지 말 것. 0이 방향을 강하게 지지한다는 뜻은 아님
  opposingCount: number
  needsManualChoice: boolean
}

function leanOf(
  questionId: ViewpointQuestionId,
  answerId: string,
): Lean | null {
  const options: readonly ViewpointOption[] = VIEWPOINT_OPTIONS[questionId]
  return options.find((option) => option.id === answerId)?.lean ?? null
}

// 답이 빠졌거나 목록에 없는 값이 섞이면 null
//   - 모르는 값을 기울기 없는 답으로 세면 판정이 조용히 틀어짐
export function diagnoseViewpoint(input: unknown): ViewpointDiagnosis | null {
  const parsed = viewpointAnswersSchema.safeParse(input)
  if (!parsed.success) {
    return null
  }
  const answers = parsed.data
  const direction = leanOf('q1', answers.q1)
  if (direction === null) {
    return { direction: 'undecided', opposingCount: 0, needsManualChoice: true }
  }

  const opposingCount = (['q2', 'q3', 'q4'] as const).filter((questionId) => {
    const lean = leanOf(questionId, answers[questionId])
    return lean !== null && lean !== direction
  }).length

  return { direction, opposingCount, needsManualChoice: opposingCount >= 2 }
}

// 화면이 쓸 관점
//   - 사용자가 직접 고른 것이 진단보다 먼저
//   - 직접 골라야 하는데 아직 고르지 않았으면 null
//   - null을 한쪽 관점으로 채우지 말 것
//   - 관점을 사용자에게 되돌려주는 갈래
export function resolveDirection(
  diagnosis: ViewpointDiagnosis,
  chosen: Lean | null,
): Lean | null {
  if (chosen !== null) {
    return chosen
  }
  if (diagnosis.needsManualChoice || diagnosis.direction === 'undecided') {
    return null
  }
  return diagnosis.direction
}
