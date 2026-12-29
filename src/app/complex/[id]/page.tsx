import { StreetView } from '@/components/complex/street-view'
import { KAKAO_MAP_KEY } from '@/lib/kakao-map'
import { ChevronLeft } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { cache } from 'react'
import {
  GroupSummaryView,
  type Alternatives,
  type BudgetState,
} from '@/components/complex/group-summary'
import {
  Indicators,
  type NearestState,
  type JeonseState,
  type ManagementState,
} from '@/components/complex/indicators'
import { SaveButton } from '@/components/complex/save-button'
import {
  StressCard,
  type StressBasis,
  type StressBudget,
} from '@/components/complex/stress-card'
import { TradeList } from '@/components/complex/trade-list'
import { MissingValue } from '@/components/data-state/missing-value'
import { HelpTip } from '@/components/ui/help-tip'
import { ViewpointBanner } from '@/components/search/viewpoint-banner'
import { config, districts, journey } from '@/lib/config'
import {
  getComplexAreas,
  getComplexHeader,
  getComplexNearest,
  getComplexTrades,
  getComplexKapt,
  getGroupJeonseRatio,
  type ComplexHeaderResult,
} from '@/lib/data/complex'
import { countGroups, isGroupWithin } from '@/lib/data/search'
import { loadDataAsOf } from '@/lib/data/search-list'
import { readSessionBudget } from '@/lib/data/session-budget'
import { readSessionSaved } from '@/lib/data/session-saved'
import { priceCeilings } from '@/lib/domain/affordability'
import {
  approvalYear,
  buildAreaTabs,
  formatDealDate,
  groupedAreas,
  isAptSeq,
  MAX_TRADE_PAGES,
  parseDetailParams,
  pendingSince,
  pickTab,
  tabFilter,
  tabName,
  TRADE_PAGE_SIZE,
} from '@/lib/domain/complex-detail'
import {
  crossingSentence,
  latestChange,
  latestValidTrade,
  statsWindow,
  summarizeGroup,
  thinNote,
} from '@/lib/domain/complex-indicators'
import { calculateAcquisitionCost } from '@/lib/domain/cost'
import { describeDataState } from '@/lib/domain/data-state'
import { managementInfo } from '@/lib/domain/kapt-info'
import { jeonseRatio } from '@/lib/domain/rent-indicators'
import { alternativeCount, formatAsOfDate } from '@/lib/domain/search-list'
import { bandOfArea } from '@/lib/domain/search-query'
import { createPublicClient } from '@/lib/supabase/public'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

// 제목과 본문이 같은 단지를 읽음
//   - 한 요청 안에서 조회를 한번으로 줄임
//   - 공개 데이터라 쿠키 없는 클라이언트로 읽음
const loadHeader = cache(
  async (aptSeq: string): Promise<ComplexHeaderResult> => {
    try {
      return await getComplexHeader(createPublicClient(), aptSeq)
    } catch (error) {
      console.error(
        '단지 읽기 중 예외:',
        error instanceof Error ? error.name : typeof error,
      )
      return { ok: false, code: 'exception' }
    }
  },
)

// 주소의 번호를 조회에 넣기 전에 모양부터 확인
async function readAptSeq(params: Props['params']): Promise<string | null> {
  // 받은 값을 다시 디코딩하지 말 것
  //   - 이미 디코딩된 값이라 % 한 글자만 와도 예외
  const { id } = await params
  return isAptSeq(id) ? id : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const aptSeq = await readAptSeq(params)
  const header = aptSeq === null ? null : await loadHeader(aptSeq)
  const name = header?.ok ? header.complex?.aptName : null
  return { title: name ? `${name} | stance` : '단지 | stance' }
}

// 거래신고 기한(일)
//   - 설정에 없으면 null
const REPORT_DEADLINE_DAYS =
  journey.steps.find((step) => step.key === 'contract')?.deadlineDays ?? null

// 예산 안에 드는 다른 곳의 수
//   - 세지 못하면 안내를 붙이지 않음
//     - 덧붙이는 정보의 실패로 화면을 막지 않음
async function loadAlternatives(
  supabase: ReturnType<typeof createPublicClient>,
  input: {
    aptSeq: string
    groupId: string
    minAreaM2: number
    sggCd: string
    districtName: string
    budgetManwon: number
  },
): Promise<Alternatives | null> {
  const areaBand = bandOfArea(input.minAreaM2)
  if (areaBand === null) return null
  const ceilings = priceCeilings(input.budgetManwon, config.regulation.cost)
  const [within, self] = await Promise.all([
    countGroups(supabase, {
      request: { section: 'within', ceilings },
      filters: { sggCd: input.sggCd, areaBand },
    }),
    isGroupWithin(supabase, {
      aptSeq: input.aptSeq,
      groupId: input.groupId,
      ceilings,
    }),
  ])
  if (!within.ok || !self.ok) {
    console.error(
      '대안 개수 읽기 실패:',
      within.ok ? (self.ok ? '' : self.code) : within.code,
    )
    return null
  }
  const count = alternativeCount(within.total, self.within)
  return count === null
    ? null
    : {
        count,
        selfExcluded: self.within,
        sggCd: input.sggCd,
        districtName: input.districtName,
        areaBand,
      }
}

// 실거래에는 호가와 매물이 없어 확인할 곳을 따로 알림
const LISTING_URL = 'https://fin.land.naver.com/'

// 한 평형의 지표를 세려고 읽는 거래 수의 상한
//   - API가 한 요청에 주는 행 수와 같음
const INDICATOR_TRADE_LIMIT = MAX_TRADE_PAGES * TRADE_PAGE_SIZE

export default async function ComplexPage({ params, searchParams }: Props) {
  // 요청 때 그리는 화면임을 먼저 알림
  //   - 빌드 때의 미리 그리기는 cookies()에서 예외를 던져 멈추는 방식
  await connection()
  const aptSeq = await readAptSeq(params)
  if (aptSeq === null) notFound()

  const header = await loadHeader(aptSeq)
  if (header.ok && header.complex === null) notFound()
  if (!header.ok) {
    console.error('단지 읽기 실패:', header.code)
    return (
      <div className="bg-surface">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 py-8">
          <h1 className="px-1 pb-2 text-2xl font-bold">단지</h1>
          <p className="rounded-3xl bg-card p-5 text-sm md:p-7">
            단지 정보를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
          </p>
        </div>
      </div>
    )
  }
  const complex = header.complex!
  const detail = parseDetailParams(await searchParams)
  const supabase = createPublicClient()

  const [areas, asOf, budgetResult, nearestResult, kaptResult] =
    await Promise.all([
      getComplexAreas(supabase, aptSeq),
      loadDataAsOf(),
      readSessionBudget(),
      getComplexNearest(supabase, aptSeq),
      getComplexKapt(supabase, aptSeq),
    ])
  if (!budgetResult.ok) console.error('예산 읽기 실패:', budgetResult.code)
  if (!nearestResult.ok) console.error('거리 읽기 실패:', nearestResult.code)
  if (!kaptResult.ok) console.error('관리정보 읽기 실패:', kaptResult.code)
  const management: ManagementState = kaptResult.ok
    ? { state: 'ready', info: managementInfo(kaptResult.row) }
    : { state: 'failed' }
  const budget: BudgetState = !budgetResult.ok
    ? { state: 'failed' }
    : budgetResult.budget === null
      ? { state: 'unset' }
      : { state: 'set', manwon: budgetResult.budget.maxPriceManwon }
  const stressBudget: StressBudget = !budgetResult.ok
    ? { state: 'failed' }
    : budgetResult.budget === null
      ? { state: 'unset' }
      : {
          state: 'set',
          cashManwon: budgetResult.budget.cashManwon,
          maxPriceManwon: budgetResult.budget.maxPriceManwon,
        }
  const nearest: NearestState = !nearestResult.ok
    ? { state: 'failed' }
    : nearestResult.nearest === null
      ? { state: 'no_coords' }
      : { state: 'found', nearest: nearestResult.nearest }
  if (!areas.ok) console.error('면적 읽기 실패:', areas.code)
  const areaRows = areas.ok ? areas.areas : []
  const grouped = groupedAreas(areaRows)

  // 가장 최근 거래 한건과 평형 밖의 거래 한건
  //   - 앞의 것으로 처음 열 탭을 정함
  //   - 뒤의 것이 있으면 면적 표에 없는 면적의 거래도 볼 탭을 둠
  const [latest, outside] = await Promise.all([
    getComplexTrades(supabase, { aptSeq, filter: null, limit: 1 }),
    grouped.length === 0
      ? null
      : getComplexTrades(supabase, {
          aptSeq,
          filter: { notIn: grouped },
          limit: 1,
        }),
  ])
  const tabs = buildAreaTabs(
    areaRows,
    outside !== null && outside.ok && outside.total > 0,
  )
  const active = pickTab(
    tabs,
    detail.tab,
    latest.ok ? (latest.rows[0]?.areaM2 ?? null) : null,
  )

  // 지표는 최근 1년 전체를 세어야 해서 보이는 쪽수보다 넓게 읽음
  // 저장하는 단위는 단지와 표시그룹
  //   - 그 밖의 면적 탭과 탭이 없는 단지는 표시그룹 없이 단지만 저장
  const saveTarget = {
    aptSeq,
    groupId: active?.kind === 'group' ? active.id : null,
  }
  const [trades, savedState, rentResult] = await Promise.all([
    getComplexTrades(supabase, {
      aptSeq,
      filter: active === null ? null : tabFilter(active),
      limit: INDICATOR_TRADE_LIMIT,
    }),
    readSessionSaved(saveTarget),
    active?.kind === 'group'
      ? getGroupJeonseRatio(supabase, { aptSeq, groupId: active.id })
      : null,
  ])
  if (!trades.ok) console.error('거래 읽기 실패:', trades.code)
  if (!savedState.ok) console.error('저장 여부 읽기 실패:', savedState.code)
  if (rentResult !== null && !rentResult.ok) {
    console.error('전세가율 읽기 실패:', rentResult.code)
  }

  const asOfIso = asOf.ok ? asOf.asOf : null
  const districtName =
    districts.find((district) => district.code === complex.sggCd)?.name ??
    complex.sggCd

  // 평형으로 묶인 탭만 요약
  //   - 그 밖의 탭은 면적이 섞여 있어 가격 범위가 뜻을 잃음
  const group = active?.kind === 'group' ? active : null
  const now = new Date()
  const window = statsWindow(now)
  const rent: JeonseState | null =
    group === null || rentResult === null
      ? null
      : !rentResult.ok
        ? { state: 'failed', groupName: tabName(group) }
        : {
            state: 'ready',
            groupName: tabName(group),
            jeonse: jeonseRatio(rentResult.row, now),
          }
  const fitInput = {
    window,
    budgetManwon: budget.state === 'set' ? budget.manwon : null,
    policy: config.regulation.cost,
  }
  // 읽은 거래가 1년 창을 다 덮는지
  //   - 상한에 걸려 잘렸으면 건수를 세지 않음
  const oldest = trades.ok ? trades.rows.at(-1) : undefined
  const coversWindow =
    trades.ok &&
    (trades.rows.length >= trades.total ||
      (oldest !== undefined &&
        oldest.dealDate.slice(0, 7).replace('-', '') < window.startYm))
  // 잘린 목록에서 비교할 거래를 못 찾은 것은 거래가 모자란 것과 다름
  const change = trades.ok ? latestChange(trades.rows) : null
  const comparable =
    trades.ok && (change !== null || trades.rows.length >= trades.total)
  // 상환 부담의 기준은 고른 평형의 가장 최근 유효 거래
  const basisTrade =
    group !== null && trades.ok ? latestValidTrade(trades.rows) : null
  // 잘린 목록에서 유효 거래를 못 찾은 것은 없는 것과 다름
  const stressBasis: StressBasis =
    group === null
      ? { state: 'none' }
      : !trades.ok || (basisTrade === null && trades.rows.length < trades.total)
        ? { state: 'unavailable' }
        : basisTrade === null
          ? { state: 'none' }
          : {
              state: 'found',
              groupName: tabName(group),
              dealDate: basisTrade.dealDate,
              priceManwon: basisTrade.amountManwon,
              costManwon: calculateAcquisitionCost(
                {
                  priceManwon: basisTrade.amountManwon,
                  exclusiveAreaM2: basisTrade.areaM2,
                },
                config.regulation.cost,
              ).totalManwon,
            }
  const summary =
    group !== null && trades.ok && coversWindow
      ? summarizeGroup(trades.rows, fitInput)
      : null
  const thin =
    summary?.kind === 'traded' && trades.ok
      ? thinNote(trades.rows, {
          validCount: summary.validCount,
          asOfIso,
          deadlineDays: REPORT_DEADLINE_DAYS,
        })
      : null
  const alternatives =
    thin !== null && group !== null && budget.state === 'set'
      ? await loadAlternatives(supabase, {
          aptSeq,
          groupId: group.id,
          minAreaM2: Math.min(...group.areas),
          sggCd: complex.sggCd,
          districtName,
          budgetManwon: budget.manwon,
        })
      : null
  const asOfDate = formatAsOfDate(asOfIso)
  const since =
    REPORT_DEADLINE_DAYS === null
      ? null
      : pendingSince(asOfIso, REPORT_DEADLINE_DAYS)
  const builtYear = approvalYear(complex.approvalDate)
  const tradesTitle = (
    <h2 id="complex-trades" className="text-xl font-bold">
      매매 실거래
    </h2>
  )

  return (
    <div className="bg-surface">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 py-8 max-md:pb-28 md:py-10">
        {/* 등장 움직임(rise)을 주지 말 것
            - transform이 걸리면 안쪽의 화면 고정 저장 줄이 이 상자를 기준으로 붙음 */}
        <Link
          href={`/search?sgg=${complex.sggCd}`}
          className="tap-area pressable inline-flex items-center gap-0.5 self-start text-sm font-semibold text-primary-soft-foreground"
        >
          <ChevronLeft aria-hidden className="size-4" />
          {districtName} 검색으로
        </Link>
        <ViewpointBanner />
        <div className="flex flex-col gap-4 px-1 pt-3 pb-3">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
            <div className="flex flex-col gap-2">
              <h1 className="text-2xl font-bold">{complex.aptName}</h1>
              <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                <div className="flex gap-2">
                  <dt>준공연도</dt>
                  <dd className="font-semibold text-sub-foreground tabular-nums">
                    {builtYear !== null ? (
                      `${builtYear}년`
                    ) : (
                      <MissingValue reason="단지 명부에서 사용승인일을 확인하지 못했습니다." />
                    )}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt>세대수</dt>
                  <dd className="font-semibold text-sub-foreground tabular-nums">
                    {complex.households !== null ? (
                      `${complex.households}세대`
                    ) : (
                      <MissingValue reason="단지 명부에서 세대수를 확인하지 못했습니다." />
                    )}
                  </dd>
                </div>
              </dl>
            </div>
            {trades.ok ? (
              // 폰에서는 화면 아래에 붙여 스크롤해도 저장할 수 있게 함
              //   - 아래 여백은 맨 바깥 div의 max-md:pb-28과 짝
              <div className="max-md:fixed max-md:inset-x-0 max-md:bottom-(--tab-bar-h) max-md:z-30 max-md:border-t max-md:border-grey-200 max-md:bg-background max-md:px-5 max-md:py-2.5 max-md:[&_button[aria-pressed]]:h-12 max-md:[&_button[aria-pressed]]:flex-1">
                <SaveButton
                  key={`${saveTarget.aptSeq}|${saveTarget.groupId ?? ''}`}
                  target={saveTarget}
                  initialSaved={savedState.ok ? savedState.saved : null}
                  saveLabel={
                    active?.kind === 'group'
                      ? `${tabName(active)} 저장`
                      : '단지 저장'
                  }
                  showListLink
                  help="detail"
                />
              </div>
            ) : null}
          </div>
        </div>
        {KAKAO_MAP_KEY !== '' &&
        complex.lat !== null &&
        complex.lon !== null ? (
          <StreetView lat={complex.lat} lon={complex.lon} />
        ) : null}

        <section
          aria-labelledby="complex-stress"
          className="rise flex flex-col gap-3 pt-6"
          style={{ '--i': 2 } as React.CSSProperties}
        >
          <h2 id="complex-stress" className="px-1 text-xl font-bold">
            상환 부담
          </h2>
          <div className="rounded-3xl bg-card p-5 md:p-7">
            <StressCard
              basis={stressBasis}
              budget={stressBudget}
              policy={{
                mortgageRatePercent: config.market.mortgageRate.ratePercent,
                termYears: config.assumptions.termYears,
                dsrLimitPercent: config.regulation.loan.dsr.limitPercent,
              }}
              scenario={config.assumptions.stressScenario}
            />
          </div>
        </section>

        <section
          aria-labelledby="complex-indicators"
          className="rise flex flex-col gap-3 pt-6"
          style={{ '--i': 3 } as React.CSSProperties}
        >
          <h2 id="complex-indicators" className="px-1 text-xl font-bold">
            지표
          </h2>
          <div className="rounded-3xl bg-card p-5 md:p-7">
            <Indicators
              nearest={nearest}
              metersPerMinute={config.assumptions.walkMetersPerMinute}
              // 거래를 읽지 못했거나 다 읽지 못했으면 직전 거래 비교를 내지 않음
              //   - 거래가 모자란 것으로 읽히지 않게 함
              groupName={group !== null && comparable ? tabName(group) : null}
              change={change}
              crossing={
                trades.ok && coversWindow
                  ? crossingSentence(trades.rows, fitInput)
                  : null
              }
              rent={rent}
              management={management}
            />
          </div>
        </section>

        <section
          aria-labelledby="complex-trades"
          className="flex flex-col gap-3 pt-6"
        >
          <div className="relative flex flex-col gap-1 px-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {since !== null ? (
                <HelpTip
                  label="신고 기한 안내"
                  anchor="parent"
                  note={`${formatDealDate(since)} 이후 계약은 신고 기한 안입니다. ${describeDataState({ kind: 'count_pending' }).message}`}
                >
                  {tradesTitle}
                </HelpTip>
              ) : (
                tradesTitle
              )}
              <p className="text-xs text-muted-foreground tabular-nums">
                {asOfDate
                  ? `데이터 기준 ${asOfDate}`
                  : '데이터 기준일을 확인하지 못했습니다'}
              </p>
            </div>
          </div>
          {trades.ok ? (
            <TradeList
              aptSeq={aptSeq}
              tabs={tabs}
              active={active}
              trades={trades.rows.slice(0, detail.pages * TRADE_PAGE_SIZE)}
              total={trades.total}
              pages={detail.pages}
              asOf={asOfIso}
              reportDeadlineDays={REPORT_DEADLINE_DAYS}
              summary={
                summary !== null ? (
                  <GroupSummaryView
                    summary={summary}
                    budget={budget}
                    thin={thin}
                    alternatives={alternatives}
                  />
                ) : null
              }
            />
          ) : (
            <p className="rounded-3xl bg-card p-5 text-sm md:p-7">
              거래 목록을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
            </p>
          )}
        </section>

        <p className="px-1 pt-3 text-sm text-muted-foreground">
          여기서는 신고된 실거래만 보여 드립니다. 지금 나와 있는 매물과 호가는{' '}
          <a
            href={LISTING_URL}
            target="_blank"
            rel="noreferrer"
            className="tap-area underline underline-offset-4"
          >
            네이버페이 부동산에서 확인
          </a>
          해 보세요.
        </p>
      </div>
    </div>
  )
}
