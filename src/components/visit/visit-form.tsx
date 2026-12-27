'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useId, useState, type ReactNode } from 'react'
import { useForm, useWatch, type UseFormRegisterReturn } from 'react-hook-form'
import { ViewpointBanner } from '@/components/search/viewpoint-banner'
import { Button } from '@/components/ui/button'
import { formatManwon, parseManwon } from '@/lib/domain/budget-input'
import type { ComplexKey } from '@/lib/domain/my-list'
import { LEAN_LABELS, type Lean } from '@/lib/domain/viewpoint'
import {
  answersFromForm,
  createdVisitHref,
  VISIT_OPTIONS,
  visitHref,
  type OnboardingQuote,
  type VisitChoiceField,
  type VisitFormValues,
} from '@/lib/domain/visit'
import { ensureAnonymousSession } from '@/lib/supabase/anonymous-session'

const INPUT =
  'h-11 rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive'

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null
}

// 하나를 고르는 항목
//   - 맨 앞의 "기록 안 함"을 지우지 말 것
//     - 라디오는 한번 고르면 사용자가 비울 수 없음
//     - 이 선택지가 없으면 잘못 고른 답을 되돌릴 길이 없음
function ChoiceField({
  legend,
  field,
  registration,
  children,
}: {
  legend: string
  field: VisitChoiceField
  registration: UseFormRegisterReturn
  children?: ReactNode
}) {
  const options: readonly { id: string; label: string }[] = [
    { id: '', label: '기록 안 함' },
    ...VISIT_OPTIONS[field],
  ]
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.id}
            className="flex min-h-11 cursor-pointer items-center rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              value={option.id}
              className="sr-only"
              {...registration}
            />
            {option.label}
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  )
}

function InputField({
  label,
  hint,
  unit,
  errorMessage,
  registration,
  type = 'text',
  inputMode,
  wide = false,
}: {
  label: string
  hint?: string
  unit?: string
  errorMessage?: string
  registration: UseFormRegisterReturn
  type?: 'text' | 'datetime-local'
  inputMode?: 'numeric' | 'text'
  wide?: boolean
}) {
  const id = useId()
  const describedBy = [
    unit ? `${id}-unit` : null,
    hint ? `${id}-hint` : null,
    errorMessage ? `${id}-error` : null,
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type={type}
          inputMode={inputMode}
          autoComplete="off"
          aria-describedby={describedBy || undefined}
          aria-invalid={Boolean(errorMessage)}
          className={`${INPUT} ${wide ? 'w-full' : 'w-full max-w-64'}`}
          {...registration}
        />
        {unit ? (
          <span id={`${id}-unit`} className="shrink-0 text-sm">
            {unit}
          </span>
        ) : null}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={errorMessage} />
    </div>
  )
}

// 온보딩에서 고른 답을 그대로 인용
//   - 기록과 맞는지를 판정하는 말을 붙이지 않음
function Quote({ quote }: { quote: OnboardingQuote | null }) {
  return (
    <p className="rounded-lg bg-muted px-4 py-3 text-sm">
      {quote === null ? (
        '온보딩 답 미확인'
      ) : (
        <>
          처음에 &quot;{quote.question}&quot;라는 질문에{' '}
          <strong className="font-semibold">&quot;{quote.answer}&quot;</strong>
          라고 답하셨습니다.
        </>
      )}
    </p>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-6 border-t pt-6">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

type Status =
  | { kind: 'saved' }
  | { kind: 'failed'; message: string }
  | { kind: 'exists'; visitId: string }
  // 읽은 뒤 다른 곳에서 고쳐진 기록
  //   - updatedAt은 서버에 있는 지금의 표시
  | { kind: 'conflict'; updatedAt: string }

const FAILED = '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'

export function VisitForm({
  visitId,
  updatedAt,
  target,
  viewpoint,
  currentDirection,
  initial,
  quotes,
  stressHref,
  justCreated = false,
}: {
  // 아직 만들지 않은 기록이면 null
  visitId: string | null
  // 기록을 읽을 때의 표시
  //   - 아직 만들지 않은 기록이면 null
  updatedAt: string | null
  target: ComplexKey
  // 항목을 정하는 관점
  //   - 이미 쓴 기록은 기록을 만들 때의 관점
  //   - 지금의 관점이 달라져도 항목은 바뀌지 않음
  viewpoint: Lean
  currentDirection: Lean | null
  initial: VisitFormValues
  quotes: Record<'q2' | 'q3' | 'q4', OnboardingQuote | null>
  // 단지 상세의 상환 부담을 보는 주소
  stressHref: string
  // 방금 만든 기록으로 옮겨 온 화면이면 true
  justCreated?: boolean
}) {
  const router = useRouter()
  const [status, setStatus] = useState<Status | null>(
    justCreated ? { kind: 'saved' } : null,
  )
  const [createdId, setCreatedId] = useState<string | null>(null)
  // 고쳐쓰기에 실어 보낼 표시
  //   - 처음 뜰 때의 값으로 시작하고 내 저장의 응답과 "내 답으로 저장"으로만 바뀜
  //   - router.refresh()로 내려온 updatedAt을 따라가게 바꾸지 말 것
  //     - 화면의 답은 옛것인데 표시만 새것이 되어 다른 곳의 저장을 덮음
  const [token, setToken] = useState(updatedAt)
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<VisitFormValues>({ defaultValues: initial })
  const [viewpointSame, negoManwon] = useWatch({
    control,
    name: ['viewpointSame', 'negoManwon'],
  })
  const nego = parseManwon(negoManwon)
  // 보내는 동안과 새 기록의 주소로 옮겨 가는 동안은 고치지 못하게 잠금
  //   - 그 사이에 고친 값은 서버에 가지 않았는데 저장된 것처럼 보임
  const locked = isSubmitting || (visitId === null && createdId !== null)

  // sendToken은 이번 요청에 실을 표시
  async function save(values: VisitFormValues, sendToken: string | null) {
    setStatus(null)
    const result = answersFromForm(viewpoint, values)
    if (!result.ok) {
      const fields = Object.keys(result.errors) as (keyof VisitFormValues)[]
      fields.forEach((field, index) => {
        setError(
          field,
          { type: 'manual', message: result.errors[field] },
          { shouldFocus: index === 0 },
        )
      })
      setStatus({
        kind: 'failed',
        message: '다시 적어야 하는 칸이 있어 저장하지 않았습니다.',
      })
      return
    }
    try {
      // 세션은 화면이 뜬 뒤에 발급되어 그 전에 누르면 아직 없을 수 있음
      if (!(await ensureAnonymousSession())) {
        setStatus({ kind: 'failed', message: FAILED })
        return
      }
      // 만들기와 고쳐쓰기를 따로 보냄
      //   - 저장 당시 값은 만들 때 한번만 남음
      const response = await fetch('/api/visit', {
        method: visitId === null ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          visitId === null
            ? {
                aptSeq: target.aptSeq,
                groupId: target.groupId,
                answers: result.answers,
              }
            : {
                id: visitId,
                updatedAt: sendToken,
                answers: result.answers,
              },
        ),
      })
      const body: unknown = await response.json().catch(() => null)
      const read = (name: string): string | null => {
        if (typeof body !== 'object' || body === null) return null
        const value = (body as Record<string, unknown>)[name]
        return typeof value === 'string' ? value : null
      }
      const newToken = read('updatedAt')
      if (response.ok) {
        setStatus({ kind: 'saved' })
        if (newToken !== null) setToken(newToken)
        const newId = read('visitId')
        // 새로 만든 기록은 기록의 주소로 옮김
        //   - 옮기지 않으면 다음 저장이 또 만들기로 감
        if (visitId === null && newId !== null) {
          setCreatedId(newId)
          router.replace(createdVisitHref(newId))
        } else {
          router.refresh()
        }
        return
      }
      const error = read('error')
      const existingId = read('visitId')
      if (error === 'exists' && existingId !== null) {
        setStatus({ kind: 'exists', visitId: existingId })
      } else if (error === 'conflict' && newToken !== null) {
        // 표시는 "내 답으로 저장"을 누를 때 바꿈
        //   - 여기서 바꾸면 저장을 한번 더 누르는 것만으로 덮임
        setStatus({ kind: 'conflict', updatedAt: newToken })
      } else if (error === 'viewpoint_changed' || error === 'no_viewpoint') {
        setStatus({
          kind: 'failed',
          message:
            '관점이 바뀌어 항목을 다시 불러왔습니다. 항목을 확인한 뒤 다시 저장해 주세요.',
        })
        router.refresh()
      } else if (error === 'not_found') {
        setStatus({
          kind: 'failed',
          message:
            '기록이나 단지를 찾지 못해 저장하지 못했습니다. 저장한 단지 목록에서 다시 열어 주세요.',
        })
      } else {
        setStatus({ kind: 'failed', message: FAILED })
      }
    } catch {
      setStatus({ kind: 'failed', message: FAILED })
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit((values) => save(values, token))}
      className="flex flex-col gap-8"
    >
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-8">
        {currentDirection !== null && currentDirection !== viewpoint ? (
          <p className="rounded-lg bg-muted px-4 py-3 text-sm">
            이 기록은 {LEAN_LABELS[viewpoint]} 관점으로 쓰기 시작한 기록입니다.
            지금은 {LEAN_LABELS[currentDirection]} 관점으로 보고 있지만 항목은
            처음 그대로입니다.
          </p>
        ) : null}

        <Section title="방문 정보">
          <InputField
            label="방문 시각"
            type="datetime-local"
            hint="한국 시각으로 적습니다."
            errorMessage={errors.visitedAt?.message}
            registration={register('visitedAt')}
          />
          <ChoiceField
            legend="날씨"
            field="weather"
            registration={register('weather')}
          />
          <InputField
            label="본 층"
            unit="층"
            inputMode="text"
            hint="채광과 소음은 층마다 달라 함께 적어 둡니다. 지하는 -1처럼 적습니다."
            errorMessage={errors.floor?.message}
            registration={register('floor')}
          />
        </Section>

        {viewpoint === 'residence' ? (
          <Section title="거주 관점으로 본 것">
            <Quote quote={quotes.q3} />
            <ChoiceField
              legend="거실과 안방의 채광"
              field="lightLevel"
              registration={register('lightLevel')}
            />
            <ChoiceField
              legend="실제 향"
              field="facing"
              registration={register('facing')}
            />
            <ChoiceField
              legend="창문을 열었을 때 소음"
              field="noiseLevel"
              registration={register('noiseLevel')}
            />
            <InputField
              label="소음원"
              hint="예: 큰길, 학교 운동장, 철길"
              wide
              errorMessage={errors.noiseSource?.message}
              registration={register('noiseSource')}
            />
            <ChoiceField
              legend="단지 입구에서 동 현관까지 경사"
              field="slope"
              registration={register('slope')}
            />
          </Section>
        ) : (
          <Section title="자산 관점으로 본 것">
            <InputField
              label="중개사가 말한 지금 전세 매물 수"
              unit="건"
              inputMode="numeric"
              errorMessage={errors.jeonseListingCount?.message}
              registration={register('jeonseListingCount')}
            />
            <InputField
              label="매물 수를 확인한 중개사 수"
              unit="곳"
              inputMode="numeric"
              errorMessage={errors.jeonseAgentCount?.message}
              registration={register('jeonseAgentCount')}
            />
            <InputField
              label="중개사가 말한, 최근 성사된 거래의 네고 폭"
              unit="만원"
              inputMode="numeric"
              hint={
                nego.ok
                  ? `${formatManwon(nego.value)}으로 읽었습니다.`
                  : '5000만원은 5000으로 적습니다.'
              }
              errorMessage={errors.negoManwon?.message}
              registration={register('negoManwon')}
            />
            <Quote quote={quotes.q2} />
            <ChoiceField
              legend="집값이 20% 내리고 금리가 2%p 오르면 버티는가"
              field="stressAnswer"
              registration={register('stressAnswer')}
            >
              <p className="text-sm text-muted-foreground">
                <Link
                  href={stressHref}
                  className="tap-area font-medium underline underline-offset-4"
                >
                  단지 상세의 상환 부담
                </Link>
                을 본 뒤에 답합니다.
              </p>
            </ChoiceField>
          </Section>
        )}

        <Section title="마무리">
          <div className="flex flex-col gap-2">
            <label htmlFor="visit-memo" className="text-sm font-medium">
              메모
            </label>
            <textarea
              id="visit-memo"
              rows={5}
              aria-invalid={Boolean(errors.memo)}
              aria-describedby={errors.memo ? 'visit-memo-error' : undefined}
              className={`${INPUT} h-auto w-full py-2`}
              {...register('memo')}
            />
            <FieldError id="visit-memo-error" message={errors.memo?.message} />
          </div>
          {viewpoint === 'asset' ? <Quote quote={quotes.q4} /> : null}
          <ChoiceField
            legend="다음 행동"
            field="nextAction"
            registration={register('nextAction')}
          />
          <ChoiceField
            legend="이 집을 보고도 관점이 같습니까?"
            field="viewpointSame"
            registration={register('viewpointSame')}
          >
            {viewpointSame === 'no' ? (
              <div className="flex flex-col gap-2 pt-2">
                <p className="text-sm text-muted-foreground">
                  이 답만으로는 관점이 바뀌지 않습니다. 바꾸려면 아래에서
                  전환합니다.
                  {visitId === null
                    ? ' 전환하면 위의 항목이 새 관점의 항목으로 바뀝니다.'
                    : ' 이미 쓴 기록의 항목은 그대로 남습니다.'}
                </p>
                <ViewpointBanner refreshOnChange />
              </div>
            ) : null}
          </ChoiceField>
        </Section>
      </fieldset>

      <div className="flex flex-col gap-3 border-t pt-6">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" disabled={locked}>
            {isSubmitting ? '저장하는 중' : '저장'}
          </Button>
          <Link
            href="/my"
            className="tap-area text-sm underline underline-offset-4"
          >
            저장한 단지로 돌아가기
          </Link>
        </div>
        {/* 저장 결과를 화면을 보지 않는 사람에게도 알림 */}
        <div aria-live="polite" className="min-h-5 text-sm">
          {status?.kind === 'saved' ? <p>저장했습니다.</p> : null}
          {status?.kind === 'failed' ? (
            <p className="text-destructive">{status.message}</p>
          ) : null}
          {status?.kind === 'conflict' ? (
            <div className="flex flex-col gap-3">
              <p>
                다른 탭이나 기기에서 이 기록을 먼저 고쳐 저장하지 않았습니다.
                지금 적은 답은 이 화면에 남아 있습니다.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={locked}
                  onClick={() => window.location.reload()}
                >
                  최신 내용 불러오기
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={locked}
                  onClick={() =>
                    void handleSubmit((values) =>
                      save(values, status.updatedAt),
                    )()
                  }
                >
                  내 답으로 저장
                </Button>
              </div>
              <p className="text-muted-foreground">
                최신 내용을 불러오면 지금 적은 답은 사라집니다.
              </p>
            </div>
          ) : null}
          {status?.kind === 'exists' ? (
            <p>
              이 단지에는 이미 쓴 기록이 있어 새로 만들지 않았습니다.{' '}
              <Link
                href={visitHref(status.visitId)}
                className="tap-area font-medium underline underline-offset-4"
              >
                쓴 기록 열기
              </Link>
            </p>
          ) : null}
        </div>
      </div>
    </form>
  )
}
