import Link from 'next/link'

// 이미 저장한 예산과 관점은 건너뛰어도 지우지 않음
export function SkipLink() {
  return (
    <p className="text-center text-sm text-muted-foreground">
      <Link
        href="/search"
        className="tap-area font-medium text-foreground underline underline-offset-4"
      >
        건너뛰고 단지부터 보기
      </Link>
      <span className="block">
        예산과 관점을 정하지 않으면 판정과 관점별 안내가 비어 보입니다.
      </span>
    </p>
  )
}
