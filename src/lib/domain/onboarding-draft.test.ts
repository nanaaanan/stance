import { describe, expect, it } from 'vitest'
import {
  DRAFT_STORAGE_KEY,
  firstIncompleteStep,
  parseDraft,
  savedViewpoint,
  withDirection,
  serializeDraft,
  type OnboardingDraft,
  type OnboardingProgress,
} from './onboarding-draft'

const full: OnboardingDraft = {
  step: 6,
  viewpoint: { q1: 'yes', q2: 'limit', q3: 'unsure', q4: 'not_yet' },
  chosenDirection: null,
}

const stored = (value: unknown) => JSON.stringify(value)

describe('serializeDraft와 parseDraft', () => {
  it('저장한 답을 같은 값으로 다시 읽는다', () => {
    expect(parseDraft(serializeDraft(full))).toEqual(full)
  })

  it('일부만 답한 것도 그대로 읽는다', () => {
    const partial: OnboardingDraft = {
      step: 2,
      viewpoint: { q1: 'no', q2: null, q3: null, q4: null },
      chosenDirection: null,
    }
    expect(parseDraft(serializeDraft(partial))).toEqual(partial)
  })

  it.each(['residence', 'asset'] as const)(
    '직접 고른 관점 %s도 그대로 읽는다',
    (chosenDirection) => {
      const chosen: OnboardingDraft = { ...full, chosenDirection }
      expect(parseDraft(serializeDraft(chosen))).toEqual(chosen)
    },
  )

  it('저장하는 글자는 버전, 단계, 관점 답, 고른 관점뿐이다', () => {
    expect(JSON.parse(serializeDraft(full))).toEqual({
      version: 2,
      step: 6,
      viewpoint: full.viewpoint,
      chosenDirection: null,
    })
  })

  it('관점 답이 아닌 값이 섞여 들어와도 저장하지 않는다', () => {
    const withBudget = {
      ...full,
      budget: { income: '8500' },
      viewpoint: { ...full.viewpoint, income: '8500' },
    } as OnboardingDraft
    const text = serializeDraft(withBudget)
    expect(text).not.toContain('8500')
    expect(text).not.toContain('income')
  })

  it('저장소 키는 앱 이름으로 시작한다', () => {
    expect(DRAFT_STORAGE_KEY).toBe('stance.onboarding.draft')
  })
})

describe('parseDraft가 버리는 값', () => {
  const base = {
    version: 2,
    step: 3,
    viewpoint: full.viewpoint,
    chosenDirection: null,
  }

  it.each([
    ['없음', null],
    ['빈 글자', ''],
    ['JSON이 아닌 글자', '{version:1'],
    ['null', 'null'],
    ['배열', '[]'],
    ['옛 버전', stored({ ...base, version: 1 })],
    ['버전 없음', stored({ ...base, version: undefined })],
    ['단계 0', stored({ ...base, step: 0 })],
    ['단계 9', stored({ ...base, step: 9 })],
    ['소수 단계', stored({ ...base, step: 2.5 })],
    ['글자 단계', stored({ ...base, step: '3' })],
    ['단계 없음', stored({ ...base, step: undefined })],
    ['관점 답 없음', stored({ ...base, viewpoint: undefined })],
    ['고른 관점 칸 없음', stored({ ...base, chosenDirection: undefined })],
    ['목록에 없는 관점', stored({ ...base, chosenDirection: 'undecided' })],
    [
      '목록에 없는 답',
      stored({ ...base, viewpoint: { ...full.viewpoint, q1: 'maybe' } }),
    ],
    [
      '다른 문항의 답',
      stored({ ...base, viewpoint: { ...full.viewpoint, q4: 'unsure' } }),
    ],
    [
      '문항 하나 빠짐',
      stored({ ...base, viewpoint: { q1: 'yes', q2: 'limit', q3: 'fine' } }),
    ],
    [
      '모르는 문항',
      stored({ ...base, viewpoint: { ...full.viewpoint, q5: '32000' } }),
    ],
    ['모르는 칸', stored({ ...base, budget: { cash: '32000' } })],
    [
      '답이 하나도 없음',
      stored({
        ...base,
        viewpoint: { q1: null, q2: null, q3: null, q4: null },
      }),
    ],
  ])('%s', (_name, raw) => {
    expect(parseDraft(raw)).toBeNull()
  })

  it.each([1, 8])('단계 %d 은 받는다', (step) => {
    expect(parseDraft(stored({ ...base, step }))?.step).toBe(step)
  })

  it('답이 하나만 있어도 받는다', () => {
    const viewpoint = { q1: null, q2: null, q3: null, q4: 'pictured' }
    expect(parseDraft(stored({ ...base, viewpoint }))?.viewpoint).toEqual(
      viewpoint,
    )
  })
})

describe('firstIncompleteStep', () => {
  const done: OnboardingProgress = {
    viewpoint: { q1: 'yes', q2: 'within', q3: 'fine', q4: 'not_yet' },
    budget: {
      cash: '32000',
      income: '8500',
      existingDebt: '0',
    },
  }
  const withViewpoint = (patch: Partial<OnboardingProgress['viewpoint']>) => ({
    ...done,
    viewpoint: { ...done.viewpoint, ...patch },
  })
  const withBudget = (patch: Partial<OnboardingProgress['budget']>) => ({
    ...done,
    budget: { ...done.budget, ...patch },
  })

  it.each([
    ['q1이 빔', withViewpoint({ q1: null }), 1],
    ['q2가 빔', withViewpoint({ q2: null }), 2],
    ['q3이 빔', withViewpoint({ q3: null }), 3],
    ['q4가 빔', withViewpoint({ q4: null }), 4],
    ['현금이 빔', withBudget({ cash: '' }), 5],
    ['현금이 숫자가 아님', withBudget({ cash: '3.2' }), 5],
    ['소득이 빔', withBudget({ income: '' }), 6],
    ['대출 상환액이 너무 큼', withBudget({ existingDebt: '320000000' }), 7],
    ['앞 7개를 전부 답함', done, 8],
  ])('%s -> %d단계', (_name, progress, step) => {
    expect(firstIncompleteStep(progress)).toBe(step)
  })

  it('빈 곳이 여럿이면 가장 앞 단계', () => {
    expect(
      firstIncompleteStep({
        viewpoint: { q1: 'yes', q2: null, q3: 'fine', q4: null },
        budget: { cash: '', income: '', existingDebt: '0' },
      }),
    ).toBe(2)
  })

  it('처음 상태는 1단계', () => {
    expect(
      firstIncompleteStep({
        viewpoint: { q1: null, q2: null, q3: null, q4: null },
        budget: { cash: '', income: '', existingDebt: '0' },
      }),
    ).toBe(1)
  })
})

describe('savedViewpoint', () => {
  const answers = {
    q1: 'yes',
    q2: 'within',
    q3: 'fine',
    q4: 'not_yet',
  } as const
  const draft = { step: 8, viewpoint: answers, chosenDirection: null }

  it('보존한 답이 없으면 none', () => {
    expect(savedViewpoint(null)).toEqual({ kind: 'none' })
  })

  it('답이 다 차지 않았으면 none', () => {
    expect(
      savedViewpoint({ ...draft, viewpoint: { ...answers, q4: null } }),
    ).toEqual({ kind: 'none' })
  })

  it('답이 다 차지 않았으면 직접 고른 값이 있어도 none', () => {
    expect(
      savedViewpoint({
        step: 3,
        viewpoint: { ...answers, q3: null },
        chosenDirection: 'asset',
      }),
    ).toEqual({ kind: 'none' })
  })

  it('진단이 한쪽으로 나오면 그 관점', () => {
    expect(savedViewpoint(draft)).toEqual({
      kind: 'set',
      direction: 'residence',
    })
  })

  it('직접 고른 관점이 진단보다 먼저', () => {
    expect(savedViewpoint({ ...draft, chosenDirection: 'asset' })).toEqual({
      kind: 'set',
      direction: 'asset',
    })
  })

  it('직접 골라야 하는 조합인데 고르지 않았으면 choose', () => {
    const unsure = {
      ...draft,
      viewpoint: { ...answers, q1: 'unsure' as const },
    }
    expect(savedViewpoint(unsure)).toEqual({ kind: 'choose' })
    expect(savedViewpoint({ ...unsure, chosenDirection: 'residence' })).toEqual(
      {
        kind: 'set',
        direction: 'residence',
      },
    )
  })
})

describe('withDirection', () => {
  it('직접 고른 관점만 바꾸고 답과 단계는 그대로', () => {
    const draft = {
      step: 8,
      viewpoint: {
        q1: 'yes',
        q2: 'within',
        q3: 'fine',
        q4: 'not_yet',
      } as const,
      chosenDirection: null,
    }
    expect(withDirection(draft, 'asset')).toEqual({
      ...draft,
      chosenDirection: 'asset',
    })
    expect(draft.chosenDirection).toBeNull()
  })
})
