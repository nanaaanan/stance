'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, type FormEvent } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  AMOUNT_ERROR_MESSAGES,
  BUDGET_AMOUNT_FIELDS,
  FIRST_HOME_OPTIONS,
  formatManwon,
  isBudgetAmountQuestionId,
  parseManwon,
  type BudgetAmountQuestionId,
} from '@/lib/domain/budget-input'
import {
  ONBOARDING_STEPS,
  TOTAL_STEPS,
  stepHref,
} from '@/lib/domain/onboarding'
import {
  VIEWPOINT_OPTIONS,
  isViewpointQuestionId,
} from '@/lib/domain/viewpoint'
import type { OnboardingFormValues } from './onboarding-form-provider'

const HEADING_ID = 'onboarding-question'
const HINT_ID = 'onboarding-hint'
const ERROR_ID = 'onboarding-error'
const READBACK_ID = 'onboarding-readback'
const UNIT_ID = 'onboarding-unit'

// step은 서버가 주소에서 읽어 내려준 값
//   - 여기서 주소를 다시 읽지 않음
//   - 다시 읽으면 서버가 그린 진행률, 제목과 어긋날 수 있음
export function StepQuestion({ step }: { step: number }) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const previousStep = useRef(step)
  const question = ONBOARDING_STEPS[step - 1]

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
      {/* key가 없으면 React가 앞 문항의 입력을 그대로 다시 씀
            - 여러 문항에 같은 값(unsure, yes)이 있어 체크 표시가 섞임 */}
      <StepInput key={question.id} step={step} questionId={question.id} />
    </div>
  )
}

function StepInput({ step, questionId }: { step: number; questionId: string }) {
  if (isViewpointQuestionId(questionId)) {
    return (
      <ChoiceStep
        step={step}
        questionId={questionId}
        name={`viewpoint.${questionId}`}
        options={VIEWPOINT_OPTIONS[questionId]}
      />
    )
  }
  if (isBudgetAmountQuestionId(questionId)) {
    return <AmountStep step={step} questionId={questionId} />
  }
  return (
    <ChoiceStep
      step={step}
      questionId={questionId}
      name="budget.firstHome"
      options={FIRST_HOME_OPTIONS}
    />
  )
}

type ChoiceFieldName =
  `viewpoint.${keyof OnboardingFormValues['viewpoint']}` | 'budget.firstHome'

function ChoiceStep({
  step,
  questionId,
  name,
  options,
}: {
  step: number
  questionId: string
  name: ChoiceFieldName
  options: readonly { id: string; label: string }[]
}) {
  const router = useRouter()
  const { register, control } = useFormContext<OnboardingFormValues>()
  const answer = useWatch({ control, name })

  return (
    <>
      <div
        role="radiogroup"
        aria-labelledby={HEADING_ID}
        aria-describedby={answer ? undefined : HINT_ID}
        className="flex flex-col gap-3"
      >
        {options.map((option) => {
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
          {step < TOTAL_STEPS
            ? '하나를 고르면 다음으로 갈 수 있습니다.'
            : '하나를 골라 주세요.'}
        </p>
      )}
      <StepNav
        step={step}
        canGoNext={Boolean(answer)}
        onNext={() => router.push(stepHref(step + 1))}
      />
    </>
  )
}

function AmountStep({
  step,
  questionId,
}: {
  step: number
  questionId: BudgetAmountQuestionId
}) {
  const router = useRouter()
  const { register, control, trigger, formState } =
    useFormContext<OnboardingFormValues>()
  const field = BUDGET_AMOUNT_FIELDS[questionId]
  const name = `budget.${field.name}` as const
  const raw = useWatch({ control, name })
  const error = formState.errors.budget?.[field.name]
  const parsed = parseManwon(raw)

  // 다음 버튼과 Enter가 같은 길을 타도록 form의 submit으로 받음
  async function goNext(event: FormEvent) {
    event.preventDefault()
    if (await trigger(name, { shouldFocus: true })) {
      router.push(stepHref(step + 1))
    }
  }

  return (
    <form noValidate onSubmit={goNext} className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-labelledby={HEADING_ID}
            // 단위도 설명에 연결
            //   - 화면을 보지 않는 사람에게 만원 단위가 전달되는 길은 여기뿐
            aria-describedby={`${UNIT_ID} ${HINT_ID} ${error ? ERROR_ID : READBACK_ID}`}
            aria-invalid={Boolean(error)}
            className="h-12 w-full rounded-lg border border-border bg-background px-4 text-right text-lg tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
            {...register(name, {
              validate: (value) => {
                const result = parseManwon(value)
                return result.ok || AMOUNT_ERROR_MESSAGES[result.reason]
              },
              // 오류가 보이는 동안에만 고칠 때마다 다시 검사
              //   - 처음 입력하는 중에는 오류를 띄우지 않음
              onChange: () => {
                if (error) void trigger(name)
              },
            })}
          />
          <span id={UNIT_ID} className="shrink-0 text-lg">
            만원
          </span>
        </div>
        <p id={HINT_ID} className="text-sm text-muted-foreground">
          {field.hint}
        </p>
        {error ? (
          <p id={ERROR_ID} role="alert" className="text-sm text-destructive">
            {error.message}
          </p>
        ) : (
          <p id={READBACK_ID} aria-live="polite" className="min-h-5 text-sm">
            {parsed.ok ? formatManwon(parsed.value) : ''}
          </p>
        )}
      </div>
      <StepNav step={step} canGoNext />
    </form>
  )
}

// onNext가 없으면 다음 버튼은 감싼 form을 제출
function StepNav({
  step,
  canGoNext,
  onNext,
}: {
  step: number
  canGoNext: boolean
  onNext?: () => void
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
        <Button
          type={onNext ? 'button' : 'submit'}
          size="lg"
          disabled={!canGoNext}
          onClick={onNext}
        >
          다음
        </Button>
      ) : null}
    </nav>
  )
}
