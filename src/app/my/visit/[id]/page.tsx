import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'
import { BudgetUnsetNote } from '@/components/data-state/budget-unset-note'
import { FactBadge } from '@/components/data-state/fact-badge'
import { MissingValue } from '@/components/data-state/missing-value'
import { ViewpointBanner } from '@/components/search/viewpoint-banner'
import { SnapshotContrastTable } from '@/components/visit/snapshot-contrast'
import { VisitForm } from '@/components/visit/visit-form'
import { districts } from '@/lib/config'
import { loadVisitScreen, type VisitTarget } from '@/lib/data/visit'
import { detailHref, UNGROUPED_TAB } from '@/lib/domain/complex-detail'
import { contrastSnapshot } from '@/lib/domain/snapshot-contrast'
import {
  CREATED_PARAM,
  EMPTY_VISIT_FORM,
  formFromAnswers,
  isVisitId,
  NEW_VISIT_ID,
  parseNewVisitParams,
  quoteOnboarding,
  visitHref,
} from '@/lib/domain/visit'

export const metadata: Metadata = {
  title: '임장 기록 | stance',
}

const SURFACE = 'min-h-[calc(100dvh-3.5rem)] bg-surface'
const SHELL = 'mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 py-8 md:py-10'

type Props = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

// 주소가 가리키는 곳
//   - 기록이 있으면 /my/visit/{기록 id}
//   - 아직 없으면 /my/visit/new?apt={단지 번호}&group={표시그룹}
//   - 쓸 수 없는 꼴이면 null
async function readTarget({
  params,
  searchParams,
}: Props): Promise<VisitTarget | null> {
  const { id } = await params
  if (id === NEW_VISIT_ID) {
    const key = parseNewVisitParams(await searchParams)
    return key === null ? null : { kind: 'new', key }
  }
  return isVisitId(id) ? { kind: 'record', visitId: id } : null
}

export default async function VisitPage(props: Props) {
  // 요청 때 그리는 화면임을 먼저 알림
  //   - 빌드 때의 미리 그리기는 cookies()에서 예외를 던져 멈추는 방식
  await connection()
  const target = await readTarget(props)
  if (target === null) notFound()

  const screen = await loadVisitScreen(target)
  // 없는 기록과 남의 기록을 같은 화면으로 답함
  if (screen.kind === 'not_found') notFound()
  if (screen.kind === 'exists') redirect(visitHref(screen.visitId))

  if (screen.kind === 'failed') {
    return (
      <div className={SURFACE}>
        <div className={SHELL}>
          <h1 className="text-2xl font-bold">임장 기록</h1>
          <p className="rounded-3xl bg-card p-5 text-sm md:px-7">
            임장 기록을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요.
          </p>
        </div>
      </div>
    )
  }

  const { key, visit, stored, direction } = screen
  // 이미 쓴 기록은 기록을 만들 때의 관점으로 항목을 보임
  const viewpoint = visit === null ? direction : visit.answers.viewpoint
  const districtName =
    districts.find((district) => district.code === screen.sggCd)?.name ?? null
  const answers =
    stored === null
      ? null
      : { q1: stored.q1, q2: stored.q2, q3: stored.q3, q4: stored.q4 }

  return (
    <div className={SURFACE}>
      <div className={SHELL}>
        <header className="flex flex-col gap-4">
          <h1 className="text-2xl font-bold">임장 기록</h1>
          {visit?.isExample ? (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <FactBadge>예시</FactBadge>
              체험용으로 넣은 기록입니다. 실제 방문 내용이 아닙니다.
            </p>
          ) : null}
          <div className="flex flex-col gap-1 rounded-3xl bg-card p-5 md:px-7">
            <p className="text-sm font-semibold text-primary-soft-foreground">
              기록하는 단지
            </p>
            <p className="text-xl font-bold">
              <Link
                href={detailHref(key.aptSeq, {
                  tab: key.groupId ?? UNGROUPED_TAB,
                  pages: 1,
                })}
                className="tap-area underline underline-offset-4"
              >
                {screen.aptName}
              </Link>
              {screen.groupLabel !== null
                ? `, 전용 ${screen.groupLabel}㎡`
                : null}
            </p>
            <p className="text-sm text-muted-foreground">
              {districtName ?? screen.sggCd}
            </p>
            {!screen.groupFound ? (
              <MissingValue reason="기록한 평형이 지금 데이터에 없습니다." />
            ) : null}
          </div>
        </header>

        {screen.contrast.kind === 'ready' ? (
          <>
            <SnapshotContrastTable
              contrast={contrastSnapshot(
                screen.contrast.then,
                screen.contrast.now,
              )}
            />
            {screen.contrast.now.budget === null ? <BudgetUnsetNote /> : null}
          </>
        ) : screen.contrast.kind !== 'none' ? (
          <section
            aria-labelledby="visit-contrast-missing"
            className="flex flex-col gap-3 rounded-3xl bg-card p-5 text-sm md:p-7"
          >
            <h2 id="visit-contrast-missing" className="text-lg font-bold">
              기록할 때와 지금
            </h2>
            {screen.contrast.kind === 'bad_snapshot' ? (
              <p className="text-muted-foreground">저장 당시 값 미확인</p>
            ) : (
              <MissingValue reason="지금의 예산을 불러오지 못했습니다. 잠시 뒤 새로 고쳐 주세요." />
            )}
          </section>
        ) : null}

        {viewpoint === null ? (
          // 관점이 정해지지 않은 사용자는 기록을 만들지 않음
          //   - 관점이 체크리스트의 항목을 정함
          <section
            aria-labelledby="visit-needs-viewpoint"
            className="flex flex-col gap-3 rounded-3xl bg-card p-5 md:p-7"
          >
            <h2 id="visit-needs-viewpoint" className="text-lg font-bold">
              관점을 먼저 정합니다
            </h2>
            <p className="text-sm text-sub-foreground">
              임장 기록의 항목은 관점에 따라 달라집니다. 관점을 정하면 그 관점의
              항목이 열립니다.
            </p>
            <ViewpointBanner refreshOnChange />
          </section>
        ) : (
          <VisitForm
            visitId={visit?.id ?? null}
            updatedAt={visit?.updatedAt ?? null}
            target={key}
            viewpoint={viewpoint}
            currentDirection={direction}
            initial={
              visit === null ? EMPTY_VISIT_FORM : formFromAnswers(visit.answers)
            }
            quotes={{
              q2: quoteOnboarding('q2', answers),
              q3: quoteOnboarding('q3', answers),
              q4: quoteOnboarding('q4', answers),
            }}
            justCreated={
              visit !== null &&
              (await props.searchParams)[CREATED_PARAM] === '1'
            }
            stressHref={detailHref(key.aptSeq, {
              tab: key.groupId ?? UNGROUPED_TAB,
              pages: 1,
            })}
          />
        )}
      </div>
    </div>
  )
}
