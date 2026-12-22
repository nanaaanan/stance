import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { useState } from 'react'
import type { SearchFilters } from '@/lib/domain/search-query'
import { FilterFields } from './filter-fields'

const districts = [
  { code: '11680', name: '강남구' },
  { code: '11740', name: '강동구' },
  { code: '11305', name: '강북구' },
]

function Example({ initial }: { initial: SearchFilters }) {
  const [value, setValue] = useState(initial)
  return (
    <div className="w-56">
      <FilterFields districts={districts} value={value} onChange={setValue} />
    </div>
  )
}

const meta = {
  title: '검색/필터 입력',
  component: Example,
} satisfies Meta<typeof Example>

export default meta
type Story = StoryObj<typeof meta>

export const 고르지않음: Story = {
  args: { initial: { sggCd: null, areaBand: null } },
}

export const 구와면적을고름: Story = {
  args: { initial: { sggCd: '11680', areaBand: 'upTo85' } },
}
