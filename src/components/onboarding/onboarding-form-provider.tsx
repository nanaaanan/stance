'use client'

import type { ReactNode } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import type { FirstHomeAnswer } from '@/lib/domain/budget-input'
import type { ViewpointAnswers } from '@/lib/domain/viewpoint'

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
  budget: {
    cash: string
    income: string
    existingDebt: string
    firstHome: FirstHomeAnswer | null
  }
}

const DEFAULT_VALUES: OnboardingFormValues = {
  viewpoint: { q1: null, q2: null, q3: null, q4: null },
  budget: { cash: '', income: '', existingDebt: '0', firstHome: null },
}

export function OnboardingFormProvider({ children }: { children: ReactNode }) {
  const form = useForm<OnboardingFormValues>({
    defaultValues: DEFAULT_VALUES,
    // 한 화면에 한 문항만 그리므로 나머지 문항의 입력은 화면에 없음
    //   - true면 화면에서 내려간 문항의 답이 지워짐
    shouldUnregister: false,
  })

  return <FormProvider {...form}>{children}</FormProvider>
}
