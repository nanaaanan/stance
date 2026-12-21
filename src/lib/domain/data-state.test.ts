import { describe, expect, it } from 'vitest'
import { describeDataState, type DataState } from './data-state'

describe('describeDataState', () => {
  it.each<[DataState, string, string]>([
    [
      { kind: 'no_recent_trade', lastValidYm: '202403' },
      '시장',
      '이 평형은 최근 1년간 거래가 없었습니다. 마지막 거래는 2024.03입니다.',
    ],
    [
      { kind: 'no_management_info' },
      '데이터 출처',
      '이 단지는 공동주택 관리 정보에 등록돼 있지 않습니다.',
    ],
    [
      { kind: 'direct_excluded', count: 3 },
      '앱의 판단',
      '직거래 3건은 시세 판정에서 제외했습니다(특수관계인 거래 가능성)',
    ],
    [
      { kind: 'budget_unset' },
      '사용자',
      '예산을 설정하면 여기에 판정이 표시됩니다.',
    ],
    [
      { kind: 'households_unknown' },
      '데이터 출처',
      '세대수를 확인하지 못해 비율 대신 건수로 표시합니다.',
    ],
    [{ kind: 'cancelled' }, '시장', '이 거래는 이후 해제되었습니다.'],
    [
      { kind: 'no_renewal' },
      '시장',
      '최근 갱신 계약이 없어 보증금 변화를 계산하지 못했습니다.',
    ],
    [
      { kind: 'no_coords' },
      '데이터 출처',
      '위치를 확인하지 못해 역과 학교 거리를 계산하지 않았습니다.',
    ],
    [
      { kind: 'count_pending' },
      '제도',
      '최근 거래는 아직 신고되는 중입니다. 건수가 늘어날 수 있습니다',
    ],
  ])('%j의 책임 소재와 문장', (state, owner, message) => {
    expect(describeDataState(state)).toEqual({ owner, message })
  })

  it.each(['202401', '202412'])(
    '마지막 거래월 %s는 그대로 표기',
    (lastValidYm) => {
      expect(
        describeDataState({ kind: 'no_recent_trade', lastValidYm }).message,
      ).toContain(`${lastValidYm.slice(0, 4)}.${lastValidYm.slice(4)}`)
    },
  )

  it.each([
    null,
    '',
    '2024',
    '2024-03',
    '20240301',
    'abcdef',
    '202400',
    '202413',
  ])('마지막 거래월이 %j이면 앞 문장만', (lastValidYm) => {
    expect(
      describeDataState({ kind: 'no_recent_trade', lastValidYm }).message,
    ).toBe('이 평형은 최근 1년간 거래가 없었습니다.')
  })
})
