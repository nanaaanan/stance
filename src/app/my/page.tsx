import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { BudgetUnsetNote } from '@/components/data-state/budget-unset-note'
import { JourneyPosition } from '@/components/journey-position'
import { AccountLink } from '@/components/my/account-link'
import { DemoSeedButton, ExampleNotice } from '@/components/my/demo-seed'
import { MyList } from '@/components/my/my-list'
import { OutsideSteps } from '@/components/my/outside-steps'
import { ViewpointBanner } from '@/components/search/viewpoint-banner'
import { StateMessage } from '@/components/state-message'
import { buttonVariants } from '@/components/ui/button'
import { config, districts } from '@/lib/config'
import { loadMy, type MyData } from '@/lib/data/my'
import { formatManwon } from '@/lib/domain/budget-input'
import { locateJourney, type StanceStepKey } from '@/lib/domain/journey'
import { LEAN_LABELS } from '@/lib/domain/viewpoint'

export const metadata: Metadata = {
  title: '저장한 단지 | stance',
}

const LINK = 'tap-area font-medium underline underline-offset-4'

function NextAction({
  current,
  answered,
}: {
  current: StanceStepKey
  // 관점 답은 있고 직접 고르는 일만 남은 상태
  answered: boolean
}) {
  if (current === 'viewpoint') {
    return answered ? (
      <>위에서 어느 관점으로 볼지 고릅니다</>
    ) : (
      <Link href="/onboarding" className={LINK}>
        관점을 진단합니다
      </Link>
    )
  }
  if (current === 'budget') {
    return (
      <Link href="/onboarding" className={LINK}>
        예산을 계산합니다
      </Link>
    )
  }
  if (current === 'search') {
    return (
      <Link href="/search" className={LINK}>
        검색에서 단지를 열어 저장합니다
      </Link>
    )
  }
  return <>저장한 단지를 직접 가서 봅니다</>
}

// 여정의 위치는 관점, 예산, 저장과 기록이 모두 읽혔을 때만 계산
//   - 읽지 못한 값을 없는 것으로 세면 지난 단계가 안 지난 것으로 보임
function Journey({ data }: { data: MyData }) {
  const { budget, viewpoint, list } = data
  if (!budget.ok || !viewpoint.ok || !list.ok) {
    return (
      <p className="border-y py-5 text-sm">
        지금 위치를 계산하지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
      </p>
    )
  }
  const { counts } = list
  const position = locateJourney({
    viewpointDecided: viewpoint.direction !== null,
    budgetSaved: budget.budget !== null,
    savedComplexCount: counts.savedCount,
    visitCount: counts.visitCount,
  })
  const details: Partial<Record<StanceStepKey, string>> = {
    viewpoint:
      viewpoint.direction === null
        ? undefined
        : LEAN_LABELS[viewpoint.direction],
    budget:
      budget.budget === null
        ? undefined
        : formatManwon(budget.budget.maxPriceManwon),
    search: counts.savedCount > 0 ? `저장 ${counts.savedCount}곳` : undefined,
    visit:
      counts.visitCount === 0
        ? undefined
        : counts.revisitCount > 0
          ? `기록 ${counts.visitCount}곳\n재방문 ${counts.revisitCount}`
          : `기록 ${counts.visitCount}곳`,
  }
  return (
    <JourneyPosition
      headingId="my-journey"
      position={position}
      details={details}
    >
      {position.current === null ? null : (
        <p className="text-sm">
          다음:{' '}
          <NextAction
            current={position.current}
            answered={viewpoint.answered}
          />
        </p>
      )}
    </JourneyPosition>
  )
}

export default async function MyPage() {
  // 요청 때 그리는 화면임을 먼저 알림
  //   - 빌드 때의 미리 그리기는 cookies()에서 예외를 던져 멈추는 방식
  await connection()
  const data = await loadMy(config.regulation.cost)
  if (!data.budget.ok) console.error('예산 읽기 실패:', data.budget.code)
  if (!data.viewpoint.ok) console.error('관점 읽기 실패:', data.viewpoint.code)
  if (!data.list.ok) console.error('저장 목록 읽기 실패:', data.list.code)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 md:py-10">
      <h1 className="text-2xl font-bold">저장한 단지</h1>
      <ViewpointBanner refreshOnChange />
      <Journey data={data} />
      <AccountLink />

      <section aria-labelledby="my-list" className="flex flex-col gap-3">
        <h2 id="my-list" className="sr-only">
          저장한 단지 목록
        </h2>
        {!data.list.ok ? (
          <p className="text-sm">
            저장한 단지를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
          </p>
        ) : data.list.rows.length === 0 ? (
          <StateMessage
            title="저장한 단지가 없습니다"
            description="검색에서 단지를 열고 저장하면 여기에 모입니다."
            heading="h3"
          >
            <div className="flex flex-col items-center gap-4">
              <Link href="/search" className={buttonVariants()}>
                단지 검색하기
              </Link>
              <DemoSeedButton />
            </div>
          </StateMessage>
        ) : (
          <>
            {!data.budget.ok ? (
              <p className="text-sm">
                저장한 예산을 불러오지 못해 판정 없이 보입니다.
              </p>
            ) : data.budget.budget === null ? (
              <BudgetUnsetNote />
            ) : null}
            {data.list.rows.some((row) => row.item.example) ? (
              <ExampleNotice />
            ) : null}
            <MyList
              rows={data.list.rows}
              districts={districts}
              now={new Date()}
            />
          </>
        )}
      </section>

      <OutsideSteps />
    </div>
  )
}
