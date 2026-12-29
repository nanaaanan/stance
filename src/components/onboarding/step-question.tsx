'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'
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
  budgetRequestFrom,
  budgetResponseSchema,
  isSameBudgetRequest,
} from '@/lib/domain/budget-request'
import { firstIncompleteStep } from '@/lib/domain/onboarding-draft'
import {
  ONBOARDING_STEPS,
  RESULT_HREF,
  TOTAL_STEPS,
  stepHref,
} from '@/lib/domain/onboarding'
import {
  VIEWPOINT_OPTIONS,
  isViewpointQuestionId,
} from '@/lib/domain/viewpoint'
import { ensureAnonymousSession } from '@/lib/supabase/anonymous-session'
import { AmountField } from './amount-field'
import { CashReach } from './cash-reach'
import { uploadViewpoint } from '@/components/viewpoint-upload'
import { writeDraft } from './draft-storage'
import {
  useBudgetOutcome,
  useOnboardingDraft,
  type OnboardingFormValues,
} from './onboarding-form-provider'

const HEADING_ID = 'onboarding-question'
const HINT_ID = 'onboarding-hint'

// 보존한 답 이후의 단계에 들어왔을 때만 보이는 안내
//   - 금액은 보존하지 않아 다시 받아야 함
const REENTER_NOTICE =
  '소득 정보는 대출 한도 계산에만 임시로 쓰고 보안상 저장하지 않습니다. 예산 설정을 마치려면 금액을 다시 한번 입력해 주세요.'

// step은 서버가 주소에서 읽어 내려준 값
//   - 여기서 주소를 다시 읽지 않음
//   - 다시 읽으면 서버가 그린 진행률, 제목과 어긋날 수 있음
export function StepQuestion({ step }: { step: number }) {
  const router = useRouter()
  const { state } = useOnboardingDraft()
  const { control } = useFormContext<OnboardingFormValues>()
  const [viewpoint, budget, chosenDirection] = useWatch({
    control,
    name: ['viewpoint', 'budget', 'chosenDirection'],
  })
  const headingRef = useRef<HTMLHeadingElement>(null)
  // 지금 보이는 화면. 묻는 화면이거나 n단계 질문
  const view = state.status === 'pending' ? 'prompt' : step
  const previousView = useRef(view)
  const question = ONBOARDING_STEPS[step - 1]

  // 앞 질문에 답하지 않은 단계의 주소는 답할 차례인 단계로 돌려보냄
  //   - 답은 브라우저에만 있어 서버의 redirect로는 막을 수 없음
  //   - 보존한 답을 어떻게 할지 정하기 전에는 판단하지 않음
  const ready = state.status === 'ready'
  const nextStep = firstIncompleteStep({ viewpoint, budget })
  const blocked = ready && step > nextStep
  useEffect(() => {
    if (blocked) {
      router.replace(stepHref(nextStep))
    }
  }, [blocked, nextStep, router])

  // 관점 답, 고른 관점, 지금 단계만 보존
  //   - ready 전에 쓰면 보존해 둔 답을 빈 값으로 덮어씀
  const { q1, q2, q3, q4 } = viewpoint
  useEffect(() => {
    if (ready && !blocked && (q1 || q2 || q3 || q4)) {
      const draft = { step, viewpoint: { q1, q2, q3, q4 }, chosenDirection }
      writeDraft(draft)
      // 네 답이 다 찬 뒤로는 서버에도 올림
      //   - 실패는 결과 화면이 다시 올리면서 알림
      void uploadViewpoint(draft)
    }
  }, [ready, blocked, step, q1, q2, q3, q4, chosenDirection])

  // 화면이 바뀌면 질문으로 초점 이동
  //   - Next.js는 화면을 바꿔도 초점을 누른 버튼에 그대로 둠
  //   - 묻는 화면에서 같은 단계의 질문으로 돌아올 때는 누른 버튼이 사라짐
  //   - 처음 들어왔을 때는 옮기지 않음
  useEffect(() => {
    if (previousView.current !== view) {
      previousView.current = view
      headingRef.current?.focus()
    }
  }, [view])

  if (state.status === 'pending') {
    return <ResumePrompt />
  }
  if (blocked) {
    return null
  }

  const resumedPastBudget =
    state.status === 'ready' &&
    state.resumedFromStep !== null &&
    state.resumedFromStep > 5

  return (
    <div key={question.id} className="rise flex flex-1 flex-col gap-8">
      <h1
        id={HEADING_ID}
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-bold outline-none"
      >
        {question.question}
      </h1>
      {resumedPastBudget && isBudgetAmountQuestionId(question.id) ? (
        <p className="rounded-2xl bg-muted px-5 py-4 text-sm text-sub-foreground">
          {REENTER_NOTICE}
        </p>
      ) : null}
      {/* key가 없으면 React가 앞 문항의 입력을 그대로 다시 씀
            - 여러 문항에 같은 값(unsure, yes)이 있어 체크 표시가 섞임 */}
      <StepInput key={question.id} step={step} questionId={question.id} />
    </div>
  )
}

function ResumePrompt() {
  const router = useRouter()
  const { state, resume, startOver } = useOnboardingDraft()
  const headingRef = useRef<HTMLHeadingElement>(null)

  // 질문이 있던 자리에 주소와 문서 제목이 그대로인 채 나타나는 화면
  //   - 초점을 옮기지 않으면 화면을 보지 않는 사람은 바뀐 것을 알 수 없음
  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  if (state.status !== 'pending') {
    return null
  }
  const answeredCount = Object.values(state.draft.viewpoint).filter(
    (answer) => answer !== null,
  ).length

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-bold outline-none"
        >
          이전에 고른 답이 있습니다
        </h1>
        <p className="text-muted-foreground">
          관점 질문 4개 중 {answeredCount}개의 답이 이 브라우저에 남아 있습니다.
          금액은 남기지 않습니다.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <Button
          type="button"
          size="lg"
          onClick={() => router.replace(stepHref(resume()))}
        >
          이어서 하기
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          onClick={() => {
            startOver()
            router.replace(stepHref(1))
          }}
        >
          처음부터 하기
        </Button>
      </div>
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
  return <FirstHomeStep step={step} questionId={questionId} />
}

type SubmitStatus = 'idle' | 'pending' | 'no_session' | 'failed'

const SUBMIT_ERROR_MESSAGES = {
  no_session:
    '계산 결과를 저장할 준비가 되지 않았습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.',
  failed: '예산을 계산하지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
} as const

// 마지막 단계
//   - 답을 고르고 결과 보기를 누르면 서버가 예산을 계산하고 저장
//   - 계산을 결과 화면이 열릴 때가 아닌 버튼을 누를 때 요청
//   - 화면이 열릴 때 요청하면 새로고침과 뒤로 가기마다 저장이 다시 일어남
function FirstHomeStep({
  step,
  questionId,
}: {
  step: number
  questionId: string
}) {
  const router = useRouter()
  const { getValues } = useFormContext<OnboardingFormValues>()
  const { setOutcome } = useBudgetOutcome()
  const [status, setStatus] = useState<SubmitStatus>('idle')
  // 응답을 기다리는 동안 이전 단계로 가면 이 컴포넌트는 화면에서 내려감
  //   - 늦게 온 응답이 사용자를 결과 화면으로 끌고 가면 안 됨
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function submit() {
    const values = getValues()
    const request = budgetRequestFrom(values.budget)
    if (request === null) {
      router.replace(stepHref(firstIncompleteStep(values)))
      return
    }
    setStatus('pending')
    try {
      // 화면 로드 때의 세션 발급이 실패했을 수 있어 여기서 다시 확인
      const hasSession = await ensureAnonymousSession()
      if (!mounted.current) {
        return
      }
      if (!hasSession) {
        setStatus('no_session')
        return
      }
      const response = await fetch('/api/budget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      })
      const body: unknown = response.ok ? await response.json() : null
      if (!mounted.current) {
        return
      }
      if (!response.ok) {
        setStatus(response.status === 401 ? 'no_session' : 'failed')
        return
      }
      const result = budgetResponseSchema.safeParse(body)
      if (!result.success) {
        setStatus('failed')
        return
      }
      // 기다리는 동안 답을 바꿨으면 바꾸기 전의 결과로 넘어가지 않음
      const current = budgetRequestFrom(getValues().budget)
      if (current === null || !isSameBudgetRequest(current, request)) {
        setStatus('idle')
        return
      }
      setOutcome({ request, result: result.data })
      // 저장 전에 받아 둔 화면을 버림
      //   - 뒤로 가기는 브라우저에 남은 화면을 다시 씀
      //   - 버리지 않으면 검색 화면이 저장 전의 예산 없음으로 돌아옴
      router.refresh()
      router.push(RESULT_HREF)
    } catch {
      if (mounted.current) {
        setStatus('failed')
      }
    }
  }

  return (
    <>
      <ChoiceStep
        step={step}
        questionId={questionId}
        name="budget.firstHome"
        options={FIRST_HOME_OPTIONS}
        onFinish={submit}
        finishing={status === 'pending'}
      />
      {status === 'no_session' || status === 'failed' ? (
        <p role="alert" className="text-sm text-destructive">
          {SUBMIT_ERROR_MESSAGES[status]}
        </p>
      ) : null}
    </>
  )
}

type ChoiceFieldName =
  `viewpoint.${keyof OnboardingFormValues['viewpoint']}` | 'budget.firstHome'

function ChoiceStep({
  step,
  questionId,
  name,
  options,
  onFinish,
  finishing = false,
}: {
  step: number
  questionId: string
  name: ChoiceFieldName
  options: readonly { id: string; label: string }[]
  // 마지막 단계에서 다음 대신 하는 일
  onFinish?: () => void
  finishing?: boolean
}) {
  const router = useRouter()
  const { register, control } = useFormContext<OnboardingFormValues>()
  const answer = useWatch({ control, name })
  const advance = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(advance.current), [])

  // 손가락이나 마우스로 고르면 바로 다음 질문으로 넘어감
  //   - 고른 표시가 보인 뒤에 넘어가도록 잠깐 기다림
  //   - 키보드와 읽기 프로그램은 제외. 화살표로 옮길 때마다 화면이 넘어가면 안 됨
  //   - 마지막 단계는 제외. 저장이 일어나는 단계라 버튼으로만 진행
  const byPointer = useRef(false)
  function advanceOnPick() {
    clearTimeout(advance.current)
    const pointed = byPointer.current
    byPointer.current = false
    if (onFinish || !pointed) return
    advance.current = setTimeout(() => router.push(stepHref(step + 1)), 280)
  }

  return (
    <>
      <div
        role="radiogroup"
        aria-labelledby={HEADING_ID}
        aria-describedby={HINT_ID}
        className="flex flex-col gap-3"
      >
        {options.map((option) => {
          const inputId = `${questionId}-${option.id}`
          return (
            <label
              key={option.id}
              htmlFor={inputId}
              onPointerDown={() => {
                byPointer.current = true
              }}
              className="pressable flex min-h-16 cursor-pointer items-center gap-3.5 rounded-2xl bg-muted px-5 py-4 text-base font-medium text-grey-800 has-checked:bg-primary-soft has-checked:font-semibold has-checked:text-primary-soft-foreground has-checked:inset-ring-2 has-checked:inset-ring-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/40"
            >
              <input
                id={inputId}
                type="radio"
                value={option.id}
                className="size-5.5 shrink-0 appearance-none rounded-full border-[1.5px] border-grey-500 bg-white transition-[border-width,border-color] checked:border-[7px] checked:border-primary"
                {...register(name)}
                onClick={advanceOnPick}
              />
              <span>{option.label}</span>
            </label>
          )
        })}
      </div>
      <p id={HINT_ID} className="text-sm text-muted-foreground">
        {step < TOTAL_STEPS
          ? '하나를 고르면 다음 질문으로 넘어갑니다.'
          : '하나를 고르면 결과를 볼 수 있습니다.'}
      </p>
      <StepNav
        step={step}
        canGoNext={Boolean(answer) && !finishing}
        onNext={onFinish ?? (() => router.push(stepHref(step + 1)))}
        nextLabel={
          onFinish ? (finishing ? '계산하는 중' : '결과 보기') : undefined
        }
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
    <form noValidate onSubmit={goNext} className="flex flex-1 flex-col gap-8">
      <AmountField
        labelledBy={HEADING_ID}
        idPrefix="onboarding"
        hint={field.hint}
        errorMessage={error?.message}
        readback={parsed.ok ? formatManwon(parsed.value) : ''}
        registration={register(name, {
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
      {field.name === 'cash' ? (
        <CashReach cashManwon={parsed.ok ? parsed.value : null} />
      ) : null}
      <StepNav step={step} canGoNext />
    </form>
  )
}

// onNext가 없으면 다음 버튼은 감싼 form을 제출
function StepNav({
  step,
  canGoNext,
  onNext,
  nextLabel = '다음',
}: {
  step: number
  canGoNext: boolean
  onNext?: () => void
  nextLabel?: string
}) {
  return (
    <nav
      aria-label="단계 이동"
      className="bottom-cta mt-auto flex items-center gap-2.5 md:mt-0 md:justify-between"
    >
      {step > 1 ? (
        <Link
          href={stepHref(step - 1)}
          className={buttonVariants({
            variant: 'outline',
            size: 'lg',
            className: 'w-24 md:w-auto',
          })}
        >
          이전
        </Link>
      ) : (
        <span className="hidden md:block" />
      )}
      <Button
        type={onNext ? 'button' : 'submit'}
        size="lg"
        className="flex-1 md:min-w-40 md:flex-none"
        disabled={!canGoNext}
        onClick={onNext}
      >
        {nextLabel}
      </Button>
    </nav>
  )
}
