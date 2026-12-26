import 'server-only'
import type { ComplexKey } from '@/lib/domain/my-list'
import { createClient } from '@/lib/supabase/server'
import { isSaved, type SavedStateResult } from './saved'

// 지금 세션의 저장 여부
//   - 세션이 없으면 저장한 것도 없음
//   - 세션 확인의 오류는 저장 안 함으로 읽지 말 것
//     - 저장한 사람에게 저장 전 버튼이 보임
export async function readSessionSaved(
  key: ComplexKey,
): Promise<SavedStateResult> {
  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error) return { ok: false, code: 'auth' }
    if (!userId) return { ok: true, saved: false }
    return await isSaved(supabase, userId, key)
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '저장 여부 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return { ok: false, code: 'exception' }
  }
}
