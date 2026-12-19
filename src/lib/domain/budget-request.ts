import { z } from 'zod'
import { MAX_MANWON, parseManwon, type FirstHomeAnswer } from './budget-input'

// 예산 계산 요청의 본문
//   - 모르는 키가 섞이면 거절
//   - 금액은 입력칸과 같은 범위의 만원 단위 정수
const amount = z.int().min(0).max(MAX_MANWON)

export const budgetRequestSchema = z.strictObject({
  cashManwon: amount,
  incomeManwon: amount,
  existingDebtManwon: amount,
  firstHome: z.boolean(),
})

export type BudgetRequest = z.infer<typeof budgetRequestSchema>

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

// 한국 날짜 (YYYY-MM-DD)
//   - 서버의 시간대는 UTC라 자정부터 오전 9시 사이에는 하루 전 날짜가 나옴
//   - 한국은 서머타임이 없어 9시간을 더하는 것으로 충분
export function todayInSeoul(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10)
}

// 입력칸의 글자를 요청 본문으로 바꿈
//   - 하나라도 쓸 수 없는 값이면 null
//   - 빈 칸을 0으로 채워 보내지 말 것
//   - 0도 사용자가 넣는 답
export function budgetRequestFrom(budget: {
  cash: string
  income: string
  existingDebt: string
  firstHome: FirstHomeAnswer | null
}): BudgetRequest | null {
  const cash = parseManwon(budget.cash)
  const income = parseManwon(budget.income)
  const existingDebt = parseManwon(budget.existingDebt)
  if (!cash.ok || !income.ok || !existingDebt.ok || budget.firstHome === null) {
    return null
  }
  return {
    cashManwon: cash.value,
    incomeManwon: income.value,
    existingDebtManwon: existingDebt.value,
    firstHome: budget.firstHome === 'yes',
  }
}

export function isSameBudgetRequest(
  a: BudgetRequest,
  b: BudgetRequest,
): boolean {
  return (
    a.cashManwon === b.cashManwon &&
    a.incomeManwon === b.incomeManwon &&
    a.existingDebtManwon === b.existingDebtManwon &&
    a.firstHome === b.firstHome
  )
}

// 계산 응답의 모양
//   - 브라우저가 받은 값을 그대로 믿지 않고 확인
//   - 서버와 화면이 다른 판으로 배포된 사이에는 모양이 다를 수 있음
export const budgetResponseSchema = z.object({
  maxPriceManwon: z.int().min(0),
  loanManwon: z.int().min(0),
  bindingConstraint: z.enum(['ltv', 'first_home_ltv', 'dsr', 'amount_cap']),
  stressRateInPeriod: z.boolean(),
  asOf: z.iso.date(),
})

export type BudgetResponse = z.infer<typeof budgetResponseSchema>

// DSR 규제에서 한 해에 갚을 수 있는 원리금의 상한
//   - 기존 대출의 연간 원리금이 이 값에 닿으면 새 대출이 나오지 않음
//   - 만원 미만은 버림
//   - 올리면 실제 상한보다 큰 값을 안내하게 됨
export function dsrRepaymentCeilingManwon(
  incomeManwon: number,
  dsrLimitPercent: number,
): number {
  return Math.floor((incomeManwon * dsrLimitPercent) / 100)
}
