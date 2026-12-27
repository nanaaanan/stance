import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type OwnCounts = { savedCount: number; visitCount: number }

// 지금 로그인된 사용자의 저장 수와 임장 기록 수
//   - 브라우저에서 부르므로 server-only를 붙이지 않음
//   - 사용자 조건을 쓰지 않음
//     - RLS가 자기 행만 보여 줌
//   - 하나라도 세지 못하면 null
export async function countOwnItems(
  supabase: SupabaseClient<Database>,
): Promise<OwnCounts | null> {
  const [saved, visits] = await Promise.all([
    supabase.from('saved_complex').select('*', { count: 'exact', head: true }),
    supabase.from('visit_record').select('*', { count: 'exact', head: true }),
  ])
  if (saved.error || visits.error) return null
  if (saved.count === null || visits.count === null) return null
  return { savedCount: saved.count, visitCount: visits.count }
}
