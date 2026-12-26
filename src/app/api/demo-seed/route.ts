import { addExamples, removeExamples } from '@/lib/data/demo-seed'
import { fail, isSameOriginJson, NO_STORE } from '@/lib/request-guard'
import { createPublicClient } from '@/lib/supabase/public'
import { createClient } from '@/lib/supabase/server'

async function handle(
  request: Request,
  write: (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
  ) => Promise<Response>,
): Promise<Response> {
  if (!isSameOriginJson(request)) return fail('invalid_request', 400)
  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error || !userId) return fail('no_session', 401)
    return await write(supabase, userId)
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '체험 데이터 요청 처리 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return fail('server_error', 500)
  }
}

export async function POST(request: Request) {
  return handle(request, async (supabase, userId) => {
    const result = await addExamples(
      supabase,
      createPublicClient(),
      userId,
      new Date(),
    )
    if (result.ok) {
      return Response.json(
        { ok: true, added: { saved: result.saved, visits: result.visits } },
        { headers: NO_STORE },
      )
    }
    if (result.code === 'no_candidates') return fail('no_candidates', 409)
    console.error('체험 데이터 넣기 실패:', result.code)
    return fail('seed_failed', 500)
  })
}

export async function DELETE(request: Request) {
  return handle(request, async (supabase, userId) => {
    const result = await removeExamples(supabase, userId)
    if (result.ok) return Response.json({ ok: true }, { headers: NO_STORE })
    console.error('예시 지우기 실패:', result.code)
    return fail('remove_failed', 500)
  })
}
