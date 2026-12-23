import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { TradeList } from '@/components/complex/trade-list'
import { MissingValue } from '@/components/data-state/missing-value'
import { ViewpointBanner } from '@/components/search/viewpoint-banner'
import { districts, journey } from '@/lib/config'
import {
  getComplexAreas,
  getComplexHeader,
  getComplexTrades,
  type ComplexHeaderResult,
} from '@/lib/data/complex'
import { loadDataAsOf } from '@/lib/data/search-list'
import {
  approvalYear,
  buildAreaTabs,
  formatDealDate,
  groupedAreas,
  isAptSeq,
  parseDetailParams,
  pendingSince,
  pickTab,
  tabFilter,
  TRADE_PAGE_SIZE,
} from '@/lib/domain/complex-detail'
import { describeDataState } from '@/lib/domain/data-state'
import { formatAsOfDate } from '@/lib/domain/search-list'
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

export default async function ComplexPage({ params, searchParams }: Props) {
  const aptSeq = await readAptSeq(params)
  if (aptSeq === null) notFound()

  const header = await loadHeader(aptSeq)
  if (header.ok && header.complex === null) notFound()
  if (!header.ok) {
    console.error('단지 읽기 실패:', header.code)
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-8">
        <h1 className="text-2xl font-bold">단지</h1>
        <p className="text-sm">
          단지 정보를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
        </p>
      </div>
    )
  }
  const complex = header.complex!
  const detail = parseDetailParams(await searchParams)
  const supabase = createPublicClient()

  const [areas, asOf] = await Promise.all([
    getComplexAreas(supabase, aptSeq),
    loadDataAsOf(),
  ])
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

  const trades = await getComplexTrades(supabase, {
    aptSeq,
    filter: active === null ? null : tabFilter(active),
    limit: detail.pages * TRADE_PAGE_SIZE,
  })
  if (!trades.ok) console.error('거래 읽기 실패:', trades.code)

  const asOfIso = asOf.ok ? asOf.asOf : null
  const asOfDate = formatAsOfDate(asOfIso)
  const since =
    REPORT_DEADLINE_DAYS === null
      ? null
      : pendingSince(asOfIso, REPORT_DEADLINE_DAYS)
  const districtName =
    districts.find((district) => district.code === complex.sggCd)?.name ??
    complex.sggCd
  const builtYear = approvalYear(complex.approvalDate)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 md:py-10">
      <div className="flex flex-col gap-2">
        <Link
          href={`/search?sgg=${complex.sggCd}`}
          className="text-sm text-muted-foreground underline underline-offset-4"
        >
          {districtName} 검색으로
        </Link>
        <h1 className="text-2xl font-bold">{complex.aptName}</h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <div className="flex gap-2">
            <dt>준공연도</dt>
            <dd className="tabular-nums">
              {builtYear !== null ? (
                `${builtYear}년`
              ) : (
                <MissingValue reason="단지 명부에서 사용승인일을 확인하지 못했습니다." />
              )}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt>세대수</dt>
            <dd className="tabular-nums">
              {complex.households !== null ? (
                `${complex.households}세대`
              ) : (
                <MissingValue reason="단지 명부에서 세대수를 확인하지 못했습니다." />
              )}
            </dd>
          </div>
        </dl>
      </div>

      <ViewpointBanner />

      <section aria-labelledby="complex-trades" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="complex-trades" className="text-lg font-semibold">
            매매 실거래
          </h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {asOfDate
              ? `데이터 기준 ${asOfDate}`
              : '데이터 기준일을 확인하지 못했습니다'}
          </p>
        </div>
        {since !== null ? (
          <p className="text-sm text-muted-foreground">
            {formatDealDate(since)} 이후 계약은 신고 기한 안입니다.{' '}
            {describeDataState({ kind: 'count_pending' }).message}
          </p>
        ) : null}
        {trades.ok ? (
          <TradeList
            aptSeq={aptSeq}
            tabs={tabs}
            active={active}
            trades={trades.rows}
            total={trades.total}
            pages={detail.pages}
            asOf={asOfIso}
            reportDeadlineDays={REPORT_DEADLINE_DAYS}
          />
        ) : (
          <p className="text-sm">
            거래 목록을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
          </p>
        )}
      </section>
    </div>
  )
}
