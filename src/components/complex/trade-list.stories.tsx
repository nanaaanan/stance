import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import type { TradeRow } from '@/lib/data/complex'
import { buildAreaTabs } from '@/lib/domain/complex-detail'
import { TradeList } from './trade-list'

const tabs = buildAreaTabs(
  [
    { area: 59.99, groupId: '59.99', groupLabel: 60 },
    { area: 84.97, groupId: '84.97', groupLabel: 85 },
    { area: 84.99, groupId: '84.97', groupLabel: 85 },
    { area: 101.3, groupId: null, groupLabel: null },
  ],
  false,
)

const valid = {
  is_current: true,
  ambiguous_cancel: false,
  cdeal_type: null,
  dealing_gbn: '중개거래',
}

function trade(id: number, over: Partial<TradeRow>): TradeRow {
  return {
    id,
    dealDate: '2026-10-14',
    areaM2: 84.97,
    floor: 12,
    amountManwon: 98000,
    tradeCount: 1,
    flags: valid,
    ...over,
  }
}

const meta = {
  title: '상세/거래 목록',
  component: TradeList,
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
  args: {
    aptSeq: '11290-1',
    tabs,
    active: tabs[1],
    pages: 1,
    asOf: '2026-12-22T17:27:48+00:00',
    reportDeadlineDays: 30,
  },
} satisfies Meta<typeof TradeList>

export default meta
type Story = StoryObj<typeof meta>

export const 표시가_섞인_목록: Story = {
  args: {
    total: 37,
    trades: [
      trade(1, { dealDate: '2026-12-02', amountManwon: 101000 }),
      trade(2, {
        dealDate: '2026-11-20',
        flags: { ...valid, cdeal_type: 'O' },
      }),
      trade(3, {
        dealDate: '2026-10-30',
        amountManwon: 83000,
        flags: { ...valid, dealing_gbn: '직거래' },
      }),
      trade(4, {
        dealDate: '2026-09-11',
        tradeCount: 2,
        flags: { ...valid, cdeal_type: 'O', ambiguous_cancel: true },
      }),
      trade(5, { dealDate: '2026-08-03', floor: -1, areaM2: 84.99 }),
      trade(6, { dealDate: '2026-07-21', tradeCount: 2 }),
    ],
  },
}

export const 거래가_없는_평형: Story = {
  args: { active: tabs[0], total: 0, trades: [] },
}

export const 묶지_못한_면적: Story = {
  args: {
    active: tabs[2],
    total: 1,
    trades: [trade(7, { areaM2: 101.3, dealDate: '2026-05-09' })],
  },
}

export const 면적_정보가_없는_단지: Story = {
  args: {
    tabs: [],
    active: null,
    total: 2,
    trades: [trade(8, {}), trade(9, { dealDate: '2026-03-02', floor: 3 })],
  },
}

export const 더_볼_수_없는_끝: Story = {
  args: {
    pages: 50,
    total: 1200,
    trades: [trade(11, {}), trade(12, { dealDate: '2026-09-01' })],
  },
}

export const 기준_시각을_모름: Story = {
  args: {
    asOf: null,
    total: 1,
    trades: [trade(10, { dealDate: '2026-12-02' })],
  },
}
