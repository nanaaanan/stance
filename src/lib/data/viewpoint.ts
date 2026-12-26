import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  storedViewpointSchema,
  type StoredViewpoint,
} from '@/lib/domain/viewpoint-sync'
import type { Database } from '@/types/database.types'

export type SaveViewpointResult = { ok: true } | { ok: false; code: string }

// 사용자마다 한 행
//   - 다시 올리면 덮어씀
//   - 요청이 겹치면 DB에 늦게 닿은 쪽이 남음
export async function saveViewpoint(
  supabase: SupabaseClient<Database>,
  userId: string,
  viewpoint: StoredViewpoint,
): Promise<SaveViewpointResult> {
  const { error } = await supabase.from('user_viewpoint').upsert(
    {
      user_id: userId,
      q1: viewpoint.q1,
      q2: viewpoint.q2,
      q3: viewpoint.q3,
      q4: viewpoint.q4,
      chosen_direction: viewpoint.chosenDirection,
    },
    { onConflict: 'user_id' },
  )
  return error ? { ok: false, code: error.code || 'no_code' } : { ok: true }
}

export type ReadViewpointResult =
  { ok: true; viewpoint: StoredViewpoint | null } | { ok: false; code: string }

// 올린 관점이 없으면 viewpoint가 null
//   - user_id 조건을 빼지 말 것
//     - RLS가 남의 행을 막지만 조건이 없으면 정책이 바뀐 날 남의 행이 읽힘
export async function readViewpoint(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<ReadViewpointResult> {
  const { data, error } = await supabase
    .from('user_viewpoint')
    .select('q1,q2,q3,q4,chosen_direction')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return { ok: false, code: error.code || 'no_code' }
  if (data === null) return { ok: true, viewpoint: null }
  // DB의 칸은 글자 타입이라 값 목록을 여기서 다시 확인
  //   - 모르는 답이 섞인 행을 관점 없음으로 읽지 않음
  const parsed = storedViewpointSchema.safeParse({
    q1: data.q1,
    q2: data.q2,
    q3: data.q3,
    q4: data.q4,
    chosenDirection: data.chosen_direction,
  })
  return parsed.success
    ? { ok: true, viewpoint: parsed.data }
    : { ok: false, code: 'bad_row' }
}
