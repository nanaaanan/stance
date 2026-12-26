import 'server-only'
import { config } from '@/lib/config'
import { complexKey } from '@/lib/domain/my-list'
import type { StoredViewpoint } from '@/lib/domain/viewpoint-sync'
import { buildSnapshot, type VisitSnapshot } from '@/lib/domain/visit'
import { createPublicClient } from '@/lib/supabase/public'
import { createClient } from '@/lib/supabase/server'
import { readBudget } from './budget'
import { getGroupsOfComplexes } from './search'
import { readViewpoint } from './viewpoint'
import { readVisits, type VisitRecord } from './visit'

export type CompareItem = {
  visit: VisitRecord
  aptName: string
  sggCd: string
  // 표시그룹의 대표 면적
  groupLabel: number | null
  households: number | null
  now: VisitSnapshot
}

export type CompareScreen =
  | { kind: 'failed' }
  | { kind: 'not_found' }
  | {
      kind: 'ready'
      items: CompareItem[]
      // 서버에 올라온 온보딩 답
      stored: StoredViewpoint | null
      // 예산을 읽지 못해도 기록은 나란히 보임
      budgetFailed: boolean
    }

// 비교 화면이 읽는 것 전부
//   - 세션이 없거나 고른 기록 중 하나라도 내 것이 아니면 not_found
//   - 세션 확인의 오류는 없는 것으로 읽지 말 것
//     - 기록을 쓴 사람에게 기록이 없다고 안내함
export async function loadCompareScreen(
  visitIds: readonly string[],
): Promise<CompareScreen> {
  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error) return { kind: 'failed' }
    if (!userId) return { kind: 'not_found' }

    const read = await readVisits(supabase, userId, visitIds)
    if (!read.ok) {
      console.error('비교할 임장 기록 읽기 실패:', read.code)
      return { kind: 'failed' }
    }
    if (read.visits === null) return { kind: 'not_found' }
    const visits = read.visits

    // 단지, 가격, 세대수는 공개 데이터라 쿠키 없는 클라이언트로 읽음
    const publicClient = createPublicClient()
    const aptSeqs = [...new Set(visits.map((visit) => visit.aptSeq))]
    const [complexes, registry, groups, viewpoint, budget] = await Promise.all([
      publicClient
        .from('complex')
        .select('apt_seq,apt_nm,sgg_cd')
        .in('apt_seq', aptSeqs),
      // 세대수는 뷰에서만 읽을 것
      //   - 뷰가 명부를 나눠 쓰는 단지의 세대수를 가림
      publicClient
        .from('complex_registry_view')
        .select('apt_seq,households')
        .in('apt_seq', aptSeqs),
      getGroupsOfComplexes(publicClient, aptSeqs),
      readViewpoint(supabase, userId),
      readBudget(supabase, userId),
    ])
    if (complexes.error || registry.error || !groups.ok || !viewpoint.ok) {
      console.error(
        '비교 화면 읽기 실패:',
        complexes.error?.code ??
          registry.error?.code ??
          [groups, viewpoint].find((each) => !each.ok)?.code,
      )
      return { kind: 'failed' }
    }
    if (!budget.ok) console.error('비교 화면의 예산 읽기 실패:', budget.code)

    const names = new Map(complexes.data.map((row) => [row.apt_seq, row]))
    const households = new Map(
      registry.data.map((row) => [row.apt_seq, row.households]),
    )
    const byKey = new Map(groups.rows.map((row) => [complexKey(row), row]))
    const now = new Date()
    const items: CompareItem[] = []
    for (const visit of visits) {
      const complex = names.get(visit.aptSeq)
      // 기록은 단지를 FK로 참조해 이름이 없는 줄은 나올 수 없음
      if (complex === undefined) return { kind: 'failed' }
      const row =
        visit.groupId === null ? undefined : byKey.get(complexKey(visit))
      items.push({
        visit,
        aptName: complex.apt_nm,
        sggCd: complex.sgg_cd,
        groupLabel: row?.groupLabel ?? null,
        households: households.get(visit.aptSeq) ?? null,
        now: buildSnapshot({
          now,
          viewpoint: visit.answers.viewpoint,
          group: row ?? null,
          budget: budget.ok ? budget.budget : null,
          policy: config.regulation.cost,
        }),
      })
    }
    return {
      kind: 'ready',
      items,
      stored: viewpoint.viewpoint,
      budgetFailed: !budget.ok,
    }
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '비교 화면 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return { kind: 'failed' }
  }
}
