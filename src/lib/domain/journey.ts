// 여정에서 앱이 맡는 네 단계
//   - 이름과 순서의 출처는 config/journey.json
//   - 여기의 key 목록이 그 파일의 앱 구간과 같은지는 설정을 읽을 때 확인
export const STANCE_STEP_KEYS = [
  'viewpoint',
  'budget',
  'search',
  'visit',
] as const

export type StanceStepKey = (typeof STANCE_STEP_KEYS)[number]

// 앱이 이미 가진 상태
//   - 사용자가 단계를 직접 체크하는 값은 받지 않음
export type JourneyState = {
  viewpointDecided: boolean
  budgetSaved: boolean
  savedComplexCount: number
  visitCount: number
}

export type JourneyPosition = {
  done: Record<StanceStepKey, boolean>
  // 지금 할 차례인 단계
  //   - 네 단계를 모두 지났으면 null
  current: StanceStepKey | null
}

function assertCount(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name}은 0 이상의 정수여야 함: ${value}`)
  }
}

// 단계마다 지났는지를 따로 판단
//   - 앞 단계가 비어도 뒤 단계가 끝나 있을 수 있음
//   - 관점을 직접 골라야 하는 사람은 예산이 먼저 정해짐
// 지금 위치는 지나지 않은 단계 중 가장 앞
// 임장 기록이 있으면 탐색은 지난 것으로 봄
//   - 저장했던 단지를 지워도 가서 본 기록은 남음
export function locateJourney(state: JourneyState): JourneyPosition {
  assertCount('savedComplexCount', state.savedComplexCount)
  assertCount('visitCount', state.visitCount)

  const done: Record<StanceStepKey, boolean> = {
    viewpoint: state.viewpointDecided,
    budget: state.budgetSaved,
    search: state.savedComplexCount > 0 || state.visitCount > 0,
    visit: state.visitCount > 0,
  }
  const current = STANCE_STEP_KEYS.find((key) => !done[key]) ?? null
  return { done, current }
}
