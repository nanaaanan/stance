import Link from 'next/link'
import { SkipLink } from '@/components/onboarding/skip-link'
import { HeroObject } from '@/components/graphic/hero-object'
import { JourneyMap } from '@/components/journey-map'
import { buttonVariants } from '@/components/ui/button'
import { stepHref } from '@/lib/domain/onboarding'

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-5 pt-6 pb-10 md:gap-14 md:pt-14 md:pb-16">
      <section className="grid items-center gap-4 md:grid-cols-[1fr_minmax(0,26rem)] md:gap-10">
        <div className="flex flex-col gap-4 text-center md:text-left">
          <h1 className="rise text-3xl leading-tight font-bold md:text-[3.25rem] md:leading-[1.15]">
            집을 찾는 순서를
            <br />
            뒤집습니다
          </h1>
          <p
            className="rise text-base text-sub-foreground md:text-lg"
            style={{ '--i': 1 } as React.CSSProperties}
          >
            예산을 먼저 정하고, 그 다음에 집을 봅니다.
          </p>
          {/* 시작 버튼과 건너뛰기는 스크롤 없이 보이는 자리에 둠 */}
          {/* 건너뛰기는 어느 폭에서나 시작 버튼의 가운데 아래 */}
          <div
            className="rise mx-auto mt-2 flex w-full max-w-sm flex-col items-center gap-5 md:mx-0 md:mt-4 md:w-auto md:self-start"
            style={{ '--i': 2 } as React.CSSProperties}
          >
            <Link
              href={stepHref(1)}
              className={buttonVariants({
                size: 'lg',
                className: 'w-full text-lg tracking-wide md:min-w-64',
              })}
            >
              시작하기
            </Link>
            <SkipLink />
          </div>
        </div>
        <HeroObject className="mx-auto -mb-6 w-full max-w-64 md:my-0 md:max-w-none" />
      </section>

      <JourneyMap />
    </div>
  )
}
