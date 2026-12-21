import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { AMOUNT_ERROR_MESSAGES } from '@/lib/domain/budget-input'
import { AmountField } from './amount-field'

const HEADING_ID = 'story-amount-heading'

const meta = {
  title: '온보딩/금액 입력',
  component: AmountField,
  args: {
    labelledBy: HEADING_ID,
    idPrefix: 'story-amount',
    hint: '전세보증금도 포함해 주세요.',
    readback: '',
    // 폼 없이 모양만 보기 위한 빈 등록값
    registration: {
      name: 'cash',
      onChange: async () => {},
      onBlur: async () => {},
      ref: () => {},
    },
  },
  decorators: [
    (Story) => (
      <div className="flex max-w-md flex-col gap-4">
        <h1 id={HEADING_ID} className="text-xl font-semibold">
          지금 쓸 수 있는 현금은 얼마인가요?
        </h1>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AmountField>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = { name: '입력 전' }

export const Readback: Story = {
  name: '읽어주기',
  args: { readback: '3억 2000만원' },
}

export const ErrorEmpty: Story = {
  name: '오류: 비어 있음',
  args: { errorMessage: AMOUNT_ERROR_MESSAGES.empty },
}

export const ErrorNotInteger: Story = {
  name: '오류: 숫자가 아님',
  args: { errorMessage: AMOUNT_ERROR_MESSAGES.not_integer },
}

export const ErrorTooLarge: Story = {
  name: '오류: 너무 큼',
  args: { errorMessage: AMOUNT_ERROR_MESSAGES.too_large },
}
