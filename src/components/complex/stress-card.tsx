'use client'

import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useId } from 'react'
import { useViewpoint } from '@/components/search/use-viewpoint'
import {
  AMOUNT_ERROR_MESSAGES,
  formatManwon,
  parseManwon,
} from '@/lib/domain/budget-input'
import { formatDealDate } from '@/lib/domain/complex-detail'
import { describeDataState } from '@/lib/domain/data-state'
import {
  assessStress,
  formatMonthly,
  limitAnswerSentence,
  STRUCTURE_LABELS,
  type StressPolicy,
  type StressScenario,
} from '@/lib/domain/stress'
import type { Lean } from '@/lib/domain/viewpoint'
import { LensNoteView } from './lens'
import { useStressInputs, type StressInputs } from './stress-input-store'

// 계산의 기준이 되는 거래
//   - none: 그 평형에 유효 거래가 없음
//   - unavailable: 거래를 읽지 못했거나 다 읽지 못해 있는지 모름
export type StressBasis =
  | {
      state: 'found'
      groupName: string
      dealDate: string
      priceManwon: number
      costManwon: number
    }
  | { state: 'none' }
  | { state: 'unavailable' }

export type StressBudget =
  | { state: 'set'; cashManwon: number; maxPriceManwon: number }
  | { state: 'unset' }
  | { state: 'failed' }

// 같은 금액을 관점마다 다르게 읽는 한 줄
const SHARE_NOTES: Record<Lean, string> = {
  residence: '사는 동안 매달 감당할 금액입니다',
  asset: '보유하는 동안 드는 비용으로 계산에 넣을 금액입니다',
}

type Props = {
  basis: StressBasis
  budget: StressBudget
  policy: StressPolicy
  scenario: StressScenario
}

export function StressCard(props: Props) {
  const [inputs, setInputs] = useStressInputs()
  const viewpoint = useViewpoint()
  return (
    <StressCardView
      {...props}
      inputs={inputs}
      onChange={setInputs}
      lean={
        viewpoint.read && viewpoint.viewpoint.kind === 'set'
          ? viewpoint.viewpoint.direction
          : null
      }
      choseLimit={viewpoint.read && viewpoint.draft?.viewpoint.q2 === 'limit'}
    />
  )
}

function AmountInput({
  label,
  hint,
  value,
  onChange,
}: {
  label: string
  hint: string
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  const parsed = parseManwon(value)
  const error =
    value.trim() !== '' && !parsed.ok
      ? AMOUNT_ERROR_MESSAGES[parsed.reason]
      : null
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-sub-foreground">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-describedby={`${id}-unit ${id}-note`}
          aria-invalid={error !== null}
          className="h-14 w-full rounded-2xl border border-input bg-background px-4 text-right text-base font-semibold tabular-nums outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 aria-invalid:border-destructive"
        />
        <span id={`${id}-unit`} className="shrink-0 text-base font-semibold">
          만원
        </span>
      </div>
      <p
        id={`${id}-note`}
        role={error !== null ? 'alert' : undefined}
        className={
          error !== null
            ? 'text-xs text-destructive'
            : 'text-xs text-muted-foreground'
        }
      >
        {error ?? (parsed.ok ? formatManwon(parsed.value) : hint)}
      </p>
    </div>
  )
}

function Row({
  label,
  now,
  stressed,
}: {
  label: string
  now: string
  stressed: string
}) {
  return (
    <tr className="border-t border-border">
      <th
        scope="row"
        className="h-11 text-left font-normal text-sub-foreground"
      >
        {label}
      </th>
      <td className="h-11 pl-2 text-right tabular-nums">{now}</td>
      <td className="h-11 pl-2 text-right font-bold tabular-nums">
        {stressed}
      </td>
    </tr>
  )
}

export function StressCardView({
  basis,
  budget,
  policy,
  scenario,
  inputs,
  onChange,
  lean,
  choseLimit,
}: Props & {
  inputs: StressInputs
  onChange: (next: Partial<StressInputs>) => void
  lean: Lean | null
  choseLimit: boolean
}) {
  if (budget.state === 'unset') {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-sm text-sub-foreground">
          {describeDataState({ kind: 'budget_unset' }).message}
        </p>
        <Link
          href="/onboarding"
          className="tap-area pressable inline-flex items-center gap-0.5 text-sm font-semibold text-primary-soft-foreground"
        >
          예산 계산하기
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
    )
  }
  if (budget.state === 'failed') {
    return (
      <p className="text-sm text-sub-foreground">
        저장한 예산을 불러오지 못해 상환 부담을 계산하지 않았습니다.
      </p>
    )
  }
  if (basis.state === 'unavailable') {
    return (
      <p className="text-sm text-sub-foreground">
        거래를 불러오지 못해 상환 부담을 계산하지 않았습니다. 잠시 뒤 새로 고쳐
        주세요.
      </p>
    )
  }
  if (basis.state === 'none') {
    return (
      <p className="text-sm text-sub-foreground">
        이 평형에 기준으로 삼을 유효한 거래가 없어 상환 부담을 계산하지
        않았습니다.
      </p>
    )
  }

  const total = basis.priceManwon + basis.costManwon
  const basisLine = (
    <p className="text-sm text-sub-foreground tabular-nums">
      {basis.groupName}의 가장 최근 유효 거래 {formatManwon(basis.priceManwon)}{' '}
      ({formatDealDate(basis.dealDate)} 계약)을 기준으로 했습니다.
    </p>
  )
  // 검토 가능한 금액은 규제 한도를 모두 지키는 가장 큰 금액
  //   - 그보다 큰 총액은 규제 안에서 빌릴 수 없는 돈이라 상환을 계산하지 않음
  if (total > budget.maxPriceManwon) {
    return (
      <div className="flex flex-col gap-2">
        {basisLine}
        <p className="text-sm tabular-nums">
          부대비용을 더한 {formatManwon(total)}이 검토 가능한 금액{' '}
          {formatManwon(budget.maxPriceManwon)}을 넘어 상환 부담을 계산하지
          않았습니다.
        </p>
      </div>
    )
  }

  const income = parseManwon(inputs.income)
  const existingDebt = parseManwon(inputs.existingDebt)
  const result =
    income.ok && existingDebt.ok
      ? assessStress(
          {
            priceManwon: basis.priceManwon,
            costManwon: basis.costManwon,
            cashManwon: budget.cashManwon,
            incomeManwon: income.value,
            existingDebtManwon: existingDebt.value,
          },
          policy,
          scenario,
        )
      : null

  return (
    <div className="flex flex-col gap-6">
      {basisLine}
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountInput
          label="연소득"
          hint="이 화면의 계산에만 쓰고 저장하지 않습니다."
          value={inputs.income}
          onChange={(value) => onChange({ income: value })}
        />
        <AmountInput
          label="기존 대출의 연간 원리금"
          hint="없으면 0을 넣어 주세요. 저장하지 않습니다."
          value={inputs.existingDebt}
          onChange={(value) => onChange({ existingDebt: value })}
        />
      </div>

      {/* 영역을 항상 두고 안의 내용만 바꿈
            - 내용과 함께 새로 생긴 영역은 읽어 주지 않는 보조기기가 있음 */}
      <div aria-live="polite">
        {result === null ? (
          <p className="rounded-2xl bg-muted px-5 py-4 text-sm text-muted-foreground">
            두 값을 넣으면 월 상환액과 가격 {scenario.priceDropPercent}% 하락,
            금리 {scenario.rateRisePercentPoint}%p 상승 때의 변화를 보여
            드립니다.
          </p>
        ) : result.kind === 'no_loan' ? (
          <p className="text-sm">
            보유 현금으로 집값과 부대비용을 모두 낼 수 있어 대출 없이 살 수 있는
            금액입니다.
          </p>
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <p className="text-base break-keep tabular-nums">
                대출{' '}
                <span className="text-lg font-bold whitespace-nowrap tabular-nums">
                  {formatManwon(result.loanManwon)}
                </span>
                , 월 상환액{' '}
                <span className="text-lg font-bold whitespace-nowrap tabular-nums">
                  {formatMonthly(result.now.monthlyManwon, formatManwon)}
                </span>
                {result.incomeSharePercent !== null
                  ? ` (한 해 상환액은 연소득의 ${result.incomeSharePercent}%)`
                  : null}
              </p>
              <LensNoteView notes={SHARE_NOTES} lean={lean} />
            </div>
            <div className="rounded-2xl bg-muted px-3.5 py-3 md:px-5 md:py-4">
              <table className="w-full table-fixed text-sm">
                <caption className="pb-2 text-left text-sm font-semibold text-sub-foreground">
                  가격 {scenario.priceDropPercent}% 하락, 금리{' '}
                  {scenario.rateRisePercentPoint}%p 상승 때
                </caption>
                <thead>
                  <tr className="text-muted-foreground">
                    <td className="w-[40%]" />
                    <th
                      scope="col"
                      className="w-[30%] pb-2 text-right font-normal"
                    >
                      지금
                    </th>
                    <th
                      scope="col"
                      className="w-[30%] pb-2 text-right font-normal"
                    >
                      나빠지면
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <Row
                    label="월 상환액"
                    now={formatMonthly(result.now.monthlyManwon, formatManwon)}
                    stressed={formatMonthly(
                      result.stressed.monthlyManwon,
                      formatManwon,
                    )}
                  />
                  <Row
                    label="담보 대비 대출"
                    now={`${result.now.loanToValuePercent}%`}
                    stressed={`${result.stressed.loanToValuePercent}%`}
                  />
                  <Row
                    label="상환 구조"
                    now={STRUCTURE_LABELS[result.now.structure]}
                    stressed={STRUCTURE_LABELS[result.stressed.structure]}
                  />
                </tbody>
              </table>
            </div>
            {choseLimit ? (
              <p className="text-sm">
                {limitAnswerSentence(result, formatManwon)}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground tabular-nums">
              금리 {policy.mortgageRatePercent}%, {policy.termYears}년
              원리금균등 상환으로 계산했습니다. 상환 구조는 DSR 규제의 상환
              상한(연소득의 {policy.dsrLimitPercent}%)에서 기존 원리금을 뺀
              금액으로 원리금과 이자를 감당하는지 본 것입니다.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
