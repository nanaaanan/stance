// 단지 상세의 관리정보 지표
//   - 값의 출처는 K-apt 관리정보 파일
//   - 판정 없이 값과 그 값을 만든 수만 보임

// complex_kapt_view의 한 행
export type KaptRow = {
  // 짝을 찾지 못한 단지는 null
  kaptCode: string | null
  // 같은 코드를 쓰는 단지 수
  sharedCount: number | null
  // 뷰가 값을 가렸거나 적재 전이면 null
  kaptName: string | null
  corridorType: string | null
  heatingType: string | null
  parkingCount: number | null
  households: number | null
}

export type KaptMissingCause =
  // 짝을 찾지 못했거나 관리정보에 그 코드의 행이 없음
  | 'unmatched'
  // 여러 단지가 한 코드를 나눠 써 뷰가 값을 가림
  | 'shared'

export type Parking = {
  perHousehold: number
  parkingCount: number
  households: number
}

export type ManagementInfo =
  | {
      kind: 'value'
      // 관리정보 파일의 단지 이름
      kaptName: string
      parking: Parking | null
      corridor: string | null
      heating: string | null
    }
  | { kind: 'none'; cause: KaptMissingCause }

// 세대당 주차대수
//   - 소수 둘째 자리로 반올림
//     - 정수끼리 계산할 것
//     - 205 / 200은 실수로 1.0249999라 Math.round로는 1.02
//   - 둘 중 하나라도 양의 정수가 아니면 null
//   - 분모는 주차대수와 같은 파일의 세대수
//     - 명부의 세대수와 섞으면 기준 시점과 단지 범위가 다른 두 수를 나누게 됨
export function parkingPerHousehold(
  parkingCount: number | null,
  households: number | null,
): number | null {
  if (!isCount(parkingCount) || !isCount(households)) return null
  return Math.floor((parkingCount * 200 + households) / (households * 2)) / 100
}

// null은 isSafeInteger에서 걸러짐
function isCount(value: number | null): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0
}

export function managementInfo(row: KaptRow | null): ManagementInfo {
  if (row === null || row.kaptCode === null) {
    return { kind: 'none', cause: 'unmatched' }
  }
  if ((row.sharedCount ?? 0) > 1) {
    return { kind: 'none', cause: 'shared' }
  }
  if (row.kaptName === null) return { kind: 'none', cause: 'unmatched' }
  const perHousehold = parkingPerHousehold(row.parkingCount, row.households)
  return {
    kind: 'value',
    kaptName: row.kaptName,
    parking:
      perHousehold === null
        ? null
        : {
            perHousehold,
            // perHousehold가 null이 아니면 둘 다 양의 정수
            parkingCount: row.parkingCount!,
            households: row.households!,
          },
    corridor: row.corridorType,
    heating: row.heatingType,
  }
}

// 반올림해 0이 되는 값은 0대로 적지 않음
//   - 주차장이 없다는 말로 읽힘
export function formatPerHousehold(perHousehold: number): string {
  return perHousehold < 0.01 ? '0.01대 미만' : `${perHousehold}대`
}

export const MANAGEMENT_VISIT_NOTE =
  '주차, 복도, 난방은 임장 때 직접 확인해 보세요.'

// 짝을 찾지 못한 것을 등록되지 않았다고 말하지 않음
//   - 도로명으로 잇지 못한 단지도 관리정보에는 있을 수 있음
export function managementMissing(cause: KaptMissingCause): string {
  return cause === 'shared'
    ? '여러 단지가 같은 관리 정보로 묶여 있어 이 단지의 값을 가려내지 못했습니다.'
    : '이 단지의 공동주택 관리 정보를 찾지 못했습니다.'
}
