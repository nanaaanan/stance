import type { z } from 'zod'
import { config } from '@/lib/config'
import { readBudget } from '@/lib/data/budget'
import { groupExists } from '@/lib/data/saved'
import { getGroupsOfComplexes } from '@/lib/data/search'
import { readViewpoint } from '@/lib/data/viewpoint'
import { createVisit, updateVisit } from '@/lib/data/visit'
import { complexKey } from '@/lib/domain/my-list'
import {
  buildSnapshot,
  visitCreateSchema,
  visitUpdateSchema,
} from '@/lib/domain/visit'
import { directionOfStored } from '@/lib/domain/viewpoint-sync'
import { fail, isSameOriginJson, NO_STORE } from '@/lib/request-guard'
import { createPublicClient } from '@/lib/supabase/public'
import { createClient } from '@/lib/supabase/server'

type Client = Awaited<ReturnType<typeof createClient>>

async function handle<T>(
  request: Request,
  schema: z.ZodType<T>,
  write: (supabase: Client, userId: string, body: T) => Promise<Response>,
): Promise<Response> {
  if (!isSameOriginJson(request)) return fail('invalid_request', 400)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return fail('invalid_request', 400)
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) return fail('invalid_request', 400)

  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error || !userId) return fail('no_session', 401)
    return await write(supabase, userId, parsed.data)
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '임장 기록 요청 처리 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return fail('server_error', 500)
  }
}

// 기록 만들기
//   - 브라우저는 단지, 표시그룹, 답만 보냄
//   - 관점, 가격, 예산은 서버가 읽어 저장 당시 값으로 남김
export async function POST(request: Request) {
  return handle(request, visitCreateSchema, async (supabase, userId, body) => {
    const key = { aptSeq: body.aptSeq, groupId: body.groupId }
    const publicClient = createPublicClient()
    const [viewpoint, budget, groups, group] = await Promise.all([
      readViewpoint(supabase, userId),
      readBudget(supabase, userId),
      getGroupsOfComplexes(publicClient, [key.aptSeq]),
      // 그 단지에 없는 표시그룹은 받지 않음
      //   - DB에는 이 값을 막는 제약이 없음
      key.groupId === null
        ? null
        : groupExists(publicClient, {
            aptSeq: key.aptSeq,
            groupId: key.groupId,
          }),
    ])
    // 읽지 못한 값을 없는 값으로 남기지 않음
    //   - 저장 당시 값은 다시 쓸 수 없음
    const failedRead = [viewpoint, budget, groups, group].find(
      (read) => read !== null && !read.ok,
    )
    if (!viewpoint.ok || !budget.ok || !groups.ok || (group && !group.ok)) {
      console.error(
        '임장 기록에 남길 값 읽기 실패:',
        failedRead && !failedRead.ok ? failedRead.code : 'no_code',
      )
      return fail('save_failed', 500)
    }
    if (group !== null && !group.exists) return fail('not_found', 404)

    // 기록의 관점은 서버에 올라온 관점
    //   - 정해지지 않은 사용자는 기록을 만들지 않음
    //   - 화면이 보여 준 항목의 관점과 다르면 받지 않음
    //     - 다른 탭에서 관점을 바꾼 뒤 옛 화면에서 저장한 경우
    const direction =
      viewpoint.viewpoint === null
        ? null
        : directionOfStored(viewpoint.viewpoint)
    if (direction === null) return fail('no_viewpoint', 409)
    if (direction !== body.answers.viewpoint) {
      return fail('viewpoint_changed', 409)
    }

    const row =
      key.groupId === null
        ? undefined
        : groups.rows.find((each) => complexKey(each) === complexKey(key))
    const snapshot = buildSnapshot({
      now: new Date(),
      viewpoint: direction,
      group: row ?? null,
      budget: budget.budget,
      policy: config.regulation.cost,
    })

    const result = await createVisit(
      supabase,
      userId,
      key,
      body.answers,
      snapshot,
    )
    if (result.ok) {
      return Response.json(
        { ok: true, visitId: result.visitId },
        { headers: NO_STORE },
      )
    }
    if ('visitId' in result) {
      return Response.json(
        { error: 'exists', visitId: result.visitId },
        { status: 409, headers: NO_STORE },
      )
    }
    // 없는 단지 번호
    if (result.code === '23503') return fail('not_found', 404)
    console.error('임장 기록 만들기 실패:', result.code)
    return fail('save_failed', 500)
  })
}

// 답 고쳐쓰기
//   - 단지, 표시그룹, 관점, 저장 당시 값은 바뀌지 않음
//   - 브라우저가 읽을 때 받은 표시를 함께 보냄
export async function PATCH(request: Request) {
  return handle(request, visitUpdateSchema, async (supabase, userId, body) => {
    const result = await updateVisit(
      supabase,
      userId,
      body.id,
      body.updatedAt,
      body.answers,
    )
    // 다음 저장이 쓸 새 표시를 함께 돌려줌
    if (result.ok) {
      return Response.json(
        { ok: true, updatedAt: result.updatedAt },
        { headers: NO_STORE },
      )
    }
    // 읽은 뒤 다른 곳에서 고쳐진 기록은 덮지 않고 지금의 표시를 알림
    if ('updatedAt' in result) {
      return Response.json(
        { error: 'conflict', updatedAt: result.updatedAt },
        { status: 409, headers: NO_STORE },
      )
    }
    if (result.code === 'not_found') return fail('not_found', 404)
    console.error('임장 기록 고쳐쓰기 실패:', result.code)
    return fail('save_failed', 500)
  })
}
