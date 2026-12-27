import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Indicators } from './indicators'

const found = {
  state: 'found',
  nearest: {
    stationM: 386,
    stationName: '미아사거리역',
    stationLine: '4호선',
    schoolM: 222,
    schoolName: '서울송천초등학교',
  },
} as const

const change = {
  diffManwon: -3000,
  latestDate: '2026-11-02',
  previousDate: '2026-09-01',
}

const rent = {
  state: 'ready',
  groupName: '전용 85㎡',
  jeonse: {
    kind: 'value',
    percent: 62,
    jeonseCount: 14,
    tradeCount: 8,
    period: '2025.12 - 2026.11',
    stale: false,
  },
} as const

const management = {
  state: 'ready',
  info: {
    kind: 'value',
    kaptName: '미아동부센트레빌',
    parking: { perHousehold: 1.23, parkingCount: 480, households: 390 },
    corridor: '계단식',
    heating: '개별난방',
  },
} as const

const meta = {
  title: '상세/지표',
  component: Indicators,
  decorators: [
    (Story) => (
      <div className="max-w-3xl p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    nearest: found,
    metersPerMinute: 80,
    groupName: '전용 85㎡',
    change,
    crossing: null,
    rent,
    management,
  },
} satisfies Meta<typeof Indicators>

export default meta
type Story = StoryObj<typeof meta>

export const 기본: Story = {}

export const 예산_경계를_넘음: Story = {
  args: { crossing: '이 하락으로 초과에서 일부 가능으로 바뀌었습니다' },
}

export const 좌표_없음: Story = {
  args: { nearest: { state: 'no_coords' } },
}

export const 비교할_거래_부족: Story = {
  args: { change: null },
}

export const 묶지_못한_면적: Story = {
  args: { groupName: null, change: null },
}

export const 관리정보_일부만: Story = {
  args: {
    management: {
      state: 'ready',
      info: {
        kind: 'value',
        kaptName: '미아동부센트레빌',
        parking: null,
        corridor: null,
        heating: '지역난방',
      },
    },
  },
}

export const 관리정보_없음: Story = {
  args: {
    management: {
      state: 'ready',
      info: { kind: 'none', cause: 'unmatched' },
    },
  },
}

export const 관리정보_가림: Story = {
  args: {
    management: { state: 'ready', info: { kind: 'none', cause: 'shared' } },
  },
}
