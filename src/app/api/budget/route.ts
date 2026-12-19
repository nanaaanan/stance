import { config } from '@/lib/config'
import { saveBudget } from '@/lib/data/budget'
import { calculateBudget, loanPolicyFrom } from '@/lib/domain/budget'
import { budgetRequestSchema, todayInSeoul } from '@/lib/domain/budget-request'
import { createClient } from '@/lib/supabase/server'

// 사용자마다 다른 응답
//   - 중간 캐시가 한 사용자의 예산을 다른 사용자에게 주면 안 됨
const NO_STORE = { 'Cache-Control': 'no-store' }

function fail(error: string, status: number) {
  return Response.json({ error }, { status, headers: NO_STORE })
}

// 다른 사이트가 방문자의 쿠키로 이 주소를 부르는 것을 막음
//   - 본문 형식이 JSON이 아니면 거절
//   - 폼이나 text/plain으로 보내는 요청은 브라우저가 사전 확인 없이 쿠키와 함께 보냄
//   - Origin이 있는데 이 서버의 주소와 다르면 거절
function isSameOriginJson(request: Request): boolean {
  const contentType = request.headers.get('content-type') ?? ''
  if (contentType.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return false
  }
  const origin = request.headers.get('origin')
  if (origin === null) return true
  try {
    return new URL(origin).host === request.headers.get('host')
  } catch {
    return false
  }
}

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
