'use client'

import type { ReactNode } from 'react'
import { useBudgetOutcome } from './onboarding-form-provider'

// 서버가 읽은 예산이 이 화면의 금액과 같을 때만 미리 보기를 보임
//   - 화면의 금액은 이 탭이 계산한 값
//   - 서버가 읽는 값은 사용자마다 한 행이라 다른 탭이 덮어쓸 수 있음
export function PreviewGate({
  budgetManwon,
  children,
}: {
  budgetManwon: number
  children: ReactNode
}) {
  const { outcome } = useBudgetOutcome()
  return outcome?.result.maxPriceManwon === budgetManwon ? children : null
}
