import type { Meta, StoryObj } from '@storybook/nextjs-vite'

// docs/visual-direction.md의 규칙을 눈으로 확인하는 견본
//   - 규칙을 바꾸면 그 문서와 이 견본을 함께 고칠 것
const meta = {
  title: '기준/비주얼 디렉션',
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const TypeScale: Story = {
  name: '글자 크기와 굵기',
  render: () => (
    <dl className="flex flex-col gap-6">
      <div>
        <dt className="text-xs text-muted-foreground">화면의 큰 숫자</dt>
        <dd className="text-3xl font-semibold tabular-nums">10억 5000만원</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">카드의 가격 범위</dt>
        <dd className="text-lg font-semibold tabular-nums">
          9억 8000만원 ~ 10억 2000만원
        </dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">본문</dt>
        <dd className="text-sm">
          예산 범위에 일부 가능합니다. 층수와 향, 발코니 확장 유무에 따라 판단이
          달라집니다
        </dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">출처와 기준 시각</dt>
        <dd className="text-xs text-muted-foreground">
          데이터 기준 2026.08.25
        </dd>
      </div>
    </dl>
  ),
}

export const Colors: Story = {
  name: '색 넷',
  render: () => (
    <ul className="flex max-w-sm flex-col gap-4 text-sm">
      <li>글자: 본문과 숫자</li>
      <li className="text-muted-foreground">보조 글자: 출처, 미확인, 설명</li>
      <li className="bg-muted p-2 text-muted-foreground">
        보조 글자를 회색 바탕 위에
      </li>
      <li>
        <span className="block rounded-lg border border-input px-4 py-2">
          입력칸 테두리
        </span>
      </li>
      <li>
        <span className="rounded-md bg-highlight px-2 py-1 text-highlight-foreground">
          강조
        </span>
      </li>
    </ul>
  ),
}

export const Badges: Story = {
  name: '배지 모양',
  render: () => (
    <ul className="flex flex-wrap items-center gap-3 text-xs">
      <li className="rounded-md border border-foreground px-2 py-1">여유</li>
      <li className="rounded-md bg-highlight px-2 py-1 text-highlight-foreground">
        일부 가능
      </li>
      <li className="rounded-md border border-foreground px-2 py-1">초과</li>
      <li className="rounded-md bg-muted px-2 py-1">직거래 제외</li>
      <li className="rounded-md bg-muted px-2 py-1">최근 거래 없음</li>
    </ul>
  ),
}
