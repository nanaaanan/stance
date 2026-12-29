import { cn } from 'cn'

// 판정이 아닌 사실 표시
//   - 판정 배지와 모양이 같으면 사실이 판정으로 읽힘
//   - 바탕을 칠하면 옆의 버튼과 같은 것으로 보여 점과 글자만 둠
//   - 있음을 알리는 표시는 tone="on". 회색 점은 비어 있음으로 읽힘
export function FactBadge({
  children,
  tone = 'off',
}: {
  children: string
  tone?: 'on' | 'off'
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 px-1 text-xs font-semibold text-sub-foreground before:size-1.5 before:rounded-full',
        tone === 'on' ? 'before:bg-primary' : 'before:bg-grey-400',
      )}
    >
      {children}
    </span>
  )
}
