import {
  ArrowLeftRight,
  Building2,
  Percent,
  School,
  TrainFront,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { StateNote } from '@/components/data-state/state-note'
import type { NearestPlaces } from '@/lib/data/complex'
import { formatDealDate } from '@/lib/domain/complex-detail'
import {
  changeSentence,
  DISTANCE_NOTES,
  walkMinutes,
  type IndicatorKey,
  type PriceChange,
} from '@/lib/domain/complex-indicators'
import {
  formatPerHousehold,
  managementMissing,
  MANAGEMENT_VISIT_NOTE,
  type ManagementInfo,
} from '@/lib/domain/kapt-info'
import {
  jeonseRatioMissing,
  type JeonseRatio,
} from '@/lib/domain/rent-indicators'
import { Expandable } from './expandable'
import { LensNote, LensOrder } from './lens'

// 교육부 학구도안내서비스
const SCHOOL_ZONE_URL = 'https://schoolzone.emac.kr'

function Distance({
  label,
  name,
  meters,
  metersPerMinute,
  icon,
  more,
  children,
}: {
  icon: ReactNode
  label: string
  name: string
  meters: number
  metersPerMinute: number
  // 계산 설명 뒤에 붙는 접힌 설명
  more?: ReactNode
  children?: ReactNode
}) {
  const minutes = walkMinutes(meters, metersPerMinute)
  return (
    <Expandable
      icon={icon}
      label={label}
      head={
        <>
          <p className="text-sm text-sub-foreground">{label}</p>
          <p className="text-lg font-bold tabular-nums">
            {name}
            {minutes !== null ? `, 도보 약 ${minutes}분` : null}
          </p>
        </>
      }
      more={
        <>
          <p>
            직선거리 {Math.round(meters)}m를 1분에 {metersPerMinute}m 걷는
            것으로 계산한 시간입니다.
          </p>
          {more}
        </>
      }
    >
      {children}
    </Expandable>
  )
}

export type NearestState =
  | { state: 'found'; nearest: NearestPlaces }
  | { state: 'no_coords' }
  | { state: 'failed' }

// 고른 평형의 전세가율
//   - 평형을 가리지 못하면 Indicators에 null을 넘김
export type JeonseState =
  | { state: 'ready'; groupName: string; jeonse: JeonseRatio }
  | { state: 'failed'; groupName: string }

function JeonseItem({ rent }: { rent: JeonseState }) {
  const jeonse = rent.state === 'ready' ? rent.jeonse : null
  const stale = jeonse?.stale ? (
    <p className="text-xs text-muted-foreground">
      지난 갱신 때의 값입니다. 이번 달 갱신이 아직 반영되지 않았습니다.
    </p>
  ) : null
  if (jeonse !== null && jeonse.kind === 'value') {
    return (
      <Expandable
        icon={<Percent />}
        label={`${rent.groupName} 전세가율`}
        head={
          <>
            <p className="text-sm text-sub-foreground">
              {rent.groupName} 전세가율
            </p>
            <p className="text-lg font-bold tabular-nums">{jeonse.percent}%</p>
          </>
        }
        more={
          <p>
            {jeonse.period}의 전세 {jeonse.jeonseCount}건과 유효 매매{' '}
            {jeonse.tradeCount}건의 평균 금액으로 계산했습니다. 월세가 있는
            계약은 뺐습니다.
          </p>
        }
      >
        {stale}
      </Expandable>
    )
  }
  return (
    <Expandable
      icon={<Percent />}
      label={`${rent.groupName} 전세가율`}
      head={
        <p className="text-sm text-sub-foreground">{rent.groupName} 전세가율</p>
      }
    >
      {jeonse === null ? (
        <p className="text-sm text-muted-foreground">
          전세가율을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {jeonseRatioMissing(jeonse)}
        </p>
      )}
      {stale}
    </Expandable>
  )
}

export type ManagementState =
  { state: 'ready'; info: ManagementInfo } | { state: 'failed' }

const UNKNOWN = '정보 미확인'

function ManagementItem({ management }: { management: ManagementState }) {
  if (management.state === 'failed') {
    return (
      <Expandable
        icon={<Building2 />}
        label="관리 정보"
        head={<p className="text-sm text-sub-foreground">관리 정보</p>}
      >
        <p className="text-sm text-muted-foreground">
          관리 정보를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
        </p>
      </Expandable>
    )
  }
  const { info } = management
  if (info.kind === 'none') {
    return (
      <Expandable
        icon={<Building2 />}
        label="관리 정보"
        head={<p className="text-sm text-sub-foreground">관리 정보</p>}
      >
        <p className="text-sm text-muted-foreground">
          {managementMissing(info.cause)} {MANAGEMENT_VISIT_NOTE}
        </p>
      </Expandable>
    )
  }
  const { parking } = info
  return (
    <Expandable
      icon={<Building2 />}
      label="관리 정보"
      head={<p className="text-sm text-sub-foreground">관리 정보</p>}
      more={
        <p>
          공동주택 관리 정보의 {info.kaptName} 기준입니다.
          {parking !== null
            ? ` 주차 ${parking.parkingCount}대를 ${parking.households}세대로 나눴습니다.`
            : null}
        </p>
      }
    >
      <dl className="text-base">
        <div className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="text-sm text-sub-foreground">세대당 주차</dt>
          <dd className="font-semibold tabular-nums">
            {parking !== null
              ? formatPerHousehold(parking.perHousehold)
              : UNKNOWN}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="text-sm text-sub-foreground">복도 유형</dt>
          <dd className="font-semibold">{info.corridor ?? UNKNOWN}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="text-sm text-sub-foreground">난방 방식</dt>
          <dd className="font-semibold">{info.heating ?? UNKNOWN}</dd>
        </div>
      </dl>
    </Expandable>
  )
}

// 지표 항목을 만들어 관점의 순서대로 늘어놓음
//   - change가 null이면 비교할 유효 거래가 모자란 것
export function Indicators({
  nearest,
  metersPerMinute,
  groupName,
  change,
  crossing,
  rent,
  management,
}: {
  nearest: NearestState
  metersPerMinute: number
  // 평형을 가리지 못하면 null
  groupName: string | null
  change: PriceChange | null
  crossing: string | null
  rent: JeonseState | null
  management: ManagementState
}) {
  const items: Partial<Record<IndicatorKey, ReactNode>> = {
    management: <ManagementItem management={management} />,
  }
  if (rent !== null) items.jeonse = <JeonseItem rent={rent} />
  // 평형으로 묶지 못한 거래는 면적이 섞여 있어 앞뒤 금액을 비교하지 않음
  if (groupName !== null) {
    const changeLabel = (
      <p className="text-sm text-sub-foreground">{groupName} 직전 거래 대비</p>
    )
    items.change =
      change !== null ? (
        <Expandable
          icon={<ArrowLeftRight />}
          label={`${groupName} 직전 거래 대비`}
          head={
            <>
              {changeLabel}
              <p className="text-lg font-bold tabular-nums">
                {changeSentence(change)}
              </p>
            </>
          }
          more={
            <p>
              {formatDealDate(change.latestDate)} 계약을{' '}
              {formatDealDate(change.previousDate)} 계약과 비교했습니다. 해제된
              거래와 직거래는 뺐습니다.
            </p>
          }
        >
          {crossing !== null ? (
            <p className="text-sm text-sub-foreground">{crossing}</p>
          ) : null}
        </Expandable>
      ) : (
        <Expandable
          icon={<ArrowLeftRight />}
          label={`${groupName} 직전 거래 대비`}
          head={changeLabel}
        >
          <p className="text-sm text-muted-foreground">
            유효한 거래가 2건에 못 미쳐 직전 거래와 비교하지 않았습니다.
          </p>
        </Expandable>
      )
  }

  if (nearest.state === 'found') {
    const { nearest: places } = nearest
    items.school = (
      <Distance
        icon={<School />}
        label="가장 가까운 초등학교"
        name={places.schoolName}
        meters={places.schoolM}
        metersPerMinute={metersPerMinute}
        more={
          <p>
            실제 배정 학교는 통학구역으로 정해집니다.{' '}
            <a
              href={SCHOOL_ZONE_URL}
              target="_blank"
              rel="noreferrer"
              className="tap-area underline underline-offset-4"
            >
              학구도안내서비스에서 확인
            </a>
          </p>
        }
      >
        <LensNote notes={DISTANCE_NOTES.school} />
      </Distance>
    )
    items.station = (
      <Distance
        icon={<TrainFront />}
        label="가장 가까운 지하철역"
        name={
          places.stationLine !== null
            ? `${places.stationName} (${places.stationLine})`
            : places.stationName
        }
        meters={places.stationM}
        metersPerMinute={metersPerMinute}
      >
        <LensNote notes={DISTANCE_NOTES.station} />
      </Distance>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <LensOrder items={items} />
      {nearest.state === 'no_coords' ? (
        <StateNote state={{ kind: 'no_coords' }} />
      ) : nearest.state === 'failed' ? (
        <p className="text-sm text-muted-foreground">
          역과 학교 거리를 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
        </p>
      ) : null}
    </div>
  )
}
