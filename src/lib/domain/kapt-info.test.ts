import { describe, expect, it } from 'vitest'
import {
  formatPerHousehold,
  MANAGEMENT_VISIT_NOTE,
  managementInfo,
  managementMissing,
  parkingPerHousehold,
  type KaptRow,
} from './kapt-info'

function row(over: Partial<KaptRow> = {}): KaptRow {
  return {
    kaptCode: 'A10020001',
    sharedCount: 1,
    kaptName: '첫단지',
    corridorType: '계단식',
    heatingType: '개별난방',
    parkingCount: 480,
    households: 390,
    ...over,
  }
}

describe('parkingPerHousehold', () => {
  it('주차대수를 세대수로 나눠 소수 둘째 자리로 반올림', () => {
    expect(parkingPerHousehold(480, 390)).toBe(1.23)
    expect(parkingPerHousehold(100, 100)).toBe(1)
    expect(parkingPerHousehold(1, 3)).toBe(0.33)
    expect(parkingPerHousehold(2, 3)).toBe(0.67)
    expect(parkingPerHousehold(1, 8)).toBe(0.13)
  })

  it('셋째 자리가 5면 올림', () => {
    expect(parkingPerHousehold(205, 200)).toBe(1.03)
    expect(parkingPerHousehold(207, 200)).toBe(1.04)
    expect(parkingPerHousehold(201, 200)).toBe(1.01)
    expect(parkingPerHousehold(1, 200)).toBe(0.01)
    expect(parkingPerHousehold(1, 201)).toBe(0)
  })

  it('둘 중 하나가 없으면 null', () => {
    expect(parkingPerHousehold(null, 390)).toBeNull()
    expect(parkingPerHousehold(480, null)).toBeNull()
  })

  it('양의 정수가 아니면 null', () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(parkingPerHousehold(bad, 390)).toBeNull()
      expect(parkingPerHousehold(480, bad)).toBeNull()
    }
  })
})

describe('managementInfo', () => {
  it('값이 다 있으면 그대로', () => {
    expect(managementInfo(row())).toEqual({
      kind: 'value',
      kaptName: '첫단지',
      parking: { perHousehold: 1.23, parkingCount: 480, households: 390 },
      corridor: '계단식',
      heating: '개별난방',
    })
  })

  it('주차대수나 세대수가 없으면 주차만 비움', () => {
    for (const over of [{ parkingCount: null }, { households: null }]) {
      const info = managementInfo(row(over))
      expect(info).toMatchObject({
        kind: 'value',
        parking: null,
        corridor: '계단식',
        heating: '개별난방',
      })
    }
  })

  it('복도와 난방이 없으면 그 칸만 비움', () => {
    expect(
      managementInfo(row({ corridorType: null, heatingType: null })),
    ).toMatchObject({ kind: 'value', corridor: null, heating: null })
  })

  it('행이 없거나 코드가 없으면 찾지 못한 것', () => {
    expect(managementInfo(null)).toEqual({ kind: 'none', cause: 'unmatched' })
    expect(
      managementInfo(
        row({ kaptCode: null, sharedCount: null, kaptName: null }),
      ),
    ).toEqual({ kind: 'none', cause: 'unmatched' })
  })

  it('코드가 없으면 값이 와도 보이지 않음', () => {
    expect(managementInfo(row({ kaptCode: null }))).toEqual({
      kind: 'none',
      cause: 'unmatched',
    })
  })

  it('코드는 있는데 관리정보 행이 없으면 찾지 못한 것', () => {
    expect(managementInfo(row({ kaptName: null }))).toEqual({
      kind: 'none',
      cause: 'unmatched',
    })
  })

  it('여러 단지가 코드를 나눠 쓰면 가린 것', () => {
    expect(managementInfo(row({ sharedCount: 2, kaptName: null }))).toEqual({
      kind: 'none',
      cause: 'shared',
    })
    // 뷰가 값을 가리지 않고 넘겨도 보이지 않음
    expect(managementInfo(row({ sharedCount: 3 }))).toEqual({
      kind: 'none',
      cause: 'shared',
    })
  })

  it('단지 수를 모르면 한 단지로 봄', () => {
    expect(managementInfo(row({ sharedCount: null }))).toMatchObject({
      kind: 'value',
    })
  })
})

describe('formatPerHousehold', () => {
  it('소수점 아래의 0은 적지 않음', () => {
    expect(formatPerHousehold(1.23)).toBe('1.23대')
    expect(formatPerHousehold(1.2)).toBe('1.2대')
    expect(formatPerHousehold(1)).toBe('1대')
    expect(formatPerHousehold(0.01)).toBe('0.01대')
  })

  it('반올림해 0이 된 값은 0대로 적지 않음', () => {
    expect(formatPerHousehold(0)).toBe('0.01대 미만')
  })
})

describe('managementMissing', () => {
  it('찾지 못한 것과 가린 것을 다른 문장으로', () => {
    expect(managementMissing('unmatched')).toBe(
      '이 단지의 공동주택 관리 정보를 찾지 못했습니다.',
    )
    expect(managementMissing('shared')).toBe(
      '여러 단지가 같은 관리 정보로 묶여 있어 이 단지의 값을 가려내지 못했습니다.',
    )
  })

  it('없는 값은 임장 때 확인하도록 안내', () => {
    expect(MANAGEMENT_VISIT_NOTE).toBe(
      '주차, 복도, 난방은 임장 때 직접 확인해 보세요.',
    )
  })
})
