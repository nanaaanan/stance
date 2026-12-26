import { describe, expect, it } from 'vitest'
import { TOTAL_STEPS } from './onboarding'
import type { OnboardingDraft } from './onboarding-draft'
import {
  reconcileViewpoint,
  sameViewpoint,
  storedFromDraft,
  storedViewpointSchema,
  type StoredViewpoint,
} from './viewpoint-sync'

const stored: StoredViewpoint = {
  q1: 'yes',
  q2: 'within',
  q3: 'fine',
  q4: 'pictured',
  chosenDirection: null,
}

function draftOf(
  viewpoint: Partial<OnboardingDraft['viewpoint']> = {},
  rest: Partial<Omit<OnboardingDraft, 'viewpoint'>> = {},
): OnboardingDraft {
  return {
    step: 3,
    chosenDirection: null,
    ...rest,
    viewpoint: {
      q1: 'yes',
      q2: 'within',
      q3: 'fine',
      q4: 'pictured',
      ...viewpoint,
    },
  }
}

describe('storedViewpointSchema', () => {
  it.each([null, 'residence', 'asset'])(
    '네 답과 고른 관점 %s를 받는다',
    (chosenDirection) => {
      expect(
        storedViewpointSchema.safeParse({ ...stored, chosenDirection }).success,
      ).toBe(true)
    },
  )

  it.each([
    ['답이 빠짐', { ...stored, q4: undefined }],
    ['목록에 없는 답', { ...stored, q1: 'maybe' }],
    ['목록에 없는 관점', { ...stored, chosenDirection: 'both' }],
    [
      '고른 관점 칸이 빠짐',
      { q1: 'yes', q2: 'within', q3: 'fine', q4: 'pictured' },
    ],
    ['모르는 칸이 섞임', { ...stored, userId: 'x' }],
  ])('%s은 거절한다', (_name, body) => {
    expect(storedViewpointSchema.safeParse(body).success).toBe(false)
  })
})

describe('storedFromDraft', () => {
  it('보존값이 없으면 null', () => {
    expect(storedFromDraft(null)).toBeNull()
  })

  it.each(['q1', 'q2', 'q3', 'q4'] as const)('%s가 비면 null', (id) => {
    expect(storedFromDraft(draftOf({ [id]: null }))).toBeNull()
  })

  it('다 찬 답은 고른 관점과 함께 꺼낸다', () => {
    expect(storedFromDraft(draftOf({}, { chosenDirection: 'asset' }))).toEqual({
      ...stored,
      chosenDirection: 'asset',
    })
  })
})

describe('sameViewpoint', () => {
  it('다섯 칸이 같으면 같다', () => {
    expect(sameViewpoint(stored, { ...stored })).toBe(true)
  })

  it.each([
    ['q1', { q1: 'no' }],
    ['q2', { q2: 'limit' }],
    ['q3', { q3: 'not_fine' }],
    ['q4', { q4: 'not_yet' }],
    ['chosenDirection', { chosenDirection: 'residence' }],
  ] as const)('%s가 다르면 다르다', (_name, change) => {
    expect(sameViewpoint(stored, { ...stored, ...change })).toBe(false)
  })
})

describe('reconcileViewpoint', () => {
  it('양쪽 다 없으면 아무것도 하지 않는다', () => {
    expect(reconcileViewpoint(null, null)).toEqual({ kind: 'none' })
  })

  it('서버에 없고 브라우저의 답이 덜 찼으면 아무것도 하지 않는다', () => {
    expect(reconcileViewpoint(draftOf({ q4: null }), null)).toEqual({
      kind: 'none',
    })
  })

  it('서버에 없고 브라우저의 답이 다 찼으면 올린다', () => {
    expect(reconcileViewpoint(draftOf(), null)).toEqual({
      kind: 'upload',
      viewpoint: stored,
    })
  })

  it('양쪽이 같으면 아무것도 하지 않는다', () => {
    expect(reconcileViewpoint(draftOf(), stored)).toEqual({ kind: 'none' })
  })

  it('양쪽이 다르면 서버를 따르고 보던 단계는 둔다', () => {
    const server: StoredViewpoint = { ...stored, chosenDirection: 'asset' }
    expect(reconcileViewpoint(draftOf(), server)).toEqual({
      kind: 'adopt',
      draft: {
        step: 3,
        viewpoint: { q1: 'yes', q2: 'within', q3: 'fine', q4: 'pictured' },
        chosenDirection: 'asset',
      },
    })
  })

  it('브라우저의 답이 덜 찼어도 서버에 있으면 서버를 따른다', () => {
    const action = reconcileViewpoint(draftOf({ q2: null }), stored)
    expect(action.kind).toBe('adopt')
  })

  it('브라우저가 비었으면 서버 값을 마지막 단계로 받는다', () => {
    expect(reconcileViewpoint(null, stored)).toEqual({
      kind: 'adopt',
      draft: {
        step: TOTAL_STEPS,
        viewpoint: { q1: 'yes', q2: 'within', q3: 'fine', q4: 'pictured' },
        chosenDirection: null,
      },
    })
  })
})
