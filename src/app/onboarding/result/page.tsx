import type { Metadata } from 'next'
import { ResultView } from '@/components/onboarding/result-view'

export const metadata: Metadata = {
  title: '진단 결과 | stance',
}

export default function OnboardingResultPage() {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-10 px-4 py-10 md:py-14">
      <ResultView />
      <noscript>
        <p className="text-sm text-muted-foreground">
          이 화면은 자바스크립트를 켜야 결과를 볼 수 있습니다.
        </p>
      </noscript>
    </div>
  )
}
