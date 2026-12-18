'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  ONBOARDING_STEPS,
  TOTAL_STEPS,
  stepHref,
} from '@/lib/domain/onboarding'
import {
  VIEWPOINT_OPTIONS,
  isViewpointQuestionId,
  type ViewpointQuestionId,
} from '@/lib/domain/viewpoint'
import type { OnboardingFormValues } from './onboarding-form-provider'

const HEADING_ID = 'onboarding-question'
const HINT_ID = 'onboarding-hint'

// step은 서버가 주소에서 읽어 내려준 값
//   - 여기서 주소를 다시 읽지 않음
//   - 다시 읽으면 서버가 그린 진행률, 제목과 어긋날 수 있음
export function StepQuestion({ step }: { step: number }) {
  const router = useRouter()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const previousStep = useRef(step)
  const question = ONBOARDING_STEPS[step - 1]
  const viewpointId = isViewpointQuestionId(question.id) ? question.id : null

  // 단계가 바뀌면 질문으로 초점 이동
  //   - Next.js는 화면을 바꿔도 초점을 누른 버튼에 그대로 둠
  //   - 처음 들어왔을 때는 옮기지 않음
  useEffect(() => {
    if (previousStep.current !== step) {
      previousStep.current = step
      headingRef.current?.focus()
    }
  }, [step])

  return (
    <div className="flex flex-col gap-8">
      <h1
        id={HEADING_ID}
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-bold outline-none"
      >
        {question.question}
      </h1>

      {viewpointId ? (
        // key가 없으면 React가 앞 문항의 라디오를 그대로 다시 씀
        //   - 여러 문항에 같은 값(unsure)이 있어 체크 표시가 섞임
        <ViewpointChoices key={viewpointId} questionId={viewpointId}>
          {(answered) => (
            <StepNav
              step={step}
              canGoNext={answered}
              onNext={() => router.push(stepHref(step + 1))}
            />
          )}
        </ViewpointChoices>
      ) : (
        <StepNav
          step={step}
          canGoNext
          onNext={() => router.push(stepHref(step + 1))}
        />
      )}
    </div>
  )
}

function ViewpointChoices({
  questionId,
  children,
}: {
  questionId: ViewpointQuestionId
  children: (answered: boolean) => React.ReactNode
}) {
  const { register, control } = useFormContext<OnboardingFormValues>()
  const name = `viewpoint.${questionId}` as const
  const answer = useWatch({ control, name })

  return (
    <>
      <div
        role="radiogroup"
        aria-labelledby={HEADING_ID}
        aria-describedby={answer ? undefined : HINT_ID}
        className="flex flex-col gap-3"
      >
        {VIEWPOINT_OPTIONS[questionId].map((option) => {
          const inputId = `${questionId}-${option.id}`
          return (
            <label
              key={option.id}
              htmlFor={inputId}
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-4 py-3 has-checked:border-primary has-checked:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input
                id={inputId}
                type="radio"
                value={option.id}
                className="size-4 accent-primary"
                {...register(name)}
              />
              <span>{option.label}</span>
            </label>
          )
        })}
      </div>
      {answer ? null : (
        <p id={HINT_ID} className="text-sm text-muted-foreground">
          하나를 고르면 다음으로 갈 수 있습니다.
        </p>
      )}
      {children(Boolean(answer))}
    </>
  )
}

function StepNav({
  step,
  canGoNext,
  onNext,
}: {
  step: number
  canGoNext: boolean
  onNext: () => void
}) {
  return (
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
        <Button type="button" size="lg" disabled={!canGoNext} onClick={onNext}>
          다음
        </Button>
      ) : null}
    </nav>
  )
}
