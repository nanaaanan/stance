import { readViewpoint, saveViewpoint } from '@/lib/data/viewpoint'
import { storedViewpointSchema } from '@/lib/domain/viewpoint-sync'
import { fail, isSameOriginJson, NO_STORE } from '@/lib/request-guard'
import { createClient } from '@/lib/supabase/server'

export async function GET() {
  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error || !userId) return fail('no_session', 401)

    const result = await readViewpoint(supabase, userId)
    if (!result.ok) {
      console.error('관점 읽기 실패:', result.code)
      return fail('read_failed', 500)
    }
    return Response.json({ viewpoint: result.viewpoint }, { headers: NO_STORE })
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '관점 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return fail('server_error', 500)
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginJson(request)) return fail('invalid_request', 400)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return fail('invalid_request', 400)
  }
  const parsed = storedViewpointSchema.safeParse(body)
  if (!parsed.success) return fail('invalid_request', 400)

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error || !userId) return fail('no_session', 401)

    const saved = await saveViewpoint(supabase, userId, parsed.data)
    if (!saved.ok) {
      console.error('관점 저장 실패:', saved.code)
      return fail('save_failed', 500)
    }
    return Response.json({ ok: true }, { headers: NO_STORE })
  } catch (error) {
    console.error(
      '관점 저장 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return fail('server_error', 500)
  }
}
