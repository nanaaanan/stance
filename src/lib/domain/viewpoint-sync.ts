import { z } from 'zod'
import { TOTAL_STEPS } from './onboarding'
import type { OnboardingDraft } from './onboarding-draft'
import {
  diagnoseViewpoint,
  resolveDirection,
  viewpointAnswersSchema,
  type Lean,
} from './viewpoint'

// 서버에 두는 관점
//   - 네 답이 다 찬 것만 올림
//   - 관점 결과는 싣지 않고 읽는 쪽이 네 답과 chosenDirection으로 다시 구함
export const storedViewpointSchema = z.strictObject({
  ...viewpointAnswersSchema.shape,
  chosenDirection: z.enum(['residence', 'asset']).nullable(),
})

export type StoredViewpoint = z.infer<typeof storedViewpointSchema>

// 서버에 둔 답과 직접 고른 쪽으로 화면이 쓸 관점을 구함
//   - 직접 골라야 하는데 아직 고르지 않았으면 null
export function directionOfStored(stored: StoredViewpoint): Lean | null {
  const { chosenDirection, ...answers } = stored
  const diagnosis = diagnoseViewpoint(answers)
  return diagnosis === null
    ? null
    : resolveDirection(diagnosis, chosenDirection)
}

export function storedFromDraft(
  draft: OnboardingDraft | null,
): StoredViewpoint | null {
  if (draft === null) return null
  const parsed = storedViewpointSchema.safeParse({
    ...draft.viewpoint,
    chosenDirection: draft.chosenDirection,
  })
  return parsed.success ? parsed.data : null
}

export function sameViewpoint(a: StoredViewpoint, b: StoredViewpoint): boolean {
  return (
    a.q1 === b.q1 &&
    a.q2 === b.q2 &&
    a.q3 === b.q3 &&
    a.q4 === b.q4 &&
    a.chosenDirection === b.chosenDirection
  )
}

export type SyncAction =
  | { kind: 'none' }
  | { kind: 'upload'; viewpoint: StoredViewpoint }
  | { kind: 'adopt'; draft: OnboardingDraft }

// 브라우저와 서버의 관점을 맞추는 방법
//   - 서버에 값이 있으면 서버를 따름
//     - 임장 기록이 서버의 관점으로 만들어짐
//     - 브라우저를 따르면 화면의 관점과 기록의 관점이 달라질 수 있음
//   - 서버에 없고 브라우저에 다 찬 답이 있으면 올림
//   - 서버 값을 받을 때 보던 단계는 그대로 둠
export function reconcileViewpoint(
  draft: OnboardingDraft | null,
  server: StoredViewpoint | null,
): SyncAction {
  const local = storedFromDraft(draft)
  if (server === null) {
    return local === null
      ? { kind: 'none' }
      : { kind: 'upload', viewpoint: local }
  }
  if (local !== null && sameViewpoint(local, server)) return { kind: 'none' }
  const { chosenDirection, ...viewpoint } = server
  return {
    kind: 'adopt',
    draft: { step: draft?.step ?? TOTAL_STEPS, viewpoint, chosenDirection },
  }
}
