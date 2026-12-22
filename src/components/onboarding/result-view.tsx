'use client'

import { Check } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { Button, buttonVariants } from '@/components/ui/button'
import { config, journey } from '@/lib/config'
import type { BindingConstraint } from '@/lib/domain/budget'
import { formatManwon } from '@/lib/domain/budget-input'
import {
  budgetRequestFrom,
  dsrRepaymentCeilingManwon,
  isSameBudgetRequest,
  type BudgetRequest,
  type BudgetResponse,
} from '@/lib/domain/budget-request'
import { calculateAcquisitionCost } from '@/lib/domain/cost'
import {
  STANCE_STEP_KEYS,
  locateJourney,
  type StanceStepKey,
} from '@/lib/domain/journey'
import { TOTAL_STEPS, stepHref } from '@/lib/domain/onboarding'
import { firstIncompleteStep } from '@/lib/domain/onboarding-draft'
import {
  LEAN_LABELS,
  diagnoseViewpoint,
  resolveDirection,
  type Lean,
  type ViewpointDiagnosis,
} from '@/lib/domain/viewpoint'
import { writeDraft } from './draft-storage'
import {
  useBudgetOutcome,
  useOnboardingDraft,
  type OnboardingFormValues,
} from './onboarding-form-provider'

const { loan, cost } = config.regulation
const { mortgageRate } = config.market
const BUDGET_STEP = 5

export function ResultView({ preview }: { preview: ReactNode }) {
  const router = useRouter()
  const { state } = useOnboardingDraft()
  const { outcome } = useBudgetOutcome()
  const { control, setValue } = useFormContext<OnboardingFormValues>()
  const [viewpoint, budget, chosenDirection] = useWatch({
    control,
    name: ['viewpoint', 'budget', 'chosenDirection'],
  })
  const headingRef = useRef<HTMLHeadingElement>(null)

  const diagnosis = diagnoseViewpoint(viewpoint)
  const request = budgetRequestFrom(budget)
  // 지금의 입력으로 계산한 결과만 보임
  //   - 금액을 고친 뒤 뒤로 가기로 돌아오면 고치기 전의 결과가 남아 있음
  const result =
    outcome !== null &&
    request !== null &&
    isSameBudgetRequest(outcome.request, request)
      ? outcome.result
      : null

  // 답과 계산 결과는 이 탭의 메모리에만 있음
  //   - 새로고침하거나 주소로 바로 들어오면 비어 있어 답할 차례인 단계로 보냄
  //   - 금액은 보존하지 않으므로 여기서 결과를 되살릴 수 없음
  const checking = state.status === 'checking'
  const missing = !checking && (diagnosis === null || result === null)
  const returnStep = firstIncompleteStep({ viewpoint, budget })
  useEffect(() => {
    if (missing) {
      router.replace(stepHref(returnStep))
    }
  }, [missing, returnStep, router])

  // Next.js는 화면을 바꿔도 초점을 누른 버튼에 그대로 둠
  const shown = !checking && !missing
  useEffect(() => {
    if (shown) {
      headingRef.current?.focus()
    }
  }, [shown])

  // 관점을 고르면 누른 버튼이 화면에서 사라짐
  //   - 초점을 옮기지 않으면 키보드 사용자의 초점이 문서 처음으로 돌아감
  const direction =
    diagnosis === null ? null : resolveDirection(diagnosis, chosenDirection)
  const viewpointRef = useRef<HTMLHeadingElement>(null)
  const previousDirection = useRef(direction)
  useEffect(() => {
    if (previousDirection.current === null && direction !== null) {
      viewpointRef.current?.focus()
    }
    previousDirection.current = direction
  }, [direction])

  if (diagnosis === null || request === null || result === null) {
    return null
  }

  function choose(direction: Lean) {
    setValue('chosenDirection', direction)
    writeDraft({ step: TOTAL_STEPS, viewpoint, chosenDirection: direction })
  }

  return (
    <>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-bold outline-none"
      >
        진단 결과
      </h1>
      <ViewpointSection
        diagnosis={diagnosis}
        direction={direction}
        headingRef={viewpointRef}
        onChoose={choose}
      />
      {result.loanManwon > 0 ? (
        <BudgetSection request={request} result={result} />
      ) : (
        <NoLoanSection request={request} result={result} />
      )}
      {preview}
      <JourneySection
        direction={direction}
        bindingConstraint={result.bindingConstraint}
      />
      {result.maxPriceManwon > 0 ? (
        <CostSection priceManwon={result.maxPriceManwon} />
      ) : null}
      <AssumptionSection result={result} />
      <div className="flex flex-col gap-3">
        {result.maxPriceManwon > 0 ? (
          <Link href="/search" className={buttonVariants({ size: 'lg' })}>
            {result.loanManwon > 0
              ? '이 예산으로 단지 보기'
              : '보유 현금만으로 대출 없이 단지 탐색하러 가기'}
          </Link>
        ) : null}
        <Link
          href={stepHref(BUDGET_STEP)}
          className={buttonVariants({ variant: 'outline', size: 'lg' })}
        >
          자금 정보 다시 입력
        </Link>
      </div>
    </>
  )
}

const OTHER: Record<Lean, Lean> = { residence: 'asset', asset: 'residence' }

function manualChoiceReason(diagnosis: ViewpointDiagnosis): string {
  if (diagnosis.direction === 'undecided') {
    return '직접 살지 아직 모르겠다고 답하셨습니다.'
  }
  const plan =
    diagnosis.direction === 'residence'
      ? '직접 살 계획이라고'
      : '직접 살 계획이 아니라고'
  return `${plan} 답하셨지만, 이어진 질문 3개 중 ${diagnosis.opposingCount}개의 답이 ${LEAN_LABELS[OTHER[diagnosis.direction]]} 관점 쪽이었습니다.`
}

// 관점을 앱이 대신 정하지 않는 갈래
//   - 고르기 전에는 한쪽을 미리 선택해 두지 않음
// 정해진 뒤에도 바꾸는 버튼을 항상 둠
function ViewpointSection({
  diagnosis,
  direction,
  headingRef,
  onChoose,
}: {
  diagnosis: ViewpointDiagnosis
  direction: Lean | null
  headingRef: RefObject<HTMLHeadingElement | null>
  onChoose: (direction: Lean) => void
}) {
  if (direction === null) {
    return (
      <section
        aria-labelledby="result-viewpoint"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-2">
          <h2 id="result-viewpoint" className="text-lg font-semibold">
            어느 관점으로 볼지 골라 주세요
          </h2>
          <p className="text-sm text-muted-foreground">
            {manualChoiceReason(diagnosis)} 나중에 언제든 바꿀 수 있습니다.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {(['residence', 'asset'] as const).map((lean) => (
            <Button
              key={lean}
              type="button"
              size="lg"
              variant="outline"
              onClick={() => onChoose(lean)}
            >
              {LEAN_LABELS[lean]} 관점
            </Button>
          ))}
        </div>
      </section>
    )
  }

  return (
    <section
      aria-labelledby="result-viewpoint"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-4 py-3"
    >
      {/* 바꾸는 버튼을 누르면 문장이 바뀌므로 바뀐 내용을 읽어 줌 */}
      <h2
        id="result-viewpoint"
        ref={headingRef}
        tabIndex={-1}
        aria-live="polite"
        className="text-sm outline-none"
      >
        현재 <strong>{LEAN_LABELS[direction]} 관점</strong>으로 보고 있습니다
      </h2>
      <Button
        type="button"
        variant="outline"
        onClick={() => onChoose(OTHER[direction])}
      >
        {LEAN_LABELS[OTHER[direction]]} 관점으로 전환
      </Button>
    </section>
  )
}

const amountCapText = loan.amountCap.tiers
  .map(
    (tier) =>
      `${tier.priceUpToManwon === null ? '그보다 비싼 집은' : `집값 ${formatManwon(tier.priceUpToManwon)} 이하는`} ${formatManwon(tier.capManwon)}`,
  )
  .join(', ')

// 한도를 막은 규제와 그 규제에서 한도가 움직이는 조건
//   - 규제의 숫자는 설정에서 읽음
const BINDING_TEXT: Record<BindingConstraint, readonly [string, string]> = {
  ltv: [
    `이 한도는 LTV(집값 대비 대출 비율 ${loan.ltv.generalPercent}%)에 걸려 있습니다.`,
    '소득이 늘어도 한도는 늘지 않습니다.',
  ],
  first_home_ltv: [
    `이 한도는 생애최초 LTV(집값 대비 대출 비율 ${loan.ltv.firstHomePercent}%)에 걸려 있습니다.`,
    '소득이 늘어도 한도는 늘지 않습니다.',
  ],
  dsr: [
    `이 한도는 DSR(소득 대비 한 해 원리금 비율 ${loan.dsr.limitPercent}%)에 걸려 있습니다.`,
    '빌릴 수 있는 금액은 소득과 기존 대출 상환액이 정합니다.',
  ],
  amount_cap: [
    `이 한도는 대출 금액 상한(${amountCapText})에 걸려 있습니다.`,
    '소득이 늘어도 한도는 늘지 않습니다.',
  ],
}

function AmountList({
  rows,
}: {
  rows: readonly (readonly [string, number])[]
}) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
      {rows.map(([label, manwon]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right tabular-nums">{formatManwon(manwon)}</dd>
        </div>
      ))}
    </dl>
  )
}

function BudgetSection({
  request,
  result,
}: {
  request: BudgetRequest
  result: BudgetResponse
}) {
  const [constraint, consequence] = BINDING_TEXT[result.bindingConstraint]
  return (
    <section aria-labelledby="result-budget" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="result-budget" className="text-sm text-muted-foreground">
          검토 가능한 금액
        </h2>
        <p className="text-3xl font-semibold tabular-nums">
          {formatManwon(result.maxPriceManwon)}
        </p>
      </div>
      <AmountList
        rows={[
          ['보유 현금', request.cashManwon],
          ['대출', result.loanManwon],
        ]}
      />
      <p className="text-sm">
        {constraint}
        <br />
        {consequence}
      </p>
    </section>
  )
}

// 대출이 나오지 않는 이유와 벗어나는 조건
//   - 신용을 평가하는 말을 쓰지 않음
function noLoanReason(request: BudgetRequest, result: BudgetResponse): string {
  if (result.bindingConstraint === 'dsr') {
    const ceiling = dsrRepaymentCeilingManwon(
      request.incomeManwon,
      loan.dsr.limitPercent,
    )
    if (ceiling === 0) {
      return `한 해에 갚는 원리금이 소득의 ${loan.dsr.limitPercent}%를 넘을 수 없는 규제(DSR)가 있어, 입력하신 소득으로는 대출 한도가 나오지 않습니다.`
    }
    return `한 해에 갚는 원리금이 소득의 ${loan.dsr.limitPercent}%를 넘을 수 없는 규제(DSR)가 있습니다. 입력하신 소득에서는 약 ${formatManwon(ceiling)}이고, 기존 대출의 원리금이 이미 그만큼입니다. 기존 대출의 한 해 원리금을 약 ${formatManwon(ceiling)} 아래로 줄이면 대출 한도가 생깁니다.`
  }
  const percent =
    result.bindingConstraint === 'first_home_ltv'
      ? loan.ltv.firstHomePercent
      : loan.ltv.generalPercent
  return `집값의 ${percent}%까지만 빌릴 수 있어 나머지 ${100 - percent}%는 현금이어야 합니다. 보유 현금이 ${formatManwon(request.cashManwon)}이라 대출을 더한 금액이 나오지 않습니다.`
}

function NoLoanSection({
  request,
  result,
}: {
  request: BudgetRequest
  result: BudgetResponse
}) {
  return (
    <section aria-labelledby="result-budget" className="flex flex-col gap-4">
      <h2 id="result-budget" className="text-lg font-semibold">
        현재 입력해 주신 재정 조건 하에서는 대출 실행에 제한이 발생합니다
      </h2>
      <p className="text-sm">{noLoanReason(request, result)}</p>
      {result.maxPriceManwon > 0 ? (
        <AmountList
          rows={[['보유 현금으로 검토 가능한 금액', result.maxPriceManwon]]}
        />
      ) : null}
    </section>
  )
}

const STEP_NAMES = Object.fromEntries(
  journey.steps.map((step) => [step.key, step.name]),
)

const CONSTRAINT_LABELS: Record<BindingConstraint, string> = {
  ltv: 'LTV 제약',
  first_home_ltv: '생애최초 LTV 제약',
  dsr: 'DSR 제약',
  amount_cap: '대출 금액 상한',
}

const NEXT_ACTIONS: Record<StanceStepKey, string> = {
  viewpoint: '어느 관점으로 볼지 고릅니다',
  budget: '예산을 계산합니다',
  search: '이 예산으로 검토 가능한 단지를 봅니다',
  visit: '저장한 단지를 직접 가서 봅니다',
}

// 여정에서 지금 어디인지
//   - 사용자가 체크한 값이 아닌 관점과 예산의 상태에서 계산
//   - 이 화면에서는 저장한 단지와 임장 기록을 세지 않음
function JourneySection({
  direction,
  bindingConstraint,
}: {
  direction: Lean | null
  bindingConstraint: BindingConstraint
}) {
  const position = locateJourney({
    viewpointDecided: direction !== null,
    budgetSaved: true,
    savedComplexCount: 0,
    visitCount: 0,
  })
  const details: Partial<Record<StanceStepKey, string>> = {
    viewpoint: direction === null ? undefined : LEAN_LABELS[direction],
    budget: CONSTRAINT_LABELS[bindingConstraint],
  }

  return (
    <section
      aria-labelledby="result-journey"
      className="flex flex-col gap-4 border-y py-5"
    >
      <h2 id="result-journey" className="sr-only">
        지금 위치
      </h2>
      {/* role="list"를 지우지 말 것
          - Tailwind 기본 스타일이 list-style을 없앰
          - Safari의 VoiceOver는 list-style이 없는 목록을 목록으로 읽지 않음 */}
      <ol role="list" className="grid grid-cols-4 gap-2 text-center text-sm">
        {STANCE_STEP_KEYS.map((key, index) => {
          const isCurrent = position.current === key
          const isDone = position.done[key]
          return (
            <li
              key={key}
              aria-current={isCurrent ? 'step' : undefined}
              className="flex flex-col items-center gap-1"
            >
              <span
                className={
                  isCurrent
                    ? 'flex size-7 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground'
                    : 'flex size-7 items-center justify-center rounded-full border text-muted-foreground'
                }
              >
                {isDone ? <Check aria-hidden className="size-4" /> : index + 1}
              </span>
              <span className={isCurrent ? 'font-semibold' : undefined}>
                {STEP_NAMES[key]}
                {isDone ? <span className="sr-only"> 완료</span> : null}
              </span>
              <span className="min-h-5 text-xs text-muted-foreground">
                {isCurrent ? '지금 여기' : (details[key] ?? '')}
              </span>
            </li>
          )
        })}
      </ol>
      {position.current === null ? null : (
        <p className="text-sm">다음: {NEXT_ACTIONS[position.current]}</p>
      )}
    </section>
  )
}

const AREA_LIMIT = cost.ruralSpecialTax.appliesAboveExclusiveAreaM2

// 검토 가능한 금액의 집을 살 때의 법정 비용
//   - 면적을 모르는 자리라 농어촌특별세는 합계에 넣지 않고 따로 알림
function CostSection({ priceManwon }: { priceManwon: number }) {
  const small = calculateAcquisitionCost(
    { priceManwon, exclusiveAreaM2: AREA_LIMIT },
    cost,
  )
  const large = calculateAcquisitionCost(
    { priceManwon, exclusiveAreaM2: AREA_LIMIT + 1 },
    cost,
  )
  return (
    <section aria-labelledby="result-cost" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="result-cost" className="text-lg font-semibold">
          {formatManwon(priceManwon)}짜리 집을 살 때 따로 드는 법정 비용
        </h2>
        <p className="text-sm text-muted-foreground">
          검토 가능한 금액에 들어 있지 않은 돈입니다.
        </p>
      </div>
      <AmountList
        rows={[
          ['취득세', small.acquisitionTaxManwon],
          ['지방교육세', small.localEducationTaxManwon],
          ['중개보수 상한', small.brokerageFeeCapManwon],
          ['합계', small.totalManwon],
        ]}
      />
      <ul
        role="list"
        className="flex flex-col gap-1 text-sm text-muted-foreground"
      >
        <li>
          전용면적 {AREA_LIMIT}㎡를 넘는 집은 농어촌특별세{' '}
          {formatManwon(large.ruralSpecialTaxManwon)}이 더해집니다.
        </li>
        <li>1주택 취득 기준입니다.</li>
        <li>
          중개보수는 조례 상한 기준입니다. 실제 금액은 협의로 정해집니다 (부가세
          별도)
        </li>
        <li>생애최초 취득세 감면은 반영하지 않았습니다.</li>
      </ul>
    </section>
  )
}

function AssumptionSection({ result }: { result: BudgetResponse }) {
  return (
    <section
      aria-labelledby="result-assumption"
      className="flex flex-col gap-3"
    >
      <h2 id="result-assumption" className="text-lg font-semibold">
        계산에 쓴 가정
      </h2>
      <ul
        role="list"
        className="flex flex-col gap-1 text-sm text-muted-foreground"
      >
        <li>
          금리 연 {mortgageRate.ratePercent}% ({mortgageRate.product},{' '}
          {mortgageRate.month}
          {mortgageRate.preliminary ? ' 잠정치' : ''}). 실제로 받는 금리와 다를
          수 있습니다.
        </li>
        <li>
          DSR은 이 금리에 스트레스 금리 {loan.stressRate.percent}%p를 더해
          계산했습니다.
        </li>
        <li>
          만기 {config.assumptions.termYears}년, 원리금균등상환, 변동금리로
          가정했습니다.
        </li>
        <li>{result.asOf} 기준으로 계산했습니다.</li>
      </ul>
      {result.stressRateInPeriod ? null : (
        <p className="rounded-lg bg-muted px-4 py-3 text-sm">
          스트레스 금리 {loan.stressRate.percent}%p의 적용 기간(
          {loan.stressRate.periodEnd}까지)이 지났습니다. 새 값이 반영되기 전의
          값으로 계산했습니다.
        </p>
      )}
    </section>
  )
}
