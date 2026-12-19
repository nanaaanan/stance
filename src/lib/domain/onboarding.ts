// 한 화면 한 질문
//   - 순서가 곧 단계 번호
//   - 앞 4개는 관점, 뒤 4개는 예산
//   - 순서를 바꾸면 이미 공유된 /onboarding?step=n 주소가 다른 질문을 가리킴
export const ONBOARDING_STEPS = [
  { id: 'q1', question: '이 집에 직접 사실 계획인가요?' },
  {
    id: 'q2',
    question: '이 집을 사려고 대출 한도를 어디까지 쓰실 생각인가요?',
  },
  {
    id: 'q3',
    question: '살기 좋은 집이라면, 5년간 값이 오르지 않아도 괜찮으신가요?',
  },
  {
    id: 'q4',
    question:
      '이 집을 5년 뒤에 판다면, 매수자에게 어떻게 소개할지 떠오르시나요?',
  },
  { id: 'q5', question: '지금 쓸 수 있는 현금은 얼마인가요?' },
  { id: 'q6', question: '세전 연소득은 얼마인가요?' },
  {
    id: 'q7',
    question: '기존 대출로 한 해에 갚는 원금과 이자는 얼마인가요?',
  },
  { id: 'q8', question: '이번이 생애 첫 주택 구입인가요?' },
] as const

export const TOTAL_STEPS = ONBOARDING_STEPS.length

// 주소의 step 값을 단계 번호로 변환
//   - 쓸 수 없는 값이면 null
//   - 받는 꼴은 십진 정수 문자열 하나뿐
//   - Number()는 '', ' 3', '3.0', '1e0', '0x3'을 수로 읽으므로 쓰지 않음
//   - 같은 키가 두번 오면 배열로 들어옴
//   - 배열은 어느 쪽을 고를지 정하지 않고 버림
export function parseStep(raw: string | string[] | undefined): number | null {
  if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(raw)) {
    return null
  }
  const step = Number(raw)
  return step <= TOTAL_STEPS ? step : null
}

export function stepHref(step: number): string {
  return `/onboarding?step=${step}`
}

export const RESULT_HREF = '/onboarding/result'
