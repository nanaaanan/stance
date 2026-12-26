import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { config } from '@/lib/config'
import {
  DEMO_VISIT_COUNT,
  demoAnswers,
  pickDemoTargets,
} from '@/lib/domain/demo-seed'
import { complexKey } from '@/lib/domain/my-list'
import { answerColumns, buildSnapshot } from '@/lib/domain/visit'
import type { Database } from '@/types/database.types'
import { readBudget } from './budget'
import { getMostTradedGroups } from './search'

type Client = SupabaseClient<Database>

// 단지가 겹치는 줄을 빼고도 다섯 곳이 남을 만큼 읽음
const CANDIDATE_ROWS = 30

export type AddExamplesResult =
  | { ok: true; saved: number; visits: number }
  | { ok: false; code: 'no_candidates' }
  | { ok: false; code: string }

function countOf(value: unknown, key: string): number | null {
  if (typeof value !== 'object' || value === null) return null
  const count = (value as Record<string, unknown>)[key]
  return typeof count === 'number' ? count : null
}

// 예시 저장과 예시 기록을 넣음
//   - 넣는 일은 DB 함수 한 번의 호출
//     - 저장만 들어가고 기록이 빠진 상태를 만들지 않음
//     - 표마다 따로 insert하는 방식으로 바꾸지 말 것
//   - 이미 예시가 있으면 함수가 0행으로 답함
//   - 저장 당시 값은 직접 쓴 기록과 같은 함수로 만듦
export async function addExamples(
  supabase: Client,
  publicClient: Client,
  userId: string,
  now: Date,
): Promise<AddExamplesResult> {
  const [groups, budget] = await Promise.all([
    getMostTradedGroups(publicClient, CANDIDATE_ROWS),
    readBudget(supabase, userId),
  ])
  if (!groups.ok) return groups
  // 읽지 못한 예산을 없는 예산으로 남기지 않음
  if (!budget.ok) return budget

  const targets = pickDemoTargets(
    groups.rows.flatMap((row) =>
      row.groupId === null
        ? []
        : [{ aptSeq: row.aptSeq, groupId: row.groupId }],
    ),
  )
  if (targets.length === 0) return { ok: false, code: 'no_candidates' }

  const answers = demoAnswers(now)
  const visits = targets.slice(0, DEMO_VISIT_COUNT).map((target, index) => {
    const each = answers[index]
    return {
      apt_seq: target.aptSeq,
      group_id: target.groupId,
      viewpoint: each.viewpoint,
      ...answerColumns(each),
      snapshot_data: buildSnapshot({
        now,
        viewpoint: each.viewpoint,
        group:
          groups.rows.find((row) => complexKey(row) === complexKey(target)) ??
          null,
        budget: budget.budget,
        policy: config.regulation.cost,
      }),
    }
  })

  const { data, error } = await supabase.rpc('add_example_rows', {
    p_saved: targets.map((target) => ({
      apt_seq: target.aptSeq,
      group_id: target.groupId,
    })),
    p_visits: visits,
  })
  if (error) return { ok: false, code: error.code || 'no_code' }
  const saved = countOf(data, 'saved')
  const added = countOf(data, 'visits')
  if (saved === null || added === null) return { ok: false, code: 'bad_reply' }
  return { ok: true, saved, visits: added }
}

export type RemoveExamplesResult = { ok: true } | { ok: false; code: string }

// 예시만 지움
//   - user_id 조건을 빼지 말 것
//     - RLS가 남의 행을 막지만 조건이 없으면 정책이 바뀐 날 남의 행이 지워짐
//   - 사용자가 고친 예시 기록도 함께 지워짐
export async function removeExamples(
  supabase: Client,
  userId: string,
): Promise<RemoveExamplesResult> {
  const [visits, saved] = await Promise.all([
    supabase
      .from('visit_record')
      .delete()
      .eq('user_id', userId)
      .eq('is_example', true),
    supabase
      .from('saved_complex')
      .delete()
      .eq('user_id', userId)
      .eq('is_example', true),
  ])
  const error = visits.error ?? saved.error
  return error ? { ok: false, code: error.code || 'no_code' } : { ok: true }
}
