import {
  DRAFT_STORAGE_KEY,
  parseDraft,
  serializeDraft,
  type OnboardingDraft,
} from '@/lib/domain/onboarding-draft'

// localStorage는 읽기와 쓰기 모두 예외를 던질 수 있음
//   - 저장소를 막아 둔 브라우저, 용량 초과
//   - 보존은 편의 기능이므로 실패하면 보존 없이 진행
export function readDraft(): OnboardingDraft | null {
  try {
    return parseDraft(window.localStorage.getItem(DRAFT_STORAGE_KEY))
  } catch {
    return null
  }
}

export function writeDraft(draft: OnboardingDraft): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, serializeDraft(draft))
  } catch {}
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY)
  } catch {}
}
