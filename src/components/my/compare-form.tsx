'use client'

import { useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import {
  COMPARE_MAX,
  COMPARE_MIN,
  COMPARE_PARAM,
} from '@/lib/domain/visit-compare'

export const COMPARE_FORM_ID = 'compare-form'

function subscribe(onChange: () => void) {
  document.addEventListener('change', onChange)
  // 뒤로 가기로 돌아오면 브라우저가 체크를 되살림
  window.addEventListener('pageshow', onChange)
  return () => {
    document.removeEventListener('change', onChange)
    window.removeEventListener('pageshow', onChange)
  }
}

function checkedCount(): number {
  const form = document.getElementById(COMPARE_FORM_ID)
  return form instanceof HTMLFormElement
    ? new FormData(form).getAll(COMPARE_PARAM).length
    : 0
}

// 고른 기록을 비교 화면의 주소로 보내는 폼
//   - 체크박스는 목록의 줄마다 있고 form 속성으로 이 폼에 묶임
//     - 목록을 폼으로 감싸면 줄 안의 다른 버튼이 폼을 제출함
//   - 스크립트 없이 제출돼도 비교 화면이 고른 수를 다시 확인
export function CompareForm() {
  // 서버가 그린 화면에서는 고른 수를 모름
  //   - 스크립트가 꺼진 브라우저에서 누를 수 있는 버튼을 못 누르는 것으로 그리지 않음
  const count = useSyncExternalStore(subscribe, checkedCount, () => null)
  const ready = count === null || (count >= COMPARE_MIN && count <= COMPARE_MAX)
  return (
    <form
      id={COMPARE_FORM_ID}
      action="/my/compare"
      method="get"
      onSubmit={(event) => {
        if (!ready) event.preventDefault()
      }}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl bg-card p-5 md:px-7"
    >
      <p
        aria-live="polite"
        className="min-w-0 flex-1 text-sm break-keep text-sub-foreground"
      >
        {count === null || count === 0
          ? `임장 기록이 있는 단지를 ${COMPARE_MIN}곳에서 ${COMPARE_MAX}곳까지 골라 나란히 봅니다.`
          : count > COMPARE_MAX
            ? `${count}곳을 골랐습니다. ${COMPARE_MAX}곳까지 나란히 볼 수 있습니다.`
            : count < COMPARE_MIN
              ? `${count}곳을 골랐습니다. ${COMPARE_MIN}곳부터 나란히 볼 수 있습니다.`
              : `${count}곳을 골랐습니다.`}
      </p>
      <Button
        type="submit"
        aria-disabled={!ready}
        className={ready ? undefined : 'opacity-50'}
      >
        비교하기
      </Button>
    </form>
  )
}
