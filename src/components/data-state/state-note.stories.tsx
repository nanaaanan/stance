import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { StateNote } from './state-note'

const meta = {
  title: '상태/상태 안내',
  component: StateNote,
} satisfies Meta<typeof StateNote>

export default meta
type Story = StoryObj<typeof meta>

export const NoRecentTrade: Story = {
  name: '1. 최근 12개월 거래 없음',
  args: { state: { kind: 'no_recent_trade', lastValidYm: '202403' } },
}

export const NoRecentTradeEver: Story = {
  name: '1. 거래 없음 (마지막 거래월도 없음)',
  args: { state: { kind: 'no_recent_trade', lastValidYm: null } },
}

export const NoManagementInfo: Story = {
  name: '2. 관리정보 미확인',
  args: { state: { kind: 'no_management_info' } },
}

export const DirectExcluded: Story = {
  name: '3. 직거래 제외',
  args: { state: { kind: 'direct_excluded', count: 3 } },
}

export const BudgetUnset: Story = {
  name: '4. 예산 미설정',
  args: { state: { kind: 'budget_unset' } },
}

export const HouseholdsUnknown: Story = {
  name: '5. 세대수 미확인',
  args: { state: { kind: 'households_unknown' } },
}

export const Cancelled: Story = {
  name: '6. 계약 해제',
  args: { state: { kind: 'cancelled' } },
}

export const NoRenewal: Story = {
  name: '7. 보증금 변화 계산 불가',
  args: { state: { kind: 'no_renewal' } },
}

export const NoCoords: Story = {
  name: '8. 좌표 없음',
  args: { state: { kind: 'no_coords' } },
}

export const CountPending: Story = {
  name: '9. 최근 건수 미확정',
  args: { state: { kind: 'count_pending' } },
}
