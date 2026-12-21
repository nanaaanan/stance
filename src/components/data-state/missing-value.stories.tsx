import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { MissingValue } from './missing-value'

const meta = {
  title: '상태/정보 미확인',
  component: MissingValue,
} satisfies Meta<typeof MissingValue>

export default meta
type Story = StoryObj<typeof meta>

export const Missing: Story = {
  name: '값이 없음',
  args: { reason: '면적을 단지 명부와 맞추지 못했습니다.' },
}

// 없는 값과 0인 값이 나란히 있을 때 구분되는지 보는 용도
export const NextToZero: Story = {
  name: '값이 0인 칸과 나란히',
  args: { reason: '세대수를 확인하지 못했습니다.' },
  render: (args) => (
    <dl className="grid max-w-sm grid-cols-2 gap-4 text-sm">
      <div>
        <dt className="text-xs text-muted-foreground">세대수</dt>
        <dd>
          <MissingValue {...args} />
        </dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">최근 1년 거래</dt>
        <dd className="tabular-nums">0건</dd>
      </div>
    </dl>
  ),
}
