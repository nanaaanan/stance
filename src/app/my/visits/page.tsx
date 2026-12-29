import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import type { ReactNode } from 'react'
import { BudgetUnsetNote } from '@/components/data-state/budget-unset-note'
import { ExampleNotice } from '@/components/my/demo-seed'
import { MyList } from '@/components/my/my-list'
import { ViewpointBanner } from '@/components/search/viewpoint-banner'
import { StateMessage } from '@/components/state-message'
import { buttonVariants } from '@/components/ui/button'
import { HelpTip, HelpTipLink } from '@/components/ui/help-tip'
import { config, districts } from '@/lib/config'
import { loadMy } from '@/lib/data/my'

export const metadata: Metadata = {
  title: '임장기록 | stance',
}

const STEPS: { name: string; help: ReactNode | null }[] = [
  {
    name: '단지 저장',
    help: (
      <>
        <HelpTipLink href="/search">검색 페이지</HelpTipLink>에서 단지를 찾아
        저장합니다.
      </>
    ),
  },
  {
    name: '임장 기록 쓰기',
    help: (
      <>
        <HelpTipLink href="/my">저장단지</HelpTipLink> 목록에서 단지를 골라 임장
        기록을 쓰면 이 목록에 추가됩니다.
      </>
    ),
  },
  { name: '이 목록에 추가', help: null },
]

// 제목 옆 버튼은 관점 카드의 버튼과 폭과 오른쪽 끝이 같음
const ACTION_WIDTH = 'md:w-40'

// 임장 기록이 있는 단지만 모아 보는 화면
//   - 저장단지와 같은 읽기와 같은 줄 모양을 씀. 줄을 따로 만들면 두 화면이 어긋남
export default async function VisitsPage() {
  // 요청 때 그리는 화면임을 먼저 알림
  //   - 빌드 때의 미리 그리기는 cookies()에서 예외를 던져 멈추는 방식
  await connection()
  const data = await loadMy(config.regulation.cost)
  if (!data.budget.ok) console.error('예산 읽기 실패:', data.budget.code)
  if (!data.list.ok) console.error('저장 목록 읽기 실패:', data.list.code)
  // 기록은 저장한 단지에서 시작. 저장한 단지가 없으면 검색으로 보내고 그 이유를 알림
  const writeHref =
    data.list.ok && data.list.rows.length > 0
      ? '/my'
      : '/search?notice=save-first'
  const rows = data.list.ok
    ? data.list.rows.filter((row) => row.item.visit !== null)
    : []

  return (
    <div className="min-h-[calc(100dvh-3.5rem)] bg-surface">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 py-8 md:py-10">
        <ViewpointBanner refreshOnChange />
        <header className="mt-3 mb-2 flex items-center justify-between gap-3 pr-3 md:pr-5">
          <h1 className="text-2xl font-bold">임장기록</h1>
          {/* 빈 상태에는 가운데에 같은 버튼이 있어 위쪽 것은 숨김 */}
          {rows.length > 0 ? (
            <Link
              href={writeHref}
              className={buttonVariants({ className: ACTION_WIDTH })}
            >
              임장기록 쓰기
            </Link>
          ) : null}
        </header>
        <ol
          aria-label="임장기록을 쓰는 순서"
          className="relative flex flex-wrap justify-around gap-x-2 gap-y-3 rounded-3xl bg-card px-3 py-4 text-center text-[0.8125rem] font-semibold whitespace-nowrap md:p-5 md:text-sm"
        >
          {STEPS.map((step, index) => (
            <li key={step.name} className="flex flex-col items-center gap-1.5">
              <span
                aria-hidden="true"
                className="flex size-7 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-soft-foreground"
              >
                {index + 1}
              </span>
              {step.help !== null ? (
                <HelpTip
                  label={`${step.name} 안내`}
                  note={step.help}
                  anchor="parent"
                  className="gap-1.5"
                >
                  {step.name}
                </HelpTip>
              ) : (
                step.name
              )}
            </li>
          ))}
        </ol>
        <section aria-labelledby="visit-list" className="flex flex-col gap-3">
          <h2 id="visit-list" className="sr-only">
            임장 기록이 있는 단지 목록
          </h2>
          {!data.list.ok ? (
            <p className="rounded-3xl bg-card p-5 text-sm md:px-7">
              임장 기록을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
            </p>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center rounded-3xl bg-card">
              <StateMessage
                title="임장 기록이 없습니다"
                description="다녀온 단지를 적어 두면 두 곳 이상을 나란히 비교할 수 있습니다."
                heading="h3"
              >
                <div className="flex w-full max-w-xs flex-col gap-3">
                  <Link
                    href={writeHref}
                    className={buttonVariants({ size: 'lg' })}
                  >
                    임장기록 쓰기
                  </Link>
                </div>
              </StateMessage>
            </div>
          ) : (
            <>
              {!data.budget.ok ? (
                <p className="rounded-2xl bg-card px-5 py-4 text-sm">
                  저장한 예산을 불러오지 못해 판정 없이 보입니다.
                </p>
              ) : data.budget.budget === null ? (
                <BudgetUnsetNote />
              ) : null}
              {rows.some((row) => row.item.example) ? <ExampleNotice /> : null}
              <MyList rows={rows} districts={districts} now={new Date()} />
            </>
          )}
        </section>
      </div>
    </div>
  )
}
