import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { BudgetResult } from '@/lib/domain/budget'
import type { Database } from '@/types/database.types'

export type SaveBudgetResult = { ok: true } | { ok: false; code: string }

// 사용자마다 한 행
//   - 다시 계산하면 덮어씀
//   - 요청이 겹치면 DB에 늦게 닿은 쪽이 남음
//   - 사용자의 세션으로 쓰므로 RLS가 남의 행을 막음
//   - 연소득과 기존 대출 원리금은 저장하지 않는 값이라 인자로 받지 않음
export async function saveBudget(
  supabase: SupabaseClient<Database>,
  budget: {
    userId: string
    cashManwon: number
    result: BudgetResult
    asOf: string
  },
): Promise<SaveBudgetResult> {
  const { error } = await supabase.from('user_budget').upsert(
    {
      user_id: budget.userId,
      cash_manwon: budget.cashManwon,
      max_price_manwon: budget.result.maxPriceManwon,
      loan_manwon: budget.result.loanManwon,
      binding_constraint: budget.result.bindingConstraint,
      as_of: budget.asOf,
    },
    { onConflict: 'user_id' },
  )
  // 응답이 JSON이 아닌 오류(게이트웨이 502 등)에는 code가 없음
  return error ? { ok: false, code: error.code || 'no_code' } : { ok: true }
}

export type SavedBudget = {
  cashManwon: number
  maxPriceManwon: number
  loanManwon: number
  asOf: string
}

export type ReadBudgetResult =
  { ok: true; budget: SavedBudget | null } | { ok: false; code: string }

// 저장한 예산이 없으면 budget이 null
//   - user_id 조건을 빼지 말 것
//   - RLS가 남의 행을 막지만 조건이 없으면 정책이 바뀐 날 남의 행이 읽힘
export async function readBudget(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<ReadBudgetResult> {
  const { data, error } = await supabase
    .from('user_budget')
    .select('cash_manwon,max_price_manwon,loan_manwon,as_of')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return { ok: false, code: error.code || 'no_code' }
  if (data === null) return { ok: true, budget: null }
  return {
    ok: true,
    budget: {
      cashManwon: data.cash_manwon,
      maxPriceManwon: data.max_price_manwon,
      loanManwon: data.loan_manwon,
      asOf: data.as_of,
    },
  }
}
