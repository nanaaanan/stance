import {
  groupExists,
  saveComplex,
  unsaveComplex,
  type WriteResult,
} from '@/lib/data/saved'
import { savedRequestSchema, type ComplexKey } from '@/lib/domain/my-list'
import { fail, isSameOriginJson, NO_STORE } from '@/lib/request-guard'
import { createPublicClient } from '@/lib/supabase/public'
import { createClient } from '@/lib/supabase/server'

async function handle(
  request: Request,
  write: (
    supabase: Awaited<ReturnType<typeof createClient>>,
    userId: string,
    key: ComplexKey,
  ) => Promise<WriteResult | Response>,
): Promise<Response> {
  if (!isSameOriginJson(request)) return fail('invalid_request', 400)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return fail('invalid_request', 400)
  }
  const parsed = savedRequestSchema.safeParse(body)
  if (!parsed.success) return fail('invalid_request', 400)

  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error || !userId) return fail('no_session', 401)

    const result = await write(supabase, userId, parsed.data)
    if (result instanceof Response) return result
    if (!result.ok) {
      // 없는 단지 번호
      if (result.code === '23503') return fail('not_found', 404)
      console.error('저장 요청 실패:', result.code)
      return fail('save_failed', 500)
    }
    return Response.json({ ok: true }, { headers: NO_STORE })
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '저장 요청 처리 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return fail('server_error', 500)
  }
}

export async function POST(request: Request) {
  return handle(request, async (supabase, userId, key) => {
    // 그 단지에 없는 표시그룹은 받지 않음
    //   - DB에는 이 값을 막는 제약이 없음
    if (key.groupId !== null) {
      const group = await groupExists(createPublicClient(), {
        aptSeq: key.aptSeq,
        groupId: key.groupId,
      })
      if (!group.ok) {
        console.error('표시그룹 확인 실패:', group.code)
        return fail('save_failed', 500)
      }
      if (!group.exists) return fail('not_found', 404)
    }
    return saveComplex(supabase, userId, key)
  })
}

// 풀 때는 표시그룹이 지금도 있는지 확인하지 않음
//   - 데이터에서 사라진 표시그룹의 저장도 풀 수 있어야 함
export async function DELETE(request: Request) {
  return handle(request, unsaveComplex)
}
