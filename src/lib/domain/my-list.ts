import { z } from 'zod'
import { isAptSeq } from './complex-detail'
import type { Lean } from './viewpoint'

// 저장과 임장 기록이 함께 쓰는 키
//   - groupId가 null이면 표시그룹 없이 단지만 가리킴
export type ComplexKey = { aptSeq: string; groupId: string | null }

export const NEXT_ACTIONS = ['revisit', 'keep', 'drop'] as const
export type NextAction = (typeof NEXT_ACTIONS)[number]

export type SavedEntry = ComplexKey & { savedAt: string; isExample: boolean }
export type VisitEntry = ComplexKey & {
  visitId: string
  nextAction: NextAction | null
  isExample: boolean
}

// 저장 목록의 한 줄
//   - savedAt이 null이면 저장은 풀었고 임장 기록만 남은 곳
//   - 둘 다 없는 줄은 만들지 않음
//   - example은 저장이나 기록 중 하나라도 체험용으로 넣은 것일 때 true
export type MyItem = ComplexKey & {
  savedAt: string | null
  visit: { id: string; nextAction: NextAction | null } | null
  example: boolean
}

// 저장 요청의 본문
//   - 표시그룹이 실제로 있는지는 여기서 알 수 없어 받는 쪽이 따로 확인
export const savedRequestSchema = z.strictObject({
  aptSeq: z.string().refine(isAptSeq),
  groupId: z.string().min(1).max(64).nullable(),
})

// 두 키가 같은 곳인지 가리는 글자
//   - null끼리는 같은 곳으로 봄
//     - DB의 유일성 규칙(nulls not distinct)과 같은 기준
//   - 단지 번호에 |가 없어 두 칸의 경계가 섞이지 않음
export function complexKey(key: ComplexKey): string {
  return `${key.aptSeq}|${key.groupId ?? ''}`
}

// 저장과 임장 기록을 같은 곳끼리 한 줄로 합침
//   - 두 표는 서로 참조하지 않아 따로 읽은 것을 여기서 맞춤
export function mergeMyItems(
  saved: readonly SavedEntry[],
  visits: readonly VisitEntry[],
): MyItem[] {
  const items = new Map<string, MyItem>()
  for (const entry of saved) {
    items.set(complexKey(entry), {
      aptSeq: entry.aptSeq,
      groupId: entry.groupId,
      savedAt: entry.savedAt,
      visit: null,
      example: entry.isExample,
    })
  }
  for (const entry of visits) {
    const key = complexKey(entry)
    const visit = { id: entry.visitId, nextAction: entry.nextAction }
    const item = items.get(key)
    if (item === undefined) {
      items.set(key, {
        aptSeq: entry.aptSeq,
        groupId: entry.groupId,
        savedAt: null,
        visit,
        example: entry.isExample,
      })
    } else {
      item.visit = visit
      item.example = item.example || entry.isExample
    }
  }
  return [...items.values()]
}

// 관점에 따른 기본 순서
//   - 거주는 임장 기록이 있는 곳을 앞에
//   - 자산과 관점 미정은 저장한 곳을 앞에
//   - 같은 묶음 안에서는 최근에 저장한 순서
//   - 저장을 푼 곳끼리는 키의 글자 순서
//     - 읽을 때마다 순서가 바뀌지 않게 하는 기준
export function sortMyItems(
  items: readonly MyItem[],
  direction: Lean | null,
): MyItem[] {
  const front = (item: MyItem): boolean =>
    direction === 'residence' ? item.visit !== null : item.savedAt !== null
  return items.toSorted((a, b) => {
    if (front(a) !== front(b)) return front(a) ? -1 : 1
    if (a.savedAt !== b.savedAt) {
      if (a.savedAt === null) return 1
      if (b.savedAt === null) return -1
      return a.savedAt < b.savedAt ? 1 : -1
    }
    const [ka, kb] = [complexKey(a), complexKey(b)]
    return ka < kb ? -1 : ka > kb ? 1 : 0
  })
}

export type MyCounts = {
  savedCount: number
  visitCount: number
  revisitCount: number
}

export function countMyItems(items: readonly MyItem[]): MyCounts {
  return {
    savedCount: items.filter((item) => item.savedAt !== null).length,
    visitCount: items.filter((item) => item.visit !== null).length,
    revisitCount: items.filter((item) => item.visit?.nextAction === 'revisit')
      .length,
  }
}
