import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { config } from '@/lib/config'
import { complexKey, type ComplexKey } from '@/lib/domain/my-list'
import type { Lean } from '@/lib/domain/viewpoint'
import {
  directionOfStored,
  type StoredViewpoint,
} from '@/lib/domain/viewpoint-sync'
import {
  answerColumns,
  answersFromRow,
  buildSnapshot,
  missedUpdateReason,
  snapshotSchema,
  type VisitAnswers,
  type VisitSnapshot,
} from '@/lib/domain/visit'
import { createPublicClient } from '@/lib/supabase/public'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database.types'
import { readBudget } from './budget'
import { getGroupsOfComplexes } from './search'
import { readViewpoint } from './viewpoint'

type Client = SupabaseClient<Database>

const ANSWER_COLUMNS =
  'id,apt_seq,group_id,viewpoint,visited_at,weather,floor,light_level,facing,noise_level,noise_source,slope,jeonse_listing_count,jeonse_agent_count,nego_manwon,stress_answer,memo,next_action,viewpoint_same,snapshot_data,is_example,updated_at' as const

// snapshot이 null이면 저장 당시 값이 읽을 수 없는 모양
export type VisitRecord = ComplexKey & {
  id: string
  answers: VisitAnswers
  snapshot: VisitSnapshot | null
  isExample: boolean
  // 고쳐쓰기의 조건으로 돌려보낼 표시
  //   - Date로 바꾸지 말 것
  //     - 밀리초까지만 남아 DB의 마이크로초 값과 같지 않게 됨
  updatedAt: string
}

type VisitRow = Parameters<typeof answersFromRow>[0] & {
  id: string
  apt_seq: string
  group_id: string | null
  snapshot_data: unknown
  is_example: boolean
  updated_at: string
}

// 답이 읽을 수 없는 모양이면 null
function toRecord(row: VisitRow): VisitRecord | null {
  const answers = answersFromRow(row)
  if (answers === null) return null
  return {
    id: row.id,
    aptSeq: row.apt_seq,
    groupId: row.group_id,
    answers,
    snapshot: snapshotSchema.safeParse(row.snapshot_data).data ?? null,
    isExample: row.is_example,
    updatedAt: row.updated_at,
  }
}

export type ReadVisitResult =
  { ok: true; visit: VisitRecord | null } | { ok: false; code: string }

// 기록 하나
//   - 없거나 남의 기록이면 visit이 null
//     - 두 경우를 구분하지 않아 남의 기록이 있는지 알 수 없음
//   - user_id 조건을 빼지 말 것
//     - RLS가 남의 행을 막지만 조건이 없으면 정책이 바뀐 날 남의 행이 읽힘
export async function readVisit(
  supabase: Client,
  userId: string,
  visitId: string,
): Promise<ReadVisitResult> {
  const { data, error } = await supabase
    .from('visit_record')
    .select(ANSWER_COLUMNS)
    .eq('user_id', userId)
    .eq('id', visitId)
    .maybeSingle()
  if (error) return { ok: false, code: error.code || 'no_code' }
  if (data === null) return { ok: true, visit: null }
  const visit = toRecord(data)
  return visit === null ? { ok: false, code: 'bad_row' } : { ok: true, visit }
}

export type ReadVisitsResult =
  { ok: true; visits: VisitRecord[] | null } | { ok: false; code: string }

// 기록 여럿을 받은 id의 순서대로
//   - 하나라도 없거나 남의 기록이면 visits가 null
//     - 일부만 돌려주면 어느 id가 남의 기록인지 드러남
export async function readVisits(
  supabase: Client,
  userId: string,
  visitIds: readonly string[],
): Promise<ReadVisitsResult> {
  const { data, error } = await supabase
    .from('visit_record')
    .select(ANSWER_COLUMNS)
    .eq('user_id', userId)
    .in('id', visitIds)
  if (error) return { ok: false, code: error.code || 'no_code' }
  const byId = new Map(data.map((row) => [row.id, row]))
  const visits: VisitRecord[] = []
  for (const id of visitIds) {
    const row = byId.get(id)
    if (row === undefined) return { ok: true, visits: null }
    const visit = toRecord(row)
    if (visit === null) return { ok: false, code: 'bad_row' }
    visits.push(visit)
  }
  return { ok: true, visits }
}

export type FindVisitResult =
  { ok: true; visitId: string | null } | { ok: false; code: string }

export async function findVisitId(
  supabase: Client,
  userId: string,
  key: ComplexKey,
): Promise<FindVisitResult> {
  const base = supabase
    .from('visit_record')
    .select('id')
    .eq('user_id', userId)
    .eq('apt_seq', key.aptSeq)
  // eq에 null을 넣으면 어느 행과도 맞지 않음
  const { data, error } = await (
    key.groupId === null
      ? base.is('group_id', null)
      : base.eq('group_id', key.groupId)
  ).maybeSingle()
  if (error) return { ok: false, code: error.code || 'no_code' }
  return { ok: true, visitId: data?.id ?? null }
}

export type CreateVisitResult =
  | { ok: true; visitId: string }
  // 같은 곳에 이미 기록이 있음
  | { ok: false; code: 'exists'; visitId: string }
  | { ok: false; code: string }

// 기록을 만들고 저장 당시 값을 함께 남김
//   - upsert로 바꾸지 말 것
//     - 겹칠 때 보낸 칸을 전부 덮으려다 권한 오류(42501)
//     - snapshot_data와 키에는 UPDATE 권한이 없음
//   - 같은 곳에 두번 만들면 unique가 거절(23505)하고 먼저 만든 기록의 id를 돌려줌
//   - 없는 단지 번호는 FK가 거절(23503)
export async function createVisit(
  supabase: Client,
  userId: string,
  key: ComplexKey,
  answers: VisitAnswers,
  snapshot: VisitSnapshot,
): Promise<CreateVisitResult> {
  const { data, error } = await supabase
    .from('visit_record')
    .insert({
      user_id: userId,
      apt_seq: key.aptSeq,
      group_id: key.groupId,
      viewpoint: answers.viewpoint,
      snapshot_data: snapshot,
      ...answerColumns(answers),
    })
    .select('id')
    .single()
  if (!error) return { ok: true, visitId: data.id }
  if (error.code !== '23505')
    return { ok: false, code: error.code || 'no_code' }
  const existing = await findVisitId(supabase, userId, key)
  if (!existing.ok) return existing
  return existing.visitId === null
    ? { ok: false, code: 'conflict_gone' }
    : { ok: false, code: 'exists', visitId: existing.visitId }
}

export type UpdateVisitResult =
  | { ok: true; updatedAt: string }
  // 없거나 남의 기록이거나 기록의 관점이 보낸 답의 관점과 다름
  | { ok: false; code: 'not_found' }
  // 읽은 뒤 다른 곳에서 고쳐진 기록
  //   - updatedAt은 지금의 표시
  | { ok: false; code: 'conflict'; updatedAt: string }
  | { ok: false; code: string }

// 답만 고쳐씀
//   - 보내는 칸은 answerColumns가 주는 것뿐
//     - 키, 관점, snapshot_data, updated_at을 넣으면 권한 오류(42501)
//   - updated_at 조건을 빼지 말 것
//     - 빼면 다른 탭이나 기기에서 먼저 저장한 답을 말없이 덮음
//     - 표시는 DB의 트리거가 올림
//   - viewpoint 조건을 빼지 말 것
//     - 다른 탭에서 관점이 바뀐 기록에 옛 관점의 답을 쓰면 CHECK가 거절(23514)
//   - 조건에 맞는 행이 없어도 UPDATE는 오류가 아님
//     - 0행이면 기록을 다시 읽어 까닭을 가림
export async function updateVisit(
  supabase: Client,
  userId: string,
  visitId: string,
  updatedAt: string,
  answers: VisitAnswers,
): Promise<UpdateVisitResult> {
  const { data, error } = await supabase
    .from('visit_record')
    .update(answerColumns(answers))
    .eq('user_id', userId)
    .eq('id', visitId)
    .eq('viewpoint', answers.viewpoint)
    .eq('updated_at', updatedAt)
    .select('updated_at')
  if (error) return { ok: false, code: error.code || 'no_code' }
  const [updated] = data
  if (updated !== undefined) return { ok: true, updatedAt: updated.updated_at }

  const current = await readVisit(supabase, userId, visitId)
  if (!current.ok) return current
  const reason = missedUpdateReason(current.visit?.answers ?? null, answers)
  if (reason === 'not_found' || current.visit === null) {
    return { ok: false, code: 'not_found' }
  }
  return reason === 'same'
    ? { ok: true, updatedAt: current.visit.updatedAt }
    : { ok: false, code: 'conflict', updatedAt: current.visit.updatedAt }
}

// 체크리스트 화면이 가리키는 곳
//   - 기록이 있으면 기록의 id
//   - 아직 없으면 단지와 표시그룹
export type VisitTarget =
  { kind: 'record'; visitId: string } | { kind: 'new'; key: ComplexKey }

export type VisitScreen =
  | { kind: 'failed' }
  | { kind: 'not_found' }
  // 새로 쓰려는 곳에 이미 기록이 있음
  | { kind: 'exists'; visitId: string }
  | {
      kind: 'ready'
      key: ComplexKey
      aptName: string
      sggCd: string
      // 표시그룹의 대표 면적
      //   - groupFound가 false면 저장한 표시그룹이 지금 데이터에 없는 것
      groupLabel: number | null
      groupFound: boolean
      visit: VisitRecord | null
      // 서버에 올라온 온보딩 답과 지금의 관점
      stored: StoredViewpoint | null
      direction: Lean | null
      // 기록할 때의 값과 나란히 놓을 지금의 값
      //   - 기록이 없으면 none
      //   - 예산을 읽지 못해도 기록은 열림
      contrast:
        | { kind: 'none' }
        | { kind: 'bad_snapshot' }
        | { kind: 'budget_failed' }
        | { kind: 'ready'; then: VisitSnapshot; now: VisitSnapshot }
    }

// 체크리스트 화면이 읽는 것 전부
//   - 세션이 없으면 기록도 관점도 없는 것으로 읽음
//   - 세션 확인의 오류는 없는 것으로 읽지 말 것
//     - 기록을 쓴 사람에게 기록이 없다고 안내함
export async function loadVisitScreen(
  target: VisitTarget,
): Promise<VisitScreen> {
  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error) return { kind: 'failed' }

    let visit: VisitRecord | null = null
    let key: ComplexKey
    if (target.kind === 'record') {
      if (!userId) return { kind: 'not_found' }
      const read = await readVisit(supabase, userId, target.visitId)
      if (!read.ok) {
        console.error('임장 기록 읽기 실패:', read.code)
        return { kind: 'failed' }
      }
      if (read.visit === null) return { kind: 'not_found' }
      visit = read.visit
      key = { aptSeq: visit.aptSeq, groupId: visit.groupId }
    } else {
      key = target.key
      if (userId) {
        const found = await findVisitId(supabase, userId, key)
        if (!found.ok) {
          console.error('임장 기록 찾기 실패:', found.code)
          return { kind: 'failed' }
        }
        if (found.visitId !== null) {
          return { kind: 'exists', visitId: found.visitId }
        }
      }
    }

    // 단지와 가격은 공개 데이터라 쿠키 없는 클라이언트로 읽음
    const publicClient = createPublicClient()
    const [complex, groups, viewpoint, budget] = await Promise.all([
      publicClient
        .from('complex')
        .select('apt_nm,sgg_cd')
        .eq('apt_seq', key.aptSeq)
        .maybeSingle(),
      getGroupsOfComplexes(publicClient, [key.aptSeq]),
      userId
        ? readViewpoint(supabase, userId)
        : ({ ok: true, viewpoint: null } as const),
      visit?.snapshot && userId
        ? readBudget(supabase, userId)
        : ({ ok: true, budget: null } as const),
    ])
    if (complex.error || !groups.ok || !viewpoint.ok) {
      console.error(
        '임장 기록 화면 읽기 실패:',
        complex.error?.code ??
          [groups, viewpoint].find((each) => !each.ok)?.code,
      )
      return { kind: 'failed' }
    }
    if (complex.data === null) return { kind: 'not_found' }
    if (!budget.ok) console.error('임장 기록의 예산 읽기 실패:', budget.code)

    const row =
      key.groupId === null
        ? undefined
        : groups.rows.find((each) => complexKey(each) === complexKey(key))
    const groupFound = key.groupId === null || row !== undefined
    // 데이터에 없는 표시그룹으로는 새 기록을 시작하지 않음
    //   - 이미 쓴 기록은 표시그룹이 사라져도 열림
    if (visit === null && !groupFound) return { kind: 'not_found' }

    return {
      kind: 'ready',
      key,
      aptName: complex.data.apt_nm,
      sggCd: complex.data.sgg_cd,
      groupLabel: row?.groupLabel ?? null,
      groupFound,
      visit,
      stored: viewpoint.viewpoint,
      direction:
        viewpoint.viewpoint === null
          ? null
          : directionOfStored(viewpoint.viewpoint),
      contrast:
        visit === null
          ? { kind: 'none' }
          : visit.snapshot === null
            ? { kind: 'bad_snapshot' }
            : !budget.ok
              ? { kind: 'budget_failed' }
              : {
                  kind: 'ready',
                  then: visit.snapshot,
                  now: buildSnapshot({
                    now: new Date(),
                    viewpoint: visit.snapshot.viewpoint,
                    group: row ?? null,
                    budget: budget.budget,
                    policy: config.regulation.cost,
                  }),
                },
    }
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '임장 기록 화면 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return { kind: 'failed' }
  }
}
