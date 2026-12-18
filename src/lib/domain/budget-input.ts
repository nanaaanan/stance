// 예산 문항의 금액 입력
//   - 단위는 만원, 0 이상의 정수
//   - 입력칸의 글자를 그대로 받아 여기서만 수로 바꿈

// 넣을 수 있는 가장 큰 값 (999억 9999만원)
//   - 원 단위로 적은 금액을 걸러내는 용도
//   - 3억 2000만원을 원으로 적으면 9자리라 여기서 걸림
export const MAX_MANWON = 9_999_999

export type AmountError = 'empty' | 'not_integer' | 'too_large'

export type AmountResult =
  { ok: true; value: number } | { ok: false; reason: AmountError }

// 숫자만 이어 쓴 꼴과 세 자리마다 쉼표를 찍은 꼴만 받음
//   - Number()는 '3.2', '1e3', '0x10', ' 5'를 수로 읽으므로 먼저 꼴을 확인
//   - 3.2처럼 억 단위로 적은 값을 3만원으로 읽으면 안 됨
const DIGITS = /^\d+$/
const DIGITS_WITH_COMMAS = /^\d{1,3}(,\d{3})+$/

export function parseManwon(raw: string): AmountResult {
  const text = raw.trim()
  if (text === '') {
    return { ok: false, reason: 'empty' }
  }
  if (!DIGITS.test(text) && !DIGITS_WITH_COMMAS.test(text)) {
    return { ok: false, reason: 'not_integer' }
  }
  const value = Number(text.replaceAll(',', ''))
  if (value > MAX_MANWON) {
    return { ok: false, reason: 'too_large' }
  }
  return { ok: true, value }
}

// 만원 단위 정수를 억과 만원으로 읽어 줌
//   - 입력한 사람이 단위를 잘못 넣었는지 스스로 확인하는 용도
export function formatManwon(manwon: number): string {
  const eok = Math.floor(manwon / 10000)
  const rest = manwon % 10000
  if (eok === 0) {
    return rest === 0 ? '0원' : `${rest}만원`
  }
  return rest === 0 ? `${eok}억원` : `${eok}억 ${rest}만원`
}

export const AMOUNT_ERROR_MESSAGES: Record<AmountError, string> = {
  empty: '금액을 만원 단위로 넣어 주세요. 없으면 0을 넣습니다.',
  not_integer:
    '소수점이나 글자 없이 숫자만 넣어 주세요. 3억 2000만원은 32000입니다.',
  too_large: `${formatManwon(MAX_MANWON)}까지 넣을 수 있습니다. 원 단위로 적지 않았는지 확인해 주세요.`,
}

// 금액을 받는 문항과 폼 필드의 짝
//   - 소득과 기존 대출 상환액은 저장하지 않는 값
//   - 안내 문구가 그 사실을 말하므로 저장 대상을 바꾸면 문구도 함께 고칠 것
export const BUDGET_AMOUNT_FIELDS = {
  q5: { name: 'cash', hint: '전세보증금도 포함해 주세요.' },
  q6: {
    name: 'income',
    hint: '대출 한도를 계산하는 데만 쓰고 저장하지 않습니다.',
  },
  q7: {
    name: 'existingDebt',
    hint: '없으면 0으로 두세요. 대출 한도를 계산하는 데만 쓰고 저장하지 않습니다.',
  },
} as const

export type BudgetAmountQuestionId = keyof typeof BUDGET_AMOUNT_FIELDS

export function isBudgetAmountQuestionId(
  id: string,
): id is BudgetAmountQuestionId {
  return Object.hasOwn(BUDGET_AMOUNT_FIELDS, id)
}

export const FIRST_HOME_OPTIONS = [
  { id: 'yes', label: '네' },
  { id: 'no', label: '아니요' },
] as const

export type FirstHomeAnswer = (typeof FIRST_HOME_OPTIONS)[number]['id']
