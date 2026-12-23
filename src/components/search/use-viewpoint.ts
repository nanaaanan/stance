'use client'

import { useMemo, useSyncExternalStore } from 'react'
import {
  DRAFT_STORAGE_KEY,
  parseDraft,
  savedViewpoint,
  type OnboardingDraft,
  type SavedViewpoint,
} from '@/lib/domain/onboarding-draft'

// 같은 탭에서 쓴 값은 storage 이벤트가 오지 않아 따로 알림
export const DRAFT_CHANGE_EVENT = 'stance:draft-change'

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(DRAFT_CHANGE_EVENT, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(DRAFT_CHANGE_EVENT, onChange)
  }
}

// 파싱한 객체가 아닌 저장된 글자를 돌려줄 것
//   - 호출마다 새 객체를 돌려주면 값이 바뀐 것으로 보여 렌더링이 끝나지 않음
export function readDraftRaw(): string | null {
  try {
    return window.localStorage.getItem(DRAFT_STORAGE_KEY)
  } catch {
    return null
  }
}

// 서버와 첫 렌더링에서는 저장소를 읽을 수 없음
//   - 없음으로 그리면 관점이 있는 사람에게 진단 안내가 잠깐 보였다 바뀜
const NOT_READ = undefined

export type ViewpointState =
  | { read: false }
  | { read: true; draft: OnboardingDraft | null; viewpoint: SavedViewpoint }

// 브라우저에 저장된 관점
//   - 같은 탭과 다른 탭에서 바뀌면 다시 그림
export function useViewpoint(): ViewpointState {
  const raw = useSyncExternalStore(subscribe, readDraftRaw, () => NOT_READ)
  return useMemo(() => {
    if (raw === NOT_READ) return { read: false }
    const draft = raw ? parseDraft(raw) : null
    return { read: true, draft, viewpoint: savedViewpoint(draft) }
  }, [raw])
}
