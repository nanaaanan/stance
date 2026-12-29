import type { Metadata } from 'next'
import { Suspense } from 'react'
import { BudgetPreview } from '@/components/onboarding/budget-preview'
import { ResultView } from '@/components/onboarding/result-view'
import { Skeleton } from '@/components/ui/skeleton'

export const metadata: Metadata = {
  title: '진단 결과 | stance',
}

export default function OnboardingResultPage() {
  return (
    <div className="min-h-[calc(100dvh-3.5rem)] bg-surface">
      <div className="mx-auto flex w-full max-w-xl flex-col gap-3 px-5 pt-8 md:py-14">
        {/* 단지 미리 보기는 서버가 저장된 예산으로 읽어 끼워 넣음
            - 결과 화면의 금액은 브라우저의 메모리에만 있음
            - 읽는 동안 결과의 나머지가 먼저 보이도록 따로 기다림 */}
        <ResultView
          preview={
            <Suspense
              fallback={<Skeleton className="h-40 w-full rounded-3xl" />}
            >
              <BudgetPreview />
            </Suspense>
          }
        />
        <noscript>
          <p className="text-sm text-muted-foreground">
            이 화면은 자바스크립트를 켜야 결과를 볼 수 있습니다.
          </p>
        </noscript>
      </div>
    </div>
  )
}
