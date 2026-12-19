'use client'

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import type { FirstHomeAnswer } from '@/lib/domain/budget-input'
import type { BudgetRequest, BudgetResponse } from '@/lib/domain/budget-request'
import {
  firstIncompleteStep,
  type OnboardingDraft,
} from '@/lib/domain/onboarding-draft'
import type { Lean, ViewpointAnswers } from '@/lib/domain/viewpoint'
import { clearDraft, readDraft } from './draft-storage'

// 작성 중인 값
//   - 아직 고르지 않은 문항은 null
//   - '모르겠다'로 채워 두지 말 것
//   - '모르겠다'도 사용자가 고르는 답
// 관점 답은 viewpoint 아래에만 둠
//   - 브라우저에 보존해도 되는 것은 관점 답뿐
//   - 소득과 대출 값을 같은 층에 두면 보존할 때 함께 저장될 수 있음
// 금액은 입력칸의 글자 그대로 둠
//   - 수로 바꾸는 곳은 parseManwon 하나
export type OnboardingFormValues = {
  viewpoint: { [K in keyof ViewpointAnswers]: ViewpointAnswers[K] | null }
  // 결과 화면에서 사용자가 직접 고른 관점
  chosenDirection: Lean | null
  budget: {
    cash: string
    income: string
    existingDebt: string
    firstHome: FirstHomeAnswer | null
  }
}

const DEFAULT_VALUES: OnboardingFormValues = {
  viewpoint: { q1: null, q2: null, q3: null, q4: null },
  chosenDirection: null,
  budget: { cash: '', income: '', existingDebt: '0', firstHome: null },
}

// 보존한 답의 처리 상태
//   - checking: 저장소를 아직 읽지 않음. 서버가 그린 화면과 같은 상태
//   - pending: 보존한 답이 있고 사용자가 아직 고르지 않음
//   - ready: 이어서 하기나 처음부터를 골랐거나 보존한 답이 없음
// pending에서 묻지 않고 폼에 채워 넣지 말 것
//   - 다른 사람이 쓰던 브라우저일 수 있음
export type DraftState =
  | { status: 'checking' }
  | { status: 'pending'; draft: OnboardingDraft }
  | { status: 'ready'; resumedFromStep: number | null }

type DraftContextValue = {
  state: DraftState
  // 보존한 답을 폼에 채우고 답할 차례인 단계 번호를 돌려줌
  resume: () => number
  startOver: () => void
}

const DraftContext = createContext<DraftContextValue | null>(null)

export function useOnboardingDraft(): DraftContextValue {
  const value = useContext(DraftContext)
  if (value === null) {
    throw new Error('OnboardingFormProvider 밖에서는 쓸 수 없음')
  }
  return value
}

// 계산을 마친 예산
//   - 어떤 입력으로 계산했는지를 함께 둠
//   - 결과 화면은 지금의 입력과 같을 때만 이 값을 보임
// 브라우저 저장소에 넣지 말 것
//   - 입력에 소득과 대출 상환액이 들어 있음
export type BudgetOutcome = { request: BudgetRequest; result: BudgetResponse }

type BudgetOutcomeContextValue = {
  outcome: BudgetOutcome | null
  setOutcome: (outcome: BudgetOutcome) => void
}

const BudgetOutcomeContext = createContext<BudgetOutcomeContextValue | null>(
  null,
)

export function useBudgetOutcome(): BudgetOutcomeContextValue {
  const value = useContext(BudgetOutcomeContext)
  if (value === null) {
    throw new Error('OnboardingFormProvider 밖에서는 쓸 수 없음')
  }
  return value
}

const subscribeToNothing = () => () => {}

function createInitialDraftReader() {
  let cached: OnboardingDraft | null | undefined
  return () => {
    if (cached === undefined) {
      cached = readDraft()
    }
    return cached
  }
}

export function OnboardingFormProvider({ children }: { children: ReactNode }) {
  const form = useForm<OnboardingFormValues>({
    defaultValues: DEFAULT_VALUES,
    // 한 화면에 한 문항만 그리므로 나머지 문항의 입력은 화면에 없음
    //   - true면 화면에서 내려간 문항의 답이 지워짐
    shouldUnregister: false,
  })
  const { setValue, getValues } = form
  // 저장소는 브라우저에만 있어 서버에서는 읽지 않은 상태(undefined)로 그림
  //   - 처음부터 읽은 값으로 그리면 서버가 그린 화면과 달라져 hydration 오류
  //   - 들어왔을 때의 값을 한번만 읽음. 이후 이 화면이 쓰는 값은 다시 묻지 않음
  const [readInitialDraft] = useState(createInitialDraftReader)
  const initialDraft = useSyncExternalStore(
    subscribeToNothing,
    readInitialDraft,
    () => undefined,
  )
  const [decision, setDecision] = useState<{
    resumedFromStep: number | null
  } | null>(null)

  const state = useMemo<DraftState>(() => {
    if (initialDraft === undefined) {
      return { status: 'checking' }
    }
    if (decision === null && initialDraft !== null) {
      return { status: 'pending', draft: initialDraft }
    }
    return {
      status: 'ready',
      resumedFromStep: decision?.resumedFromStep ?? null,
    }
  }, [initialDraft, decision])

  const resume = useCallback(() => {
    if (state.status === 'pending') {
      setValue('viewpoint', state.draft.viewpoint)
      setValue('chosenDirection', state.draft.chosenDirection)
      setDecision({ resumedFromStep: state.draft.step })
    }
    return firstIncompleteStep(getValues())
  }, [state, setValue, getValues])

  const startOver = useCallback(() => {
    clearDraft()
    setDecision({ resumedFromStep: null })
  }, [])

  const [outcome, setOutcome] = useState<BudgetOutcome | null>(null)
  const outcomeValue = useMemo(() => ({ outcome, setOutcome }), [outcome])

  const draftValue = useMemo(
    () => ({ state, resume, startOver }),
    [state, resume, startOver],
  )

  return (
    <DraftContext.Provider value={draftValue}>
      <BudgetOutcomeContext.Provider value={outcomeValue}>
        <FormProvider {...form}>{children}</FormProvider>
      </BudgetOutcomeContext.Provider>
    </DraftContext.Provider>
  )
}
