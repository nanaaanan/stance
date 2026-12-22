import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { readBudget, type ReadBudgetResult } from './budget'

// 첫 방문의 첫 요청에는 세션 쿠키가 없음
//   - 익명 세션은 브라우저에서 발급되어 다음 요청부터 실림
//   - 세션이 없으면 저장한 예산도 없으므로 없음으로 읽음
//   - 세션 확인의 오류는 없음으로 읽지 말 것
//     - 토큰 갱신이 통신 문제로 실패해도 오류가 옴
//     - 없음으로 읽으면 예산이 있는 사람에게 계산하라고 안내함
export async function readSessionBudget(): Promise<ReadBudgetResult> {
  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error) return { ok: false, code: 'auth' }
    if (!userId) return { ok: true, budget: null }
    return await readBudget(supabase, userId)
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '예산 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return { ok: false, code: 'exception' }
  }
}
