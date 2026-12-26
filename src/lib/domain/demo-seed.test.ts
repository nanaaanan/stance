import { describe, expect, it } from 'vitest'
import {
  DEMO_MEMO_PREFIX,
  DEMO_SAVED_COUNT,
  DEMO_VISIT_COUNT,
  demoAnswers,
  pickDemoTargets,
} from './demo-seed'
import { visitAnswersSchema } from './visit'

const NOW = new Date('2026-12-27T03:00:00.000Z')

describe('pickDemoTargets', () => {
  it('단지가 겹치지 않게 앞에서 다섯 곳을 고른다', () => {
    const picked = pickDemoTargets([
      { aptSeq: '11110-1', groupId: '59' },
      { aptSeq: '11110-1', groupId: '84' },
      { aptSeq: '11110-2', groupId: '84' },
      { aptSeq: '11110-3', groupId: '59' },
      { aptSeq: '11110-4', groupId: '59' },
      { aptSeq: '11110-5', groupId: '59' },
      { aptSeq: '11110-6', groupId: '59' },
    ])
    expect(picked).toEqual([
      { aptSeq: '11110-1', groupId: '59' },
      { aptSeq: '11110-2', groupId: '84' },
      { aptSeq: '11110-3', groupId: '59' },
      { aptSeq: '11110-4', groupId: '59' },
      { aptSeq: '11110-5', groupId: '59' },
    ])
    expect(picked).toHaveLength(DEMO_SAVED_COUNT)
  })

  it('후보가 모자라면 있는 만큼만 고른다', () => {
    expect(
      pickDemoTargets([
        { aptSeq: '11110-1', groupId: '59' },
        { aptSeq: '11110-1', groupId: '84' },
        { aptSeq: '11110-2', groupId: '84' },
      ]),
    ).toEqual([
      { aptSeq: '11110-1', groupId: '59' },
      { aptSeq: '11110-2', groupId: '84' },
    ])
  })

  it('후보가 없으면 빈 목록이다', () => {
    expect(pickDemoTargets([])).toEqual([])
  })
})

describe('demoAnswers', () => {
  const answers = demoAnswers(NOW)

  it('서버가 받는 답의 모양을 지킨다', () => {
    expect(answers).toHaveLength(DEMO_VISIT_COUNT)
    for (const each of answers) {
      expect(visitAnswersSchema.parse(each)).toEqual(each)
    }
  })

  it('거주 둘과 자산 하나다', () => {
    expect(answers.map((each) => each.viewpoint)).toEqual([
      'residence',
      'residence',
      'asset',
    ])
  })

  it('메모가 예시임을 먼저 밝힌다', () => {
    for (const each of answers) {
      expect(each.memo?.startsWith(DEMO_MEMO_PREFIX)).toBe(true)
    }
  })

  it('메모의 첫 문장에 예시라는 말이 있다', () => {
    expect(DEMO_MEMO_PREFIX).toContain('예시')
    expect(DEMO_MEMO_PREFIX).toContain('실제 방문 내용이 아닙니다')
  })

  it('관점이 같은지의 답은 예, 답 안 함, 아니오가 하나씩이다', () => {
    expect(answers.map((each) => each.viewpointSame)).toEqual([
      true,
      null,
      false,
    ])
  })

  it('방문 시각은 넣는 날보다 앞이다', () => {
    expect(answers.map((each) => each.visitedAt)).toEqual([
      '2026-12-18T03:00:00.000Z',
      '2026-12-22T03:00:00.000Z',
      '2026-12-25T03:00:00.000Z',
    ])
  })

  it('다음 행동 셋이 하나씩 보인다', () => {
    expect(answers.map((each) => each.nextAction)).toEqual([
      'revisit',
      'keep',
      'drop',
    ])
  })
})
