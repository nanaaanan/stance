import 'server-only'
import { judgeAffordability } from '@/lib/domain/affordability'
import type { CostPolicy } from '@/lib/domain/cost'
import {
  complexKey,
  countMyItems,
  mergeMyItems,
  sortMyItems,
  type MyCounts,
  type MyItem,
} from '@/lib/domain/my-list'
import {
  diagnoseViewpoint,
  resolveDirection,
  type Lean,
} from '@/lib/domain/viewpoint'
import { createPublicClient } from '@/lib/supabase/public'
import { createClient } from '@/lib/supabase/server'
import { readBudget, type ReadBudgetResult } from './budget'
import { readSavedAndVisits } from './saved'
import { getGroupsOfComplexes } from './search'
import type { ListCard } from './search-list'
import { readViewpoint } from './viewpoint'

// 저장 목록의 한 줄
//   - card가 null이면 가격을 붙일 줄을 찾지 못한 곳
//     - 저장한 표시그룹이 지금 데이터에 없는 곳
//     - 표시그룹이 있는 단지를 표시그룹 없이 저장한 곳
export type MyRow = {
  item: MyItem
  aptName: string
  sggCd: string
  card: ListCard | null
}

export type MyList =
  { ok: true; rows: MyRow[]; counts: MyCounts } | { ok: false; code: string }

export type MyViewpoint =
  // answered인데 direction이 null이면 직접 골라야 하는데 아직 고르지 않은 것
  | { ok: true; direction: Lean | null; answered: boolean }
  | { ok: false; code: string }

export type MyData = {
  budget: ReadBudgetResult
  viewpoint: MyViewpoint
  list: MyList
}

const EMPTY: MyData = {
  budget: { ok: true, budget: null },
  viewpoint: { ok: true, direction: null, answered: false },
  list: {
    ok: true,
    rows: [],
    counts: { savedCount: 0, visitCount: 0, revisitCount: 0 },
  },
}

function failed(code: string): MyData {
  return {
    budget: { ok: false, code },
    viewpoint: { ok: false, code },
    list: { ok: false, code },
  }
}

// 저장 목록 화면이 읽는 것 전부
//   - 첫 방문의 첫 요청에는 세션 쿠키가 없어 빈 값으로 읽음
//   - 세션 확인의 오류는 빈 값으로 읽지 말 것
//     - 저장한 사람에게 저장한 단지가 없다고 안내함
//   - 셋 중 하나가 실패해도 나머지는 보임
export async function loadMy(policy: CostPolicy): Promise<MyData> {
  try {
    const supabase = await createClient()
    // getSession은 토큰 서명을 검증하지 않음
    const { data, error } = await supabase.auth.getClaims()
    const userId = data?.claims.sub
    if (error) return failed('auth')
    if (!userId) return EMPTY

    const [budget, viewpoint, entries] = await Promise.all([
      readBudget(supabase, userId),
      readViewpoint(supabase, userId),
      readSavedAndVisits(supabase, userId),
    ])
    const myViewpoint: MyViewpoint = !viewpoint.ok
      ? viewpoint
      : viewpoint.viewpoint === null
        ? { ok: true, direction: null, answered: false }
        : {
            ok: true,
            answered: true,
            direction: directionOf(viewpoint.viewpoint),
          }
    if (!entries.ok) return { budget, viewpoint: myViewpoint, list: entries }

    const items = sortMyItems(
      mergeMyItems(entries.saved, entries.visits),
      myViewpoint.ok ? myViewpoint.direction : null,
    )
    const list = await attachCards(items, {
      budgetManwon:
        budget.ok && budget.budget ? budget.budget.maxPriceManwon : null,
      policy,
    })
    return { budget, viewpoint: myViewpoint, list }
  } catch (error) {
    // 오류의 메시지를 기록하지 말 것
    //   - 깨진 쿠키의 오류에는 토큰 조각이 들어 있음
    console.error(
      '저장 목록 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return failed('exception')
  }
}

function directionOf(viewpoint: {
  q1: string
  q2: string
  q3: string
  q4: string
  chosenDirection: Lean | null
}): Lean | null {
  const { chosenDirection, ...answers } = viewpoint
  const diagnosis = diagnoseViewpoint(answers)
  return diagnosis === null
    ? null
    : resolveDirection(diagnosis, chosenDirection)
}

// 줄마다 단지 이름과 가격을 붙임
//   - 단지와 가격은 공개 데이터라 쿠키 없는 클라이언트로 읽음
//   - 판정은 검색 목록과 같은 함수로 붙임
async function attachCards(
  items: MyItem[],
  input: { budgetManwon: number | null; policy: CostPolicy },
): Promise<MyList> {
  const counts = countMyItems(items)
  if (items.length === 0) return { ok: true, rows: [], counts }

  const supabase = createPublicClient()
  const aptSeqs = [...new Set(items.map((item) => item.aptSeq))]
  const [complexes, groups] = await Promise.all([
    supabase
      .from('complex')
      .select('apt_seq,apt_nm,sgg_cd')
      .in('apt_seq', aptSeqs),
    getGroupsOfComplexes(supabase, aptSeqs),
  ])
  if (complexes.error) {
    return { ok: false, code: complexes.error.code || 'no_code' }
  }
  if (!groups.ok) return groups

  const names = new Map(complexes.data.map((row) => [row.apt_seq, row]))
  const byKey = new Map(groups.rows.map((row) => [complexKey(row), row]))
  const rows: MyRow[] = []
  for (const item of items) {
    const complex = names.get(item.aptSeq)
    // 저장과 기록은 단지를 FK로 참조해 이름이 없는 줄은 나올 수 없음
    if (complex === undefined) return { ok: false, code: 'no_complex' }
    const row = byKey.get(complexKey(item))
    rows.push({
      item,
      aptName: complex.apt_nm,
      sggCd: complex.sgg_cd,
      card:
        row === undefined
          ? null
          : {
              row,
              verdict:
                input.budgetManwon === null
                  ? null
                  : judgeAffordability(
                      {
                        budgetManwon: input.budgetManwon,
                        validCount: row.validCount,
                        minPriceManwon: row.minPriceManwon,
                        maxPriceManwon: row.maxPriceManwon,
                        minAreaM2: row.minAreaM2,
                        maxAreaM2: row.maxAreaM2,
                      },
                      input.policy,
                    ),
              alternatives: null,
            },
    })
  }
  return { ok: true, rows, counts }
}
