'use client'

import { useRouter } from 'next/navigation'
import {
  useEffect,
  useEffectEvent,
  useOptimistic,
  useState,
  useTransition,
} from 'react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import type { District } from '@/lib/config'
import { listHref } from '@/lib/domain/search-list'
import { sameFilters, type SearchFilters } from '@/lib/domain/search-query'
import { BAND_NAMES } from './band-names'
import { FilterFields } from './filter-fields'

const NO_FILTER: SearchFilters = { sggCd: null, areaBand: null }

// Tailwind의 md와 같은 값
const PC_WIDTH = '(min-width: 48rem)'

function describe(filters: SearchFilters, districts: District[]): string {
  const parts = [
    districts.find((district) => district.code === filters.sggCd)?.name,
    filters.areaBand === null ? undefined : BAND_NAMES[filters.areaBand],
  ].filter((part) => part !== undefined)
  return parts.length === 0 ? '서울 전체' : parts.join(', ')
}

// 필터의 값은 주소가 가짐
//   - filters는 서버가 주소에서 읽어 내려준 값
//   - 이 컴포넌트는 주소를 바꾸는 일만 함
export function SearchFilter({
  districts,
  filters,
  showOver,
  split = false,
}: {
  districts: District[]
  filters: SearchFilters
  showOver: boolean
  // 지도와 함께 보이는 구성
  //   - 옆에 붙는 필터 대신 값이 적힌 칩 한 줄을 씀
  split?: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  // 목록이 오기 전에도 고른 값이 입력에 보이게 함
  const [shown, setShown] = useOptimistic(filters)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(filters)
  const [inline, setInline] = useState(false)

  // 서버가 내려준 filters가 아닌 shown과 비교할 것
  //   - 이동이 끝나기 전에는 filters가 아직 옛 값
  //   - filters와 비교하면 이동 중에 원래 값으로 되돌린 선택이 버려짐
  function apply(next: SearchFilters) {
    if (sameFilters(next, shown)) return
    startTransition(() => {
      setShown(next)
      // 필터가 바뀌면 쪽 번호는 뜻을 잃어 첫 쪽으로 보냄
      router.push(listHref(next, { showOver, page: 1 }), { scroll: false })
    })
  }

  // 시트 안에서 바꾼 값은 닫힐 때 한번만 반영
  //   - 값을 바꿀 때마다 조회하면 가려진 목록을 여러 번 다시 읽음
  //   - 닫는 길(버튼, 바깥 누르기, Esc)이 모두 이 함수를 지남
  function changeOpen(next: boolean) {
    if (next === open) return
    setOpen(next)
    if (next) setDraft(shown)
    else apply(draft)
  }

  // 시트를 연 채 PC 폭이 되면 시트 내용은 숨고 화면 잠금만 남음
  const closeOnWide = useEffectEvent(() => changeOpen(false))
  useEffect(() => {
    if (!open) return
    const wide = window.matchMedia(PC_WIDTH)
    const onChange = () => {
      if (wide.matches) closeOnWide()
    }
    wide.addEventListener('change', onChange)
    return () => wide.removeEventListener('change', onChange)
  }, [open])

  const sheet = (
    <Sheet open={open} onOpenChange={changeOpen}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="max-h-[85dvh] overflow-y-auto md:hidden"
      >
        <SheetHeader>
          <SheetTitle>필터</SheetTitle>
        </SheetHeader>
        <div className="px-6">
          <FilterFields
            districts={districts}
            value={draft}
            onChange={setDraft}
          />
        </div>
        <SheetFooter className="flex-row">
          <Button
            variant="outline"
            size="lg"
            className="w-28"
            onClick={() => setDraft(NO_FILTER)}
          >
            초기화
          </Button>
          <SheetClose render={<Button size="lg" className="flex-1" />}>
            결과 보기
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
  const status = isPending ? '목록을 불러오는 중입니다' : null

  if (split) {
    const districtName = districts.find(
      (district) => district.code === shown.sggCd,
    )?.name
    const chips = [
      {
        key: 'sgg',
        label: districtName ?? '지역',
        on: districtName !== undefined,
      },
      {
        key: 'band',
        label: shown.areaBand === null ? '면적' : BAND_NAMES[shown.areaBand],
        on: shown.areaBand !== null,
      },
    ]
    return (
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 overflow-x-auto">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-expanded={inline}
              onClick={() => {
                // 넓은 화면에서는 시트 대신 그 자리에서 펼침
                if (window.matchMedia(PC_WIDTH).matches) {
                  setInline((value) => !value)
                } else changeOpen(true)
              }}
              className={cn(
                'pressable inline-flex h-10 shrink-0 items-center gap-1 rounded-full border px-4 text-sm font-semibold focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none',
                chip.on
                  ? 'border-primary bg-primary-soft text-primary-soft-foreground'
                  : 'border-grey-300 bg-card text-sub-foreground',
              )}
            >
              <span className="sr-only">필터, </span>
              {chip.label}
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="size-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m4 6 4 4 4-4" />
              </svg>
            </button>
          ))}
          <p role="status" className="shrink-0 text-xs text-muted-foreground">
            {status}
          </p>
        </div>
        {inline ? (
          <div className="hidden rounded-2xl bg-card p-5 md:block">
            <FilterFields
              districts={districts}
              value={shown}
              onChange={apply}
            />
          </div>
        ) : null}
        {sheet}
      </div>
    )
  }

  return (
    <div className="relative flex flex-col gap-1">
      <aside
        aria-labelledby="filter-title"
        className="hidden rounded-3xl bg-card p-5 md:sticky md:top-20 md:flex md:flex-col md:gap-5 md:self-start"
      >
        <h2 id="filter-title" className="text-lg font-bold">
          필터
        </h2>
        <FilterFields districts={districts} value={shown} onChange={apply} />
      </aside>

      <div className="flex items-center justify-between gap-3 rounded-3xl bg-card py-1.5 pr-1.5 pl-5 md:hidden">
        <p className="text-base font-semibold">{describe(shown, districts)}</p>
        <Button variant="outline" onClick={() => changeOpen(true)}>
          필터
        </Button>
      </div>

      {sheet}

      <p
        role="status"
        className="min-h-5 text-xs text-muted-foreground max-md:absolute max-md:top-full max-md:left-0 max-md:mt-1.5"
      >
        {status}
      </p>
    </div>
  )
}
