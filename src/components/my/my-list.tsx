import Link from 'next/link'
import { SaveButton } from '@/components/complex/save-button'
import { FactBadge } from '@/components/data-state/fact-badge'
import { MissingValue } from '@/components/data-state/missing-value'
import { GroupCard } from '@/components/search/group-card'
import type { District } from '@/lib/config'
import type { MyRow } from '@/lib/data/my'
import { detailHref, UNGROUPED_TAB } from '@/lib/domain/complex-detail'
import { buttonVariants } from '@/components/ui/button'
import { complexKey } from '@/lib/domain/my-list'
import { statsFreshness } from '@/lib/domain/search-query'
import { newVisitHref, visitHref } from '@/lib/domain/visit'
import { COMPARE_MIN, COMPARE_PARAM } from '@/lib/domain/visit-compare'
import { COMPARE_FORM_ID, CompareForm } from './compare-form'

// 줄마다 붙는 표시와 버튼
//   - 저장을 풀어도 임장 기록이 있으면 줄이 남음
function RowActions({ row, comparable }: { row: MyRow; comparable: boolean }) {
  const { item } = row
  return (
    <div className="relative flex flex-wrap items-center gap-x-3 gap-y-2 pt-2">
      {item.example ? <FactBadge>예시</FactBadge> : null}
      {item.visit !== null ? <FactBadge tone="on">임장 기록 있음</FactBadge> : null}
      {item.savedAt === null ? <FactBadge>저장 해제</FactBadge> : null}
      {item.visit !== null && comparable ? (
        <label className="tap-area flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            name={COMPARE_PARAM}
            value={item.visit.id}
            form={COMPARE_FORM_ID}
            className="choice-check size-5"
          />
          <span className="sr-only">{row.aptName}</span>
          비교에 넣기
        </label>
      ) : null}
      {item.visit !== null ? (
        <Link
          href={visitHref(item.visit.id)}
          className={buttonVariants({ variant: 'outline' })}
        >
          기록 보기
        </Link>
      ) : item.savedAt !== null &&
        (item.groupId === null || row.card !== null) ? (
        // 저장한 표시그룹이 지금 데이터에 없으면 새 기록을 시작하지 않음
        <Link
          href={newVisitHref(item)}
          className={buttonVariants({ variant: 'outline' })}
        >
          임장 기록 쓰기
        </Link>
      ) : null}
      <SaveButton
        // 다시 받아 온 저장 여부가 달라지면 새로 그림
        //   - 다른 탭에서 풀었을 때 이 버튼만 저장한 상태로 남지 않게 함
        key={String(item.savedAt !== null)}
        target={{ aptSeq: item.aptSeq, groupId: item.groupId }}
        initialSaved={item.savedAt !== null}
        saveLabel={item.savedAt === null ? '다시 저장' : '저장'}
        refreshOnChange
        help="list"
      />
    </div>
  )
}

function PlainCard({
  row,
  districtName,
  comparable,
}: {
  row: MyRow
  districtName: string | null
  comparable: boolean
}) {
  const { item } = row
  return (
    <li className="relative flex flex-col gap-2 rounded-3xl bg-card p-5 hover:bg-grey-50 md:p-7">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 className="truncate text-lg font-bold">
          <Link
            href={detailHref(item.aptSeq, {
              // 표시그룹 없이 저장한 곳은 그 밖의 면적 탭으로 보냄
              //   - 그 탭의 저장 버튼이 이 줄과 같은 곳을 가리킴
              tab: item.groupId ?? UNGROUPED_TAB,
              pages: 1,
            })}
            className="underline-offset-4 after:absolute after:inset-0 hover:underline"
          >
            {row.aptName}
          </Link>
        </h3>
        <p className="text-sm text-muted-foreground">
          {districtName ?? row.sggCd}
        </p>
      </div>
      <MissingValue
        reason={
          item.groupId === null
            ? '평형을 정하지 않고 저장한 단지라 가격 범위를 계산하지 않았습니다.'
            : '저장한 평형이 지금 데이터에 없습니다.'
        }
      />
      <div className="relative z-10">
        <RowActions row={row} comparable={comparable} />
      </div>
    </li>
  )
}

export function MyList({
  rows,
  districts,
  now,
}: {
  rows: MyRow[]
  districts: readonly District[]
  now: Date
}) {
  const districtNames = new Map(districts.map((d) => [d.code, d.name]))
  const stale = rows.some(
    (row) =>
      row.card !== null &&
      statsFreshness(row.card.row.statsWindowEndYm, now) === 'stale',
  )
  const comparable =
    rows.filter((row) => row.item.visit !== null).length >= COMPARE_MIN
  return (
    <div className="flex flex-col gap-3">
      {comparable ? <CompareForm /> : null}
      {stale ? (
        <p className="rounded-2xl bg-card px-5 py-4 text-sm">
          가격과 거래건수는 지난 갱신 때의 값입니다. 이번 달 갱신이 아직
          반영되지 않았습니다.
        </p>
      ) : null}
      {/* role="list"를 지우지 말 것
          - Tailwind 기본 스타일이 list-style을 없앰
          - Safari의 VoiceOver는 list-style이 없는 목록을 목록으로 읽지 않음 */}
      <ul role="list" className="flex flex-col gap-3">
        {rows.map((row) => {
          const districtName = districtNames.get(row.sggCd) ?? null
          const key = complexKey(row.item)
          return row.card !== null ? (
            <GroupCard
              key={key}
              card={row.card}
              districtName={districtName}
              titleAs="h3"
            >
              <RowActions row={row} comparable={comparable} />
            </GroupCard>
          ) : (
            <PlainCard
              key={key}
              row={row}
              districtName={districtName}
              comparable={comparable}
            />
          )
        })}
      </ul>
    </div>
  )
}
