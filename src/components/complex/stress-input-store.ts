'use client'

import { useSyncExternalStore } from 'react'

// 상환 부담 계산에 넣은 연소득과 기존 대출 상환액
//   - 이 탭의 메모리에만 둠
//     - 저장소와 서버에 쓰지 말 것
//     - 소득과 상환액은 어디에도 저장하지 않는 값
//   - 단지를 옮겨 다녀도 같은 탭이면 다시 묻지 않게 모듈 변수로 둠
export type StressInputs = { income: string; existingDebt: string }

const EMPTY: StressInputs = { income: '', existingDebt: '' }

let current: StressInputs = EMPTY
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useStressInputs(): [
  StressInputs,
  (next: Partial<StressInputs>) => void,
] {
  const value = useSyncExternalStore(
    subscribe,
    () => current,
    () => EMPTY,
  )
  return [
    value,
    (next) => {
      current = { ...current, ...next }
      for (const listener of listeners) listener()
    },
  ]
}
