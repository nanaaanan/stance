import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ViewpointBannerView } from './viewpoint-banner'

const meta = {
  title: '검색/관점 배너',
  component: ViewpointBannerView,
  args: { onSwitch: () => {} },
} satisfies Meta<typeof ViewpointBannerView>

export default meta
type Story = StoryObj<typeof meta>

export const 거주: Story = {
  args: { viewpoint: { kind: 'set', direction: 'residence' } },
}

export const 자산: Story = {
  args: { viewpoint: { kind: 'set', direction: 'asset' } },
}

export const 직접_골라야_함: Story = {
  args: { viewpoint: { kind: 'choose' } },
}

export const 저장_실패: Story = {
  args: {
    viewpoint: { kind: 'set', direction: 'residence' },
    saveFailed: true,
  },
}

export const 서버_저장_실패: Story = {
  args: {
    viewpoint: { kind: 'set', direction: 'asset' },
    uploadFailed: true,
  },
}

export const 진단_전: Story = {
  args: { viewpoint: { kind: 'none' } },
}
