import { z } from 'zod'
import { parseManwon } from './budget-input'
import { TOTAL_STEPS } from './onboarding'
import {
  diagnoseViewpoint,
  resolveDirection,
  viewpointAnswersSchema,
  type Lean,
} from './viewpoint'

// 브라우저에 보존하는 온보딩 답
//   - 관점 답 4개, 직접 고른 관점, 마지막으로 본 단계 번호만 담음
//   - 금액과 생애 첫 주택 여부는 넣지 않음
//   - 소득과 대출 상환액은 어디에도 저장하지 않는 값
export const DRAFT_STORAGE_KEY = 'stance.onboarding.draft'

// 저장 형식을 바꾸면 이 수를 올릴 것
//   - 옛 형식으로 남은 값은 parseDraft가 버림
const DRAFT_VERSION = 2

const shape = viewpointAnswersSchema.shape

const draftSchema = z.strictObject({
  version: z.literal(DRAFT_VERSION),
  step: z.int().min(1).max(TOTAL_STEPS),
  viewpoint: z.strictObject({
    q1: shape.q1.nullable(),
    q2: shape.q2.nullable(),
    q3: shape.q3.nullable(),
    q4: shape.q4.nullable(),
  }),
  chosenDirection: z.enum(['residence', 'asset']).nullable(),
})

export type OnboardingDraft = Omit<z.infer<typeof draftSchema>, 'version'>

export function serializeDraft(draft: OnboardingDraft): string {
  return JSON.stringify({
    version: DRAFT_VERSION,
    step: draft.step,
    viewpoint: {
      q1: draft.viewpoint.q1,
      q2: draft.viewpoint.q2,
      q3: draft.viewpoint.q3,
      q4: draft.viewpoint.q4,
    },
    chosenDirection: draft.chosenDirection,
  })
}

// 저장소의 글자를 답으로 읽음
//   - 저장소는 사용자가 직접 고칠 수 있는 곳이라 꼴을 전부 확인
//   - 하나라도 어긋나면 일부만 살리지 않고 전체를 버림
//   - 답이 하나도 없으면 이어서 할 것이 없으므로 null
export function parseDraft(raw: string | null): OnboardingDraft | null {
  if (raw === null) {
    return null
  }
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return null
  }
  const parsed = draftSchema.safeParse(json)
  if (!parsed.success) {
    return null
  }
  const { step, viewpoint, chosenDirection } = parsed.data
  if (Object.values(viewpoint).every((answer) => answer === null)) {
    return null
  }
  return { step, viewpoint, chosenDirection }
}

// 보존한 답으로 지금 쓸 관점을 정함
//   - none: 보존한 답이 없거나 네 답이 다 차지 않음
//   - choose: 답은 다 있지만 사용자가 직접 골라야 하는 조합이고 아직 고르지 않음
//   - 정해지지 않은 경우를 한쪽 관점으로 채우지 말 것
export type SavedViewpoint =
  { kind: 'set'; direction: Lean } | { kind: 'choose' } | { kind: 'none' }

export function savedViewpoint(draft: OnboardingDraft | null): SavedViewpoint {
  const diagnosis = draft === null ? null : diagnoseViewpoint(draft.viewpoint)
  if (draft === null || diagnosis === null) return { kind: 'none' }
  const direction = resolveDirection(diagnosis, draft.chosenDirection)
  return direction === null ? { kind: 'choose' } : { kind: 'set', direction }
}

// 관점을 바꾼 초안
//   - 답 네 개와 단계는 그대로 두고 직접 고른 관점만 바꿈
//   - 진단 결과와 같은 쪽으로 돌아와도 고른 값으로 남김
export function withDirection(
  draft: OnboardingDraft,
  direction: Lean,
): OnboardingDraft {
  return { ...draft, chosenDirection: direction }
}

export type OnboardingProgress = {
  viewpoint: Record<'q1' | 'q2' | 'q3' | 'q4', string | null>
  budget: { cash: string; income: string; existingDebt: string }
}

// 지금 답할 차례인 단계
//   - 앞에서부터 처음으로 답이 비었거나 쓸 수 없는 단계
//   - 이 단계보다 뒤의 주소로는 들어갈 수 없음
//   - 앞 7개를 전부 답했으면 마지막 단계
//   - 마지막 단계의 답은 보지 않음. 그 뒤에 막을 단계가 없음
export function firstIncompleteStep(progress: OnboardingProgress): number {
  const { viewpoint, budget } = progress
  const answered = [
    viewpoint.q1 !== null,
    viewpoint.q2 !== null,
    viewpoint.q3 !== null,
    viewpoint.q4 !== null,
    parseManwon(budget.cash).ok,
    parseManwon(budget.income).ok,
    parseManwon(budget.existingDebt).ok,
  ]
  const index = answered.indexOf(false)
  return index === -1 ? TOTAL_STEPS : index + 1
}
