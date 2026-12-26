import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  NEXT_ACTIONS,
  type ComplexKey,
  type NextAction,
  type SavedEntry,
  type VisitEntry,
} from '@/lib/domain/my-list'
import type { Database } from '@/types/database.types'

type Client = SupabaseClient<Database>

export type WriteResult = { ok: true } | { ok: false; code: string }

// 같은 곳을 다시 저장해도 한 행
//   - ignoreDuplicates를 빼지 말 것
//     - 빼면 겹칠 때 UPDATE를 하려다 권한 오류(42501)
//     - saved_complex에는 UPDATE 권한을 주지 않음
//   - 없는 단지 번호는 FK가 거절(23503)
export async function saveComplex(
  supabase: Client,
  userId: string,
  key: ComplexKey,
): Promise<WriteResult> {
  const { error } = await supabase
    .from('saved_complex')
    .upsert(
      { user_id: userId, apt_seq: key.aptSeq, group_id: key.groupId },
      { onConflict: 'user_id,apt_seq,group_id', ignoreDuplicates: true },
    )
  return error ? { ok: false, code: error.code || 'no_code' } : { ok: true }
}

// 저장하지 않은 곳을 풀어도 성공
//   - user_id 조건을 빼지 말 것
//     - RLS가 남의 행을 막지만 조건이 없으면 정책이 바뀐 날 남의 행이 지워짐
//   - 임장 기록은 건드리지 않음
export async function unsaveComplex(
  supabase: Client,
  userId: string,
  key: ComplexKey,
): Promise<WriteResult> {
  const base = supabase
    .from('saved_complex')
    .delete()
    .eq('user_id', userId)
    .eq('apt_seq', key.aptSeq)
  // eq에 null을 넣으면 어느 행과도 맞지 않음
  const { error } = await (key.groupId === null
    ? base.is('group_id', null)
    : base.eq('group_id', key.groupId))
  return error ? { ok: false, code: error.code || 'no_code' } : { ok: true }
}

export type SavedStateResult =
  { ok: true; saved: boolean } | { ok: false; code: string }

export async function isSaved(
  supabase: Client,
  userId: string,
  key: ComplexKey,
): Promise<SavedStateResult> {
  const base = supabase
    .from('saved_complex')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('apt_seq', key.aptSeq)
  const { count, error } = await (key.groupId === null
    ? base.is('group_id', null)
    : base.eq('group_id', key.groupId))
  if (error) return { ok: false, code: error.code || 'no_code' }
  if (count === null) return { ok: false, code: 'no_count' }
  return { ok: true, saved: count > 0 }
}

export type GroupExistsResult =
  { ok: true; exists: boolean } | { ok: false; code: string }

// 그 단지에 그 표시그룹이 있는지 확인
//   - saved_complex의 group_id에는 FK가 없어 DB가 없는 값을 막지 못함
//   - 저장을 받는 쪽이 먼저 확인할 것
export async function groupExists(
  supabase: Client,
  key: { aptSeq: string; groupId: string },
): Promise<GroupExistsResult> {
  const { count, error } = await supabase
    .from('complex_area')
    .select('apt_seq', { count: 'exact', head: true })
    .eq('apt_seq', key.aptSeq)
    .eq('group_id', key.groupId)
  if (error) return { ok: false, code: error.code || 'no_code' }
  if (count === null) return { ok: false, code: 'no_count' }
  return { ok: true, exists: count > 0 }
}

export type SavedListResult =
  | { ok: true; saved: SavedEntry[]; visits: VisitEntry[] }
  | { ok: false; code: string }

function isNextAction(value: string): value is NextAction {
  return (NEXT_ACTIONS as readonly string[]).includes(value)
}

// 한 사용자의 저장과 임장 기록
//   - 두 표는 서로 참조하지 않아 따로 읽음
//   - 임장 기록은 목록에 필요한 칸만
export async function readSavedAndVisits(
  supabase: Client,
  userId: string,
): Promise<SavedListResult> {
  const [saved, visits] = await Promise.all([
    supabase
      .from('saved_complex')
      .select('apt_seq,group_id,created_at,is_example', { count: 'exact' })
      .eq('user_id', userId),
    supabase
      .from('visit_record')
      .select('id,apt_seq,group_id,next_action,is_example', { count: 'exact' })
      .eq('user_id', userId),
  ])
  if (saved.error) return { ok: false, code: saved.error.code || 'no_code' }
  if (visits.error) return { ok: false, code: visits.error.code || 'no_code' }
  // API가 한 요청에 주는 행 수에 걸려 잘린 응답을 전부로 읽지 않음
  //   - 목록이 빠지고 여정의 개수가 틀림
  if (saved.count === null || visits.count === null) {
    return { ok: false, code: 'no_count' }
  }
  if (saved.count > saved.data.length || visits.count > visits.data.length) {
    return { ok: false, code: 'truncated' }
  }

  const visitEntries: VisitEntry[] = []
  for (const row of visits.data) {
    // 모르는 값을 답하지 않은 것으로 읽지 않음
    if (row.next_action !== null && !isNextAction(row.next_action)) {
      return { ok: false, code: 'bad_row' }
    }
    visitEntries.push({
      aptSeq: row.apt_seq,
      groupId: row.group_id,
      visitId: row.id,
      nextAction: row.next_action,
      isExample: row.is_example,
    })
  }
  return {
    ok: true,
    saved: saved.data.map((row) => ({
      aptSeq: row.apt_seq,
      groupId: row.group_id,
      savedAt: row.created_at,
      isExample: row.is_example,
    })),
    visits: visitEntries,
  }
}
