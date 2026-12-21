import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { BudgetSummary } from './budget-summary'

const meta = {
  title: '검색/예산 요약',
  component: BudgetSummary,
} satisfies Meta<typeof BudgetSummary>

export default meta
type Story = StoryObj<typeof meta>

export const 저장한_예산: Story = {
  args: {
    result: {
      ok: true,
      budget: {
        cashManwon: 30000,
        maxPriceManwon: 95000,
        loanManwon: 65000,
        asOf: '2026-12-20',
      },
    },
  },
}

export const 예산_없음: Story = {
  args: { result: { ok: true, budget: null } },
}

export const 읽기_실패: Story = {
  args: { result: { ok: false, code: 'no_code' } },
}
