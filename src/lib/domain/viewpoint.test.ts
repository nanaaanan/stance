import { describe, expect, it } from 'vitest'
import {
  VIEWPOINT_OPTIONS,
  diagnoseViewpoint,
  isViewpointQuestionId,
  viewpointAnswersSchema,
  type ViewpointAnswers,
} from './viewpoint'

describe('diagnoseViewpoint', () => {
  it.each([
    ['yes', 'within', 'fine', 'not_yet', 'residence', 0, false],
    ['yes', 'limit', 'fine', 'not_yet', 'residence', 1, false],
    ['yes', 'limit', 'not_fine', 'not_yet', 'residence', 2, true],
    ['yes', 'within', 'fine', 'pictured', 'residence', 1, false],
    ['yes', 'limit', 'not_fine', 'pictured', 'residence', 3, true],
    ['yes', 'unsure', 'unsure', 'not_yet', 'residence', 0, false],
    ['no', 'within', 'fine', 'pictured', 'asset', 2, true],
    ['no', 'limit', 'not_fine', 'not_yet', 'asset', 0, false],
    ['no', 'within', 'unsure', 'not_yet', 'asset', 1, false],
    ['unsure', 'limit', 'not_fine', 'pictured', 'undecided', 0, true],
    ['unsure', 'within', 'fine', 'not_yet', 'undecided', 0, true],
  ] as const)(
    '%s, %s, %s, %s -> %s, 반대 %i, 직접 고르기 %s',
    (q1, q2, q3, q4, direction, opposingCount, needsManualChoice) => {
      expect(diagnoseViewpoint({ q1, q2, q3, q4 })).toEqual({
        direction,
        opposingCount,
        needsManualChoice,
      })
    },
  )

  // 판정 함수와 다른 방법으로 센 기대값
  //   - 답마다 반대인 방향을 표로 적어 두고 그 수만 셈
  const OPPOSES: Record<string, 'residence' | 'asset' | undefined> = {
    'q2:within': 'asset',
    'q2:limit': 'residence',
    'q3:fine': 'asset',
    'q3:not_fine': 'residence',
    'q4:pictured': 'residence',
  }

  it('54개 조합 전부가 표로 센 값과 같다', () => {
    const manualByDirection = { residence: 0, asset: 0, undecided: 0 }
    let total = 0
    for (const q1 of viewpointAnswersSchema.shape.q1.options) {
      for (const q2 of viewpointAnswersSchema.shape.q2.options) {
        for (const q3 of viewpointAnswersSchema.shape.q3.options) {
          for (const q4 of viewpointAnswersSchema.shape.q4.options) {
            total += 1
            const direction =
              q1 === 'yes' ? 'residence' : q1 === 'no' ? 'asset' : 'undecided'
            const opposing =
              direction === 'undecided'
                ? 0
                : [`q2:${q2}`, `q3:${q3}`, `q4:${q4}`].filter(
                    (key) => OPPOSES[key] === direction,
                  ).length
            const manual = direction === 'undecided' || opposing >= 2
            expect(diagnoseViewpoint({ q1, q2, q3, q4 })).toEqual({
              direction,
              opposingCount: opposing,
              needsManualChoice: manual,
            })
            if (manual) {
              manualByDirection[direction] += 1
            }
          }
        }
      }
    }
    expect(total).toBe(54)
    expect(manualByDirection).toEqual({ residence: 6, asset: 2, undecided: 18 })
  })

  const complete: ViewpointAnswers = {
    q1: 'yes',
    q2: 'within',
    q3: 'fine',
    q4: 'not_yet',
  }

  it.each(['q1', 'q2', 'q3', 'q4'] as const)(
    '%s가 빠지거나 비었으면 null',
    (questionId) => {
      const rest: Partial<ViewpointAnswers> = { ...complete }
      delete rest[questionId]
      expect(diagnoseViewpoint(rest)).toBeNull()
      expect(diagnoseViewpoint({ ...complete, [questionId]: null })).toBeNull()
      expect(diagnoseViewpoint({ ...complete, [questionId]: '' })).toBeNull()
    },
  )

  it('목록에 없는 답이나 다른 문항의 답이 섞이면 null', () => {
    expect(diagnoseViewpoint({ ...complete, q2: 'maybe' })).toBeNull()
    expect(diagnoseViewpoint({ ...complete, q4: 'unsure' })).toBeNull()
    expect(diagnoseViewpoint({ ...complete, q1: 'fine' })).toBeNull()
    expect(diagnoseViewpoint(null)).toBeNull()
    expect(diagnoseViewpoint(undefined)).toBeNull()
  })
})

describe('VIEWPOINT_OPTIONS', () => {
  it('선택지 id가 완성본 스키마의 값과 같다', () => {
    for (const questionId of ['q1', 'q2', 'q3', 'q4'] as const) {
      expect(VIEWPOINT_OPTIONS[questionId].map((option) => option.id)).toEqual(
        viewpointAnswersSchema.shape[questionId].options,
      )
    }
  })

  it('문항마다 선택지 문장이 비어 있지 않고 서로 다르다', () => {
    for (const options of Object.values(VIEWPOINT_OPTIONS)) {
      const labels = options.map((option) => option.label.trim())
      expect(labels.every((label) => label.length > 0)).toBe(true)
      expect(new Set(labels).size).toBe(labels.length)
    }
  })

  it('관점 문항의 id만 알아본다', () => {
    expect(isViewpointQuestionId('q1')).toBe(true)
    expect(isViewpointQuestionId('q4')).toBe(true)
    expect(isViewpointQuestionId('q5')).toBe(false)
    expect(isViewpointQuestionId('toString')).toBe(false)
  })
})
