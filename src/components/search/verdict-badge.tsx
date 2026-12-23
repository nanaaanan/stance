import { describeVerdict, type Verdict } from '@/lib/domain/affordability'
import { cn } from '@/lib/utils'

// 채워진 배지는 일부 가능 하나
//   - 판단이 필요한 곳에만 눈이 멈추게 하는 장치
//   - 여유와 초과에 색을 넣지 말 것
export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const { badge } = describeVerdict(verdict)
  if (badge === null) return null
  return (
    <span
      className={cn(
        'shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold',
        verdict.kind === 'partial'
          ? 'bg-highlight text-highlight-foreground'
          : 'border border-foreground/40',
      )}
    >
      {badge}
    </span>
  )
}
