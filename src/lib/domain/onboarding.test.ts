import { describe, expect, it } from 'vitest'
import {
  ONBOARDING_STEPS,
  TOTAL_STEPS,
  parseStep,
  stepHref,
  RESULT_HREF,
} from './onboarding'

describe('parseStep', () => {
  it('1부터 마지막 단계까지의 정수 문자열을 그 수로 읽는다', () => {
    expect(parseStep('1')).toBe(1)
    expect(parseStep('3')).toBe(3)
    expect(parseStep(String(TOTAL_STEPS))).toBe(TOTAL_STEPS)
  })

  it('범위 밖의 수는 버린다', () => {
    expect(parseStep('0')).toBeNull()
    expect(parseStep(String(TOTAL_STEPS + 1))).toBeNull()
    expect(parseStep('-1')).toBeNull()
    expect(parseStep('10')).toBeNull()
  })

  it('정수 문자열이 아닌 값은 버린다', () => {
    for (const raw of [
      '',
      ' 3',
      '3 ',
      '3.0',
      '1e0',
      '0x3',
      '03',
      'abc',
      '3a',
    ]) {
      expect(parseStep(raw), JSON.stringify(raw)).toBeNull()
    }
  })

  it('값이 없거나 같은 키가 여러번 오면 버린다', () => {
    expect(parseStep(undefined)).toBeNull()
    expect(parseStep(['2', '3'])).toBeNull()
    expect(parseStep(['2'])).toBeNull()
  })
})

describe('stepHref', () => {
  it('온보딩 경로에 단계를 붙인 주소를 만든다', () => {
    expect(stepHref(1)).toBe('/onboarding?step=1')
    expect(stepHref(TOTAL_STEPS)).toBe(`/onboarding?step=${TOTAL_STEPS}`)
  })

  it('만든 주소를 parseStep이 같은 단계로 읽는다', () => {
    for (let step = 1; step <= TOTAL_STEPS; step += 1) {
      const raw = new URL(stepHref(step), 'http://localhost').searchParams.get(
        'step',
      )
      expect(parseStep(raw ?? undefined)).toBe(step)
    }
  })
})

describe('ONBOARDING_STEPS', () => {
  it('8단계이고 id가 겹치지 않는다', () => {
    expect(TOTAL_STEPS).toBe(8)
    expect(new Set(ONBOARDING_STEPS.map((step) => step.id)).size).toBe(8)
  })
})

describe('RESULT_HREF', () => {
  it('결과 화면은 온보딩 레이아웃 아래의 주소다', () => {
    expect(RESULT_HREF).toBe('/onboarding/result')
  })
})
