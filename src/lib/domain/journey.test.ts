import { describe, expect, it } from 'vitest'
import { journey } from '../config'
import { STANCE_STEP_KEYS, locateJourney, type JourneyState } from './journey'

const start: JourneyState = {
  viewpointDecided: false,
  budgetSaved: false,
  savedComplexCount: 0,
  visitCount: 0,
}

describe('STANCE_STEP_KEYS', () => {
  it('설정 파일의 앱 구간과 이름, 순서가 같다', () => {
    expect(
      journey.steps.filter((step) => step.byStance).map((step) => step.key),
    ).toEqual([...STANCE_STEP_KEYS])
  })
})

describe('locateJourney', () => {
  it.each([
    ['아무것도 정하지 않음', {}, 'viewpoint', [false, false, false, false]],
    [
      '관점만 정함',
      { viewpointDecided: true },
      'budget',
      [true, false, false, false],
    ],
    [
      '관점과 예산을 정함',
      { viewpointDecided: true, budgetSaved: true },
      'search',
      [true, true, false, false],
    ],
    [
      '단지를 하나 저장함',
      { viewpointDecided: true, budgetSaved: true, savedComplexCount: 1 },
      'visit',
      [true, true, true, false],
    ],
    [
      '임장 기록이 있음',
      {
        viewpointDecided: true,
        budgetSaved: true,
        savedComplexCount: 3,
        visitCount: 1,
      },
      null,
      [true, true, true, true],
    ],
    [
      '예산은 정했고 관점은 아직 고르지 않음',
      { budgetSaved: true },
      'viewpoint',
      [false, true, false, false],
    ],
    [
      '온보딩 없이 단지를 저장함',
      { savedComplexCount: 2 },
      'viewpoint',
      [false, false, true, false],
    ],
    [
      '저장한 단지를 지웠지만 임장 기록은 남음',
      { viewpointDecided: true, budgetSaved: true, visitCount: 2 },
      null,
      [true, true, true, true],
    ],
    [
      '관점만 빠지고 나머지는 다 지남',
      { budgetSaved: true, savedComplexCount: 1, visitCount: 1 },
      'viewpoint',
      [false, true, true, true],
    ],
  ] as const)('%s', (_name, patch, current, done) => {
    const position = locateJourney({ ...start, ...patch })
    expect(position.current).toBe(current)
    expect(STANCE_STEP_KEYS.map((key) => position.done[key])).toEqual(done)
  })

  it.each([
    ['savedComplexCount', -1],
    ['savedComplexCount', 1.5],
    ['savedComplexCount', Number.NaN],
    ['visitCount', -1],
    ['visitCount', 0.5],
    ['visitCount', Number.POSITIVE_INFINITY],
  ] as const)('%s가 %d이면 오류', (name, value) => {
    expect(() => locateJourney({ ...start, [name]: value })).toThrow(
      new RangeError(`${name}은 0 이상의 정수여야 함: ${value}`),
    )
  })
})
