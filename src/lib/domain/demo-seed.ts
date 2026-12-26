import type { ComplexKey } from './my-list'
import type { VisitAnswers } from './visit'

export const DEMO_SAVED_COUNT = 5
export const DEMO_VISIT_COUNT = 3

// 예시 기록의 메모 첫 문장
//   - 화면의 배지와 따로 기록 안에도 예시임을 남김
export const DEMO_MEMO_PREFIX =
  '예시로 채운 기록입니다. 실제 방문 내용이 아닙니다.'

export type DemoCandidate = { aptSeq: string; groupId: string }

// 거래가 많은 순으로 온 후보에서 단지가 겹치지 않게 앞에서부터 고름
//   - 한 단지의 평형 여럿이 목록을 채우면 비교할 것이 없음
export function pickDemoTargets(
  candidates: readonly DemoCandidate[],
): ComplexKey[] {
  const picked: ComplexKey[] = []
  const seen = new Set<string>()
  for (const candidate of candidates) {
    if (picked.length === DEMO_SAVED_COUNT) break
    if (seen.has(candidate.aptSeq)) continue
    seen.add(candidate.aptSeq)
    picked.push({ aptSeq: candidate.aptSeq, groupId: candidate.groupId })
  }
  return picked
}

const DAY_MS = 24 * 60 * 60 * 1000

function daysBefore(now: Date, days: number): string {
  return new Date(now.getTime() - days * DAY_MS).toISOString()
}

// 예시 기록의 답
//   - 기록의 관점은 사용자의 관점을 따르지 않음
//     - 관점을 정하지 않은 사람도 두 관점의 항목을 볼 수 있어야 함
//   - 둘째 기록은 몇 칸을 비워 답하지 않은 항목의 모양을 보임
export function demoAnswers(now: Date): VisitAnswers[] {
  return [
    {
      viewpoint: 'residence',
      visitedAt: daysBefore(now, 9),
      weather: 'clear',
      floor: 12,
      lightLevel: 'bright',
      facing: 'se',
      noiseLevel: 'normal',
      noiseSource: '단지 앞 도로',
      slope: 'flat',
      memo: `${DEMO_MEMO_PREFIX} 오후에 거실로 해가 깊이 들어왔고 주차장 진입로가 넓었다.`,
      nextAction: 'revisit',
      viewpointSame: true,
    },
    {
      viewpoint: 'residence',
      visitedAt: daysBefore(now, 5),
      weather: 'cloudy',
      floor: null,
      lightLevel: 'normal',
      facing: null,
      noiseLevel: 'loud',
      noiseSource: '옆 공사장',
      slope: 'gentle',
      memo: `${DEMO_MEMO_PREFIX} 흐린 날이라 채광은 맑은 날 다시 봐야 한다.`,
      nextAction: 'keep',
      viewpointSame: null,
    },
    {
      viewpoint: 'asset',
      visitedAt: daysBefore(now, 2),
      weather: 'rain',
      floor: 7,
      jeonseListingCount: 14,
      jeonseAgentCount: 3,
      negoManwon: 2000,
      stressAnswer: 'tight',
      memo: `${DEMO_MEMO_PREFIX} 중개사무소 세 곳이 말한 전세 매물 수가 서로 달랐다.`,
      nextAction: 'drop',
      viewpointSame: false,
    },
  ]
}
