import { z } from 'zod'
import { MAX_MANWON } from './budget-input'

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
