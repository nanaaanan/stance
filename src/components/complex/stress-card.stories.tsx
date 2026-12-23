import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { StressCardView } from './stress-card'

const basis = {
  state: 'found',
  groupName: '전용 85㎡',
  dealDate: '2026-11-10',
  priceManwon: 104500,
  costManwon: 4100,
} as const

const meta = {
  title: '상세/상환 부담',
  component: StressCardView,
  decorators: [
    (Story) => (
      <div className="max-w-3xl p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    basis,
    budget: { state: 'set', cashManwon: 50000, maxPriceManwon: 110000 },
    policy: { mortgageRatePercent: 4.98, termYears: 30, dsrLimitPercent: 40 },
    scenario: { priceDropPercent: 20, rateRisePercentPoint: 2 },
    inputs: { income: '9000', existingDebt: '0' },
    onChange: () => {},
    lean: null,
    choseLimit: false,
  },
} satisfies Meta<typeof StressCardView>

export default meta
type Story = StoryObj<typeof meta>

export const 입력_전: Story = {
  args: { inputs: { income: '', existingDebt: '' } },
}

export const 계산됨: Story = {}

export const 구조가_바뀜: Story = {
  args: { inputs: { income: '9000', existingDebt: '0' }, choseLimit: true },
}

export const 한도까지_답한_사람: Story = {
  args: {
    inputs: { income: '15000', existingDebt: '0' },
    choseLimit: true,
    lean: 'asset',
  },
}

export const 거주_관점: Story = { args: { lean: 'residence' } }

export const 잘못된_입력: Story = {
  args: { inputs: { income: '0.9', existingDebt: '0' } },
}

export const 대출_없음: Story = {
  args: {
    budget: { state: 'set', cashManwon: 120000, maxPriceManwon: 150000 },
  },
}

export const 검토_가능한_금액_초과: Story = {
  args: { budget: { state: 'set', cashManwon: 30000, maxPriceManwon: 90000 } },
}

export const 예산_없음: Story = { args: { budget: { state: 'unset' } } }

export const 기준_거래_없음: Story = { args: { basis: { state: 'none' } } }

export const 거래_읽기_실패: Story = {
  args: { basis: { state: 'unavailable' } },
}
