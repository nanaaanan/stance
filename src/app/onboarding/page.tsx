import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { buttonVariants } from '@/components/ui/button'
import {
  ONBOARDING_STEPS,
  TOTAL_STEPS,
  parseStep,
  stepHref,
} from '@/lib/domain/onboarding'

// 단계마다 다른 제목
//   - Next.js는 화면이 바뀔 때 문서 제목을 스크린리더에 읽어 줌
//   - 제목이 같으면 단계가 바뀌어도 아무것도 읽지 않음
export async function generateMetadata({
  searchParams,
}: PageProps<'/onboarding'>): Promise<Metadata> {
  const step = parseStep((await searchParams).step)
  return {
    title:
      step === null
        ? '시작하기 | stance'
        : `${TOTAL_STEPS}단계 중 ${step}단계 | stance`,
  }
}

export default async function OnboardingPage({
  searchParams,
}: PageProps<'/onboarding'>) {
  // 단계는 주소의 step이 소유
  //   - 새로고침, 뒤로 가기, 주소 공유가 같은 단계를 가리킴
  //   - 클라이언트 상태에 따로 두면 주소와 화면이 어긋남
  const step = parseStep((await searchParams).step)
  if (step === null) {
    redirect(stepHref(1))
  }

  const current = ONBOARDING_STEPS[step - 1]

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-8 px-4 py-10 md:py-14">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          {step} / {TOTAL_STEPS}
        </p>
        <div
          role="progressbar"
          aria-label="온보딩 진행률"
          aria-valuemin={1}
          aria-valuemax={TOTAL_STEPS}
          aria-valuenow={step}
          aria-valuetext={`${TOTAL_STEPS}단계 중 ${step}단계`}
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width]"
            style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
          />
        </div>
      </div>

      <h1 className="text-2xl font-bold">{current.question}</h1>

      <nav aria-label="단계 이동" className="flex items-center justify-between">
        {step > 1 ? (
          <Link
            href={stepHref(step - 1)}
            className={buttonVariants({ variant: 'outline', size: 'lg' })}
          >
            이전
          </Link>
        ) : (
          <span />
        )}
        {step < TOTAL_STEPS ? (
          <Link
            href={stepHref(step + 1)}
            className={buttonVariants({ size: 'lg' })}
          >
            다음
          </Link>
        ) : null}
      </nav>
    </div>
  )
}
