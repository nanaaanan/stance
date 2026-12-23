import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { config } from '@/lib/config'
import {
  COUNT_UNSETTLED_MESSAGE,
  summarizeGroup,
  type IndicatorTrade,
} from '@/lib/domain/complex-indicators'
import { thinSampleMessage } from '@/lib/domain/search-list'
import { GroupSummaryView } from './group-summary'

const valid = {
  is_current: true,
  ambiguous_cancel: false,
  cdeal_type: null,
  dealing_gbn: '중개거래',
}

function trade(amountManwon: number, floor: number): IndicatorTrade {
  return {
    dealDate: '2026-10-14',
    areaM2: 84.97,
    floor,
    amountManwon,
    tradeCount: 1,
    flags: valid,
  }
}

const trades = [
  trade(98000, 2),
  trade(101000, 1),
  trade(103000, 3),
  trade(118000, 11),
  trade(124000, 17),
]

function summarize(list: IndicatorTrade[], budgetManwon: number | null) {
  return summarizeGroup(list, {
    window: { startYm: '202512', endYm: '202611' },
    budgetManwon,
    policy: config.regulation.cost,
  })
}

const meta = {
  title: '상세/평형 요약',
  component: GroupSummaryView,
  decorators: [
    (Story) => (
      <div className="max-w-3xl p-4">
        <Story />
      </div>
    ),
  ],
  args: { thin: null, alternatives: null },
} satisfies Meta<typeof GroupSummaryView>

export default meta
type Story = StoryObj<typeof meta>

export const 여유: Story = {
  args: {
    summary: summarize(trades, 140000),
    budget: { state: 'set', manwon: 140000 },
  },
}

export const 일부_가능: Story = {
  args: {
    summary: summarize(trades, 110000),
    budget: { state: 'set', manwon: 110000 },
  },
}

export const 초과: Story = {
  args: {
    summary: summarize(trades, 90000),
    budget: { state: 'set', manwon: 90000 },
  },
}

export const 예산_없음: Story = {
  args: { summary: summarize(trades, null), budget: { state: 'unset' } },
}

export const 예산_읽기_실패: Story = {
  args: { summary: summarize(trades, null), budget: { state: 'failed' } },
}

export const 최근_거래_없음: Story = {
  args: {
    summary: {
      kind: 'no_trade',
      lastValidYm: '202403',
      excludedCount: 0,
      afterWindowCount: 0,
    },
    budget: { state: 'set', manwon: 110000 },
  },
}

export const 제외된_거래만_있음: Story = {
  args: {
    summary: {
      kind: 'no_trade',
      lastValidYm: '202403',
      excludedCount: 2,
      afterWindowCount: 0,
    },
    budget: { state: 'set', manwon: 110000 },
  },
}

export const 거래_한건과_대안: Story = {
  args: {
    summary: summarize([trade(98000, 2)], 110000),
    budget: { state: 'set', manwon: 110000 },
    thin: { kind: 'thin', message: thinSampleMessage(1)! },
    alternatives: {
      count: 7,
      selfExcluded: true,
      sggCd: '11680',
      districtName: '강남구',
      areaBand: 'upTo85',
    },
  },
}

export const 신고되는_중: Story = {
  args: {
    summary: summarize([trade(98000, 2), trade(101000, 5)], 110000),
    budget: { state: 'set', manwon: 110000 },
    thin: { kind: 'pending', message: COUNT_UNSETTLED_MESSAGE },
  },
}
