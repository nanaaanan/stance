import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import type { ListCard } from '@/lib/data/search-list'
import { GroupCard } from './group-card'

const meta = {
  title: '검색/단지 카드',
  component: GroupCard,
  decorators: [
    (Story) => (
      <ul className="max-w-md">
        <Story />
      </ul>
    ),
  ],
  args: { districtName: '성북구' },
} satisfies Meta<typeof GroupCard>

export default meta
type Story = StoryObj<typeof meta>

const row: ListCard['row'] = {
  aptSeq: '11290-1',
  aptName: '견본아파트',
  sggCd: '11290',
  groupId: 'g1',
  groupLabel: 84,
  minAreaM2: 84.9,
  maxAreaM2: 84.98,
  validCount: 12,
  minPriceManwon: 98000,
  maxPriceManwon: 102000,
  lastValidYm: '202611',
  excludedDirect: 0,
  ungroupedValidCount: 0,
  statsWindowEndYm: '202611',
}

const alternatives = {
  count: 7,
  sggCd: '11290',
  areaBand: 'upTo85',
} as const

export const 여유: Story = {
  args: {
    card: { row, verdict: { kind: 'comfortable' }, alternatives: null },
  },
}

export const 일부_가능: Story = {
  args: { card: { row, verdict: { kind: 'partial' }, alternatives: null } },
}

export const 초과: Story = {
  args: {
    card: {
      row,
      verdict: { kind: 'over', gapManwon: 3200, gapIsLowerBound: false },
      alternatives: null,
    },
  },
}

export const 판정하지_않음: Story = {
  args: {
    card: {
      row: { ...row, groupLabel: 85, minAreaM2: 84.9, maxAreaM2: 85.3 },
      verdict: { kind: 'undecided' },
      alternatives: null,
    },
  },
}

export const 예산_없음: Story = {
  args: { card: { row, verdict: null, alternatives: null } },
}

export const 거래_1건과_대안: Story = {
  args: {
    card: {
      row: { ...row, validCount: 1, maxPriceManwon: 98000 },
      verdict: { kind: 'comfortable' },
      alternatives,
    },
  },
}

export const 거래_2건_초과와_대안: Story = {
  args: {
    card: {
      row: { ...row, validCount: 2, excludedDirect: 1 },
      verdict: { kind: 'over', gapManwon: 500, gapIsLowerBound: false },
      alternatives,
    },
  },
}

export const 최근_거래_없음: Story = {
  args: {
    card: {
      row: {
        ...row,
        validCount: 0,
        minPriceManwon: null,
        maxPriceManwon: null,
        lastValidYm: '202403',
      },
      verdict: { kind: 'no_trade' },
      alternatives: null,
    },
  },
}

export const 평형을_묶지_못한_단지: Story = {
  args: {
    card: {
      row: {
        ...row,
        groupId: null,
        groupLabel: null,
        minAreaM2: null,
        maxAreaM2: null,
        validCount: null,
        minPriceManwon: null,
        maxPriceManwon: null,
        lastValidYm: null,
      },
      verdict: { kind: 'no_trade' },
      alternatives: null,
    },
  },
}

export const 구_이름을_모름: Story = {
  args: {
    districtName: null,
    card: { row, verdict: { kind: 'comfortable' }, alternatives: null },
  },
}
