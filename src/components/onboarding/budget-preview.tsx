import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { connection } from 'next/server'
import { GroupCard } from '@/components/search/group-card'
import { config, districts } from '@/lib/config'
import { loadBudgetPreview } from '@/lib/data/search-list'
import { readSessionBudget } from '@/lib/data/session-budget'
import { createPublicClient } from '@/lib/supabase/public'
import { PreviewGate } from './preview-gate'

const DISTRICT_NAMES = new Map(districts.map((d) => [d.code, d.name]))

const linkClass =
  'tap-area inline-flex items-center gap-0.5 self-start text-sm font-semibold text-primary-soft-foreground'

// 저장한 예산으로 볼 수 있는 곳의 앞머리
//   - 덧붙이는 정보라 읽지 못하면 아무것도 그리지 않음
//   - 예산이 없거나 0이면 그리지 않음
export async function BudgetPreview() {
  await connection()
  const saved = await readSessionBudget()
  if (!saved.ok) {
    console.error('예산 읽기 실패:', saved.code)
    return null
  }
  const budgetManwon = saved.budget?.maxPriceManwon ?? 0
  if (budgetManwon <= 0) return null

  let preview: Awaited<ReturnType<typeof loadBudgetPreview>>
  try {
    preview = await loadBudgetPreview(
      createPublicClient(),
      budgetManwon,
      config.regulation.cost,
    )
  } catch (error) {
    console.error(
      '미리 보기 읽기 중 예외:',
      error instanceof Error ? error.name : typeof error,
    )
    return null
  }
  if (!preview.ok) {
    console.error('미리 보기 읽기 실패:', preview.code)
    return null
  }

  if (preview.total === 0) {
    return (
      <PreviewGate budgetManwon={budgetManwon}>
        <section
          aria-labelledby="result-preview"
          className="flex flex-col gap-3 rounded-3xl bg-card p-5 md:p-7"
        >
          <h2 id="result-preview" className="text-lg font-bold">
            이 예산으로 검토 가능한 단지
          </h2>
          <p className="text-sm text-sub-foreground">
            최근 1년 실거래 가운데 부대비용을 더해 이 예산 안에 드는 곳을 찾지
            못했습니다.
          </p>
          <Link href="/search" className={linkClass}>
            예산과 차이가 작은 곳 보기
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </section>
      </PreviewGate>
    )
  }

  return (
    <PreviewGate budgetManwon={budgetManwon}>
      <section
        aria-labelledby="result-preview"
        className="flex flex-col gap-3 pt-5 pb-2"
      >
        <div className="flex flex-col gap-1">
          <h2 id="result-preview" className="text-xl font-bold">
            이 예산으로 검토 가능한 단지
          </h2>
          <p className="text-sm text-muted-foreground tabular-nums">
            예산 안에 드는 거래가 있는 {preview.total}곳 가운데 최근 1년 거래가
            많은 {preview.cards.length}곳입니다.
          </p>
        </div>
        <ul role="list" className="flex flex-col gap-3">
          {preview.cards.map((card) => (
            <GroupCard
              key={`${card.row.aptSeq}-${card.row.groupId}`}
              card={card}
              districtName={DISTRICT_NAMES.get(card.row.sggCd) ?? null}
              titleAs="h3"
            />
          ))}
        </ul>
        <Link href="/search" className={linkClass}>
          {preview.total}곳 전체 보기
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </section>
    </PreviewGate>
  )
}
