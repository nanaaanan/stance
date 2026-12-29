import { describeVerdict, type Verdict } from '@/lib/domain/affordability'
import { cn } from '@/lib/utils'

// 채워진 배지는 일부 가능 하나
//   - 판단이 필요한 곳에만 눈이 멈추게 하는 장치
//   - 여유와 초과에 색을 넣지 말 것
//   - 폭은 가장 긴 글자(일부 가능)에 맞춘 값. 판정이 달라도 배지 크기가 같아야 함
export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const { badge } = describeVerdict(verdict)
  if (badge === null) return null
  return (
    <span
      className={cn(
        'inline-flex h-7 w-[4.5rem] shrink-0 items-center justify-center rounded-lg text-xs font-semibold',
        verdict.kind === 'partial'
          ? 'bg-highlight text-highlight-foreground'
          : 'border border-foreground/40',
      )}
    >
      {badge}
    </span>
  )
}
