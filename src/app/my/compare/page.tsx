import type { Metadata } from 'next'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { BudgetUnsetNote } from '@/components/data-state/budget-unset-note'
import { FactBadge } from '@/components/data-state/fact-badge'
import { MissingValue } from '@/components/data-state/missing-value'
import { buttonVariants } from '@/components/ui/button'
import { districts } from '@/lib/config'
import { loadCompareScreen, type CompareItem } from '@/lib/data/visit-compare'
import { detailHref, UNGROUPED_TAB } from '@/lib/domain/complex-detail'
import { statsFreshness } from '@/lib/domain/search-query'
import { LEAN_LABELS } from '@/lib/domain/viewpoint'
import { quoteOnboarding, visitHref } from '@/lib/domain/visit'
import {
  COMPARE_MAX,
  COMPARE_MIN,
  COMPARE_PARAM,
  compareRows,
  parseCompareParams,
  type CompareCell,
} from '@/lib/domain/visit-compare'

export const metadata: Metadata = {
  title: '임장 기록 비교 | stance',
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const SURFACE = 'min-h-[calc(100dvh-3.5rem)] bg-surface'
const SHELL = 'mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 py-8 md:py-10'
const EMPTY_LABELS = { unanswered: '기록 안 함', not_applicable: '해당 없음' }

function Cell({ cell }: { cell: CompareCell }) {
  if ('missing' in cell) return <MissingValue reason={cell.missing} />
  if ('empty' in cell) {
    return (
      <span className="text-muted-foreground">{EMPTY_LABELS[cell.empty]}</span>
    )
  }
  return (
    <span className="flex flex-col items-start gap-1">
      <span>{cell.text}</span>
      {cell.badge !== undefined ? <FactBadge>{cell.badge}</FactBadge> : null}
      {cell.note !== undefined ? (
        <span className="text-xs text-muted-foreground">{cell.note}</span>
      ) : null}
    </span>
  )
}

function ColumnHead({ item }: { item: CompareItem }) {
  const { visit } = item
  const districtName =
    districts.find((district) => district.code === item.sggCd)?.name ?? null
  return (
    <th scope="col" className="px-2 py-3 text-left align-top font-normal">
      <span className="flex flex-col items-start gap-1">
        <Link
          href={detailHref(visit.aptSeq, {
            tab: visit.groupId ?? UNGROUPED_TAB,
            pages: 1,
          })}
          className="text-base font-bold underline underline-offset-4"
        >
          {item.aptName}
        </Link>
        <span className="text-xs text-muted-foreground">
          {districtName ?? item.sggCd}
          {item.groupLabel !== null ? `, 전용 ${item.groupLabel}㎡` : null}
        </span>
        {visit.isExample ? <FactBadge>예시</FactBadge> : null}
        <FactBadge>{`${LEAN_LABELS[visit.answers.viewpoint]} 관점`}</FactBadge>
        <Link
          href={visitHref(visit.id)}
          className="text-xs underline underline-offset-4"
        >
          기록 보기
        </Link>
      </span>
    </th>
  )
}

export default async function ComparePage({ searchParams }: Props) {
  // 요청 때 그리는 화면임을 먼저 알림
  //   - 빌드 때의 미리 그리기는 cookies()에서 예외를 던져 멈추는 방식
  await connection()
  const params = parseCompareParams((await searchParams)[COMPARE_PARAM])
  if (params.kind === 'bad') notFound()
  if (params.kind === 'count') {
    return (
      <div className={SURFACE}>
        <div className={SHELL}>
          <h1 className="text-2xl font-bold">임장 기록 비교</h1>
          <p className="text-sm text-sub-foreground">
            임장 기록이 있는 단지를 {COMPARE_MIN}곳에서 {COMPARE_MAX}곳까지 골라
            나란히 봅니다.
          </p>
          <Link
            href="/my"
            className={`${buttonVariants({ size: 'lg' })} mt-3 md:self-start`}
          >
            저장한 단지에서 고르기
          </Link>
        </div>
      </div>
    )
  }

  const screen = await loadCompareScreen(params.visitIds)
  // 없는 기록과 남의 기록을 같은 화면으로 답함
  if (screen.kind === 'not_found') notFound()
  if (screen.kind === 'failed') {
    return (
      <div className={SURFACE}>
        <div className={SHELL}>
          <h1 className="text-2xl font-bold">임장 기록 비교</h1>
          <p className="rounded-3xl bg-card p-5 text-sm md:px-7">
            임장 기록을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
          </p>
        </div>
      </div>
    )
  }

  const { items, stored } = screen
  const rows = compareRows(
    items.map((item) => ({
      answers: item.visit.answers,
      snapshot: item.visit.snapshot,
      now: item.now,
      households: item.households,
    })),
    { budgetFailed: screen.budgetFailed },
  )
  const now = new Date()
  const stale = items.some(
    (item) => statsFreshness(item.now.price.window_end_ym, now) === 'stale',
  )
  const viewpoints = new Set(items.map((item) => item.visit.answers.viewpoint))
  const answers =
    stored === null
      ? null
      : { q1: stored.q1, q2: stored.q2, q3: stored.q3, q4: stored.q4 }
  // 거주 기록에는 3번 질문을, 자산 기록에는 4번과 2번 질문을 인용
  const quotes = [
    ...(viewpoints.has('residence') ? [quoteOnboarding('q3', answers)] : []),
    ...(viewpoints.has('asset')
      ? [quoteOnboarding('q4', answers), quoteOnboarding('q2', answers)]
      : []),
  ].filter((quote) => quote !== null)

  return (
    <div className={SURFACE}>
      <div className={SHELL}>
        <header className="mb-2 flex flex-col gap-2">
          <h1 className="text-2xl font-bold">임장 기록 비교</h1>
          <Link
            href="/my"
            className="tap-area inline-flex items-center gap-0.5 self-start text-sm font-semibold text-primary-soft-foreground"
          >
            저장한 단지로 돌아가기
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </header>

        <section
          aria-labelledby="compare-onboarding"
          className="flex flex-col gap-3 rounded-3xl bg-card p-5 md:p-7"
        >
          <h2 id="compare-onboarding" className="text-lg font-bold">
            온보딩에서 고른 답
          </h2>
          {quotes.length === 0 ? (
            <p className="text-sm text-muted-foreground">온보딩 답 미확인</p>
          ) : (
            <dl className="flex flex-col gap-3 text-sm break-keep">
              {quotes.map((quote) => (
                <div key={quote.question} className="flex flex-col gap-0.5">
                  <dt className="text-sub-foreground">{quote.question}</dt>
                  <dd className="font-semibold">{quote.answer}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        <section
          aria-labelledby="compare-table"
          className="flex flex-col gap-3 rounded-3xl bg-card p-5 md:p-7"
        >
          <h2 id="compare-table" className="text-lg font-bold">
            기록 나란히 보기
          </h2>
          {stale ? (
            <p className="rounded-2xl bg-muted px-5 py-4 text-sm">
              가격과 거래건수는 지난 갱신 때의 값입니다. 이번 달 갱신이 아직
              반영되지 않았습니다.
            </p>
          ) : null}
          {!screen.budgetFailed && items[0].now.budget === null ? (
            <BudgetUnsetNote />
          ) : null}
          {items.some((item) => item.visit.isExample) ? (
            <p className="text-sm text-muted-foreground">
              예시 표시가 붙은 열은 체험용으로 넣은 기록입니다. 실제 방문 내용이
              아닙니다.
            </p>
          ) : null}
          {/* 좁은 화면에서는 표만 옆으로 밀어 봄
            - tabIndex를 지우지 말 것
            - 키보드만 쓰는 사람이 밀어 볼 방법이 없어짐
            - 이름을 바깥 section과 같게 두지 말 것
            - 같은 이름의 영역이 둘이면 스크린 리더가 구분하지 못함 */}
          <div
            role="region"
            aria-label="비교 표"
            tabIndex={0}
            className="overflow-x-auto rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <table className="w-full min-w-[36rem] table-fixed border-collapse text-sm break-keep">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="w-1/5 py-3 pr-2">
                    <span className="sr-only">항목</span>
                  </th>
                  {items.map((item) => (
                    <ColumnHead key={item.visit.id} item={item} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.label}
                    className="border-b border-border align-top last:border-b-0"
                  >
                    <th
                      scope="row"
                      className="py-3 pr-2 text-left font-normal text-sub-foreground"
                    >
                      {row.label}
                      {row.hint !== undefined ? (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {row.hint}
                        </span>
                      ) : null}
                    </th>
                    {row.cells.map((cell, index) => (
                      <td key={items[index].visit.id} className="px-2 py-3">
                        <Cell cell={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
