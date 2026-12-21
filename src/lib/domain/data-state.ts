// 값이 비는 이유를 누구 쪽 사정인지와 함께 알리는 문장
//   - 이유 없이 비워 두면 앱이 고장난 것으로 읽힘
//   - 문장을 화면마다 다시 쓰지 않도록 여기 한 곳에 둠

export type DataStateOwner =
  '시장' | '데이터 출처' | '제도' | '앱의 판단' | '사용자'

export type DataState =
  // lastValidYm은 전 기간의 마지막 유효 거래월 (YYYYMM)
  | { kind: 'no_recent_trade'; lastValidYm: string | null }
  | { kind: 'no_management_info' }
  | { kind: 'direct_excluded'; count: number }
  | { kind: 'budget_unset' }
  | { kind: 'households_unknown' }
  | { kind: 'cancelled' }
  | { kind: 'no_renewal' }
  | { kind: 'no_coords' }
  | { kind: 'count_pending' }

export type DataStateText = {
  owner: DataStateOwner
  message: string
}

function formatYm(ym: string | null): string | null {
  const parts = /^(\d{4})(0[1-9]|1[0-2])$/.exec(ym ?? '')
  return parts ? `${parts[1]}.${parts[2]}` : null
}

export function describeDataState(state: DataState): DataStateText {
  switch (state.kind) {
    case 'no_recent_trade': {
      const last = formatYm(state.lastValidYm)
      const base = '이 평형은 최근 1년간 거래가 없었습니다.'
      return {
        owner: '시장',
        message: last ? `${base} 마지막 거래는 ${last}입니다.` : base,
      }
    }
    case 'no_management_info':
      return {
        owner: '데이터 출처',
        message: '이 단지는 공동주택 관리 정보에 등록돼 있지 않습니다.',
      }
    case 'direct_excluded':
      return {
        owner: '앱의 판단',
        message: `직거래 ${state.count}건은 시세 판정에서 제외했습니다(특수관계인 거래 가능성)`,
      }
    case 'budget_unset':
      return {
        owner: '사용자',
        message: '예산을 설정하면 여기에 판정이 표시됩니다.',
      }
    case 'households_unknown':
      return {
        owner: '데이터 출처',
        message: '세대수를 확인하지 못해 비율 대신 건수로 표시합니다.',
      }
    case 'cancelled':
      return { owner: '시장', message: '이 거래는 이후 해제되었습니다.' }
    case 'no_renewal':
      return {
        owner: '시장',
        message: '최근 갱신 계약이 없어 보증금 변화를 계산하지 못했습니다.',
      }
    case 'no_coords':
      return {
        owner: '데이터 출처',
        message: '위치를 확인하지 못해 역과 학교 거리를 계산하지 않았습니다.',
      }
    case 'count_pending':
      return {
        owner: '제도',
        message:
          '최근 거래는 아직 신고되는 중입니다. 건수가 늘어날 수 있습니다',
      }
  }
}
