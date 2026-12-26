import Link from 'next/link'
import { SkipLink } from '@/components/onboarding/skip-link'
import { JourneyMap } from '@/components/journey-map'
import { buttonVariants } from '@/components/ui/button'
import { stepHref } from '@/lib/domain/onboarding'

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-12 md:py-16">
      <div className="flex flex-col gap-3 text-center">
        <h1 className="text-3xl font-bold md:text-4xl">
          집을 찾는 순서를 뒤집습니다
        </h1>
        <p className="text-muted-foreground">
          예산을 먼저 정하고, 그 다음에 집을 봅니다.
        </p>
      </div>

      <JourneyMap />

      <div className="flex flex-col items-center gap-3">
        <Link href={stepHref(1)} className={buttonVariants({ size: 'lg' })}>
          시작하기
        </Link>
        <SkipLink />
      </div>
    </div>
  )
}
