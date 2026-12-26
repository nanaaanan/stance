import { config } from '@/lib/config'
import { saveBudget } from '@/lib/data/budget'
import { calculateBudget, loanPolicyFrom } from '@/lib/domain/budget'
import { budgetRequestSchema, todayInSeoul } from '@/lib/domain/budget-request'
import { fail, isSameOriginJson, NO_STORE } from '@/lib/request-guard'
import { createClient } from '@/lib/supabase/server'

// 예산 계산과 저장
//   - 연소득과 기존 대출 원리금은 이 요청 안에서만 씀
//   - 응답, 로그, DB 어디에도 남기지 말 것
export async function POST(request: Request) {
  if (!isSameOriginJson(request)) {
    return fail('invalid_request', 400)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return fail('invalid_request', 400)
  }

  // 검증 오류의 내용을 응답에 싣지 말 것
  //   - zod의 오류에는 받은 값이 들어 있음
  const parsed = budgetRequestSchema.safeParse(body)
  if (!parsed.success) {
    return fail('invalid_request', 400)
  }

  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error || !userId) {
      return fail('no_session', 401)
    }

    const { cashManwon, incomeManwon, existingDebtManwon, firstHome } =
      parsed.data
    const asOf = todayInSeoul(new Date())
    const result = calculateBudget(
      { cashManwon, incomeManwon, existingDebtManwon, firstHome, asOf },
      loanPolicyFrom(config),
    )

    const saved = await saveBudget(supabase, {
      userId,
      cashManwon,
      result,
      asOf,
    })
    if (!saved.ok) {
      console.error('예산 저장 실패:', saved.code)
      return fail('save_failed', 500)
    }

    return Response.json({ ...result, asOf }, { headers: NO_STORE })
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 계산 함수의 오류에는 입력 금액이, 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '예산 요청 처리 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return fail('server_error', 500)
  }
}
