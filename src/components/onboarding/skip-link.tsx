import { cn } from 'cn'
import Link from 'next/link'
import { HelpTip } from '@/components/ui/help-tip'

// 이미 저장한 예산과 관점은 건너뛰어도 지우지 않음
export function SkipLink({ className }: { className?: string }) {
  return (
    <p className={cn('text-center text-sm', className)}>
      <HelpTip
        label="건너뛰기 안내"
        note="예산과 관점을 정하지 않으면 판정과 관점별 안내가 비어 보입니다."
      >
        <Link
          href="/search"
          className="tap-area font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          건너뛰고 단지부터 보기
        </Link>
      </HelpTip>
    </p>
  )
}
