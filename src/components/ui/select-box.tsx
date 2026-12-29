import { cn } from 'cn'
import { ChevronDown } from 'lucide-react'
import type { ComponentProps } from 'react'

// 화살표를 직접 그리는 select
//   - 기본 화살표는 브라우저마다 오른쪽 끝에 붙어 여백을 맞출 수 없음
//   - 폭은 wrapClassName으로, 글자와 테두리는 className으로
export function SelectBox({
  className,
  wrapClassName,
  ...props
}: ComponentProps<'select'> & { wrapClassName?: string }) {
  return (
    <span className={cn('relative inline-flex', wrapClassName)}>
      <select
        className={cn('w-full appearance-none pr-11', className)}
        {...props}
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-grey-700"
      />
    </span>
  )
}
