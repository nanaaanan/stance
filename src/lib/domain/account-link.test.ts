import { describe, expect, it } from 'vitest'
import { afterLinkAttempt, hashNonce, newNonce } from './account-link'

describe('afterLinkAttempt', () => {
  it('오류가 없으면 이은 것이다', () => {
    expect(afterLinkAttempt(null, 3, 1)).toBe('linked')
    expect(afterLinkAttempt(null, null, null)).toBe('linked')
  })

  it('이미 쓰인 구글 계정이고 이 기기에 적은 것이 없으면 묻지 않고 갈아탄다', () => {
    expect(afterLinkAttempt('identity_already_exists', 0, 0)).toBe('switch')
  })

  it.each([
    ['저장이 있음', 2, 0],
    ['기록이 있음', 0, 1],
    ['저장 수를 읽지 못함', null, 0],
    ['기록 수를 읽지 못함', 0, null],
  ])(
    '이미 쓰인 구글 계정이고 %s: 갈아타기 전에 묻는다',
    (_name, saved, visits) => {
      expect(afterLinkAttempt('identity_already_exists', saved, visits)).toBe(
        'confirm',
      )
    },
  )

  it('다른 오류는 실패다', () => {
    expect(afterLinkAttempt('unexpected_failure', 0, 0)).toBe('failed')
    expect(afterLinkAttempt('', 0, 0)).toBe('failed')
  })
})

describe('nonce', () => {
  it('SHA-256을 소문자 16진수로 낸다', async () => {
    expect(await hashNonce('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('부를 때마다 다른 값을 낸다', () => {
    const first = newNonce()
    expect(first.length).toBeGreaterThanOrEqual(43)
    expect(newNonce()).not.toBe(first)
  })
})
